/**
 * §7.1/§7.3 — the F-class matrix end-to-end through `SaveService.load()`,
 * every row asserted BOTH directions (the class must do its thing AND must
 * not do the neighbouring class's thing): F1 writes/quarantines nothing, F2
 * recovers without quarantining, F3 write-back that the store then re-reads
 * clean, F4 refuses with the stored bytes byte-identical after (§6.4 `:656`
 * "byte-for-byte untouched" — proven with `readRaw`, the zero-interpretation
 * reader), F5 quarantines `migration_failed` without overwriting, F6
 * quarantines BOTH slots BEFORE the fresh write lands (order recorded from
 * the store-arrival sequence, §9.3 `:1022`).
 */

import { beforeEach, describe, expect, it } from "vitest";
import { parseEnvelope } from "@/services/save/envelope";
import { canonicalPayload } from "@/services/save/canonical";
import { fnv1a64Hex } from "@/services/save/integrity";
import { SaveService } from "@/services/save/save-service";
import { CONTENT_VERSION } from "@/content/registry";
import {
  SAVE_LOCAL_KEY,
  quarantineAdd,
  quarantineList,
  readRaw,
  readRecord,
} from "@/services/save/storage";
import {
  NOTICE_F2_RECOVERED,
  NOTICE_F4_NEWER,
  NOTICE_F5_MIGRATION,
  NOTICE_F6_UNREADABLE,
} from "@/services/save/save-service";
import {
  V10_ENVELOPE,
  V11_ENVELOPE,
  V11_PAYLOAD,
  envelopeText,
  freshIndexedDb,
  goldenText,
  installTxSpy,
  installWriteSpy,
  plant,
} from "./env";

function quietService(): SaveService {
  return new SaveService({ log: () => undefined });
}

describe("F1 — missing profile", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("hands back the default profile, writes NOTHING and quarantines NOTHING (§7.3 :850; §6.8 defaults are read, never written)", async () => {
    const spy = installWriteSpy();
    try {
      const service = quietService();
      const { doc, load } = await service.load();
      expect(load.class).toBe("F1-fresh");
      expect(load.notice).toBeNull(); // first launch shows nothing (§7.3 scope note :843)
      expect(doc.currency.essenceBalance).toBe(0);
      expect(spy.putsTo("profile")).toBe(0);
      expect(spy.putsTo("profile_backup")).toBe(0);
      expect(await quarantineList()).toHaveLength(0);
      expect(await readRecord("profile", SAVE_LOCAL_KEY)).toBeUndefined();
    } finally {
      spy.restore();
    }
  });
});

describe("F2 — garbage primary, GOOD backup", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("recovers from profile_backup, quarantines NOTHING (§9.3 :1022 quarantines only F2-with-BAD-backup), and treats the primary as corrupt IN PLACE", async () => {
    await plant("profile", SAVE_LOCAL_KEY, "this is not JSON {{{");
    await plant("profile_backup", SAVE_LOCAL_KEY, goldenText());
    const spy = installWriteSpy();
    try {
      const { load, doc } = await quietService().load();
      expect(load.class).toBe("recovered");
      expect(load.notice).toBe(NOTICE_F2_RECOVERED);
      expect(doc).toEqual(V11_PAYLOAD); // the golden payload, unmutated
      expect(await quarantineList()).toHaveLength(0);
      expect(spy.putsTo("profile")).toBe(0); // "treat the primary as corrupt" (:851) ≠ overwrite it
      expect(await readRaw("profile", SAVE_LOCAL_KEY)).toBe("this is not JSON {{{");
    } finally {
      spy.restore();
    }
  });

  it("integrity-mismatch primary with good backup is the same class — digest gate fires before the payload is trusted", async () => {
    const bad = JSON.stringify({
      ...V11_ENVELOPE,
      integrity: { algo: "fnv1a64", value: "0000000000000000" },
    });
    await plant("profile", SAVE_LOCAL_KEY, bad);
    await plant("profile_backup", SAVE_LOCAL_KEY, goldenText());
    const { load } = await quietService().load();
    expect(load.class).toBe("recovered");
  });
});

describe("F3 — valid envelope, repairable payload (§7.1 step 7: repaired ⇒ in-memory AND write-back)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("repairs the corrupt field, writes back ONCE, and the STORED bytes re-read clean with a recomputed digest", async () => {
    const corruptPayload = {
      ...V11_PAYLOAD,
      currency: { essenceBalance: "742" }, // the §6.3.1 string-number case
    };
    await plant("profile", SAVE_LOCAL_KEY, envelopeText(corruptPayload));
    const spy = installWriteSpy();
    try {
      const { doc, load } = await quietService().load();
      expect(load.class).toBe("repaired");
      expect(load.writeBack).toBe(true);
      expect(doc.currency.essenceBalance).toBe(0); // validator's documented repair (§6.3.1)
      expect(spy.putsTo("profile")).toBe(1);
      // The STORED record now validates clean — re-read from the store, not the cache:
      const stored = await readRecord("profile", SAVE_LOCAL_KEY);
      expect(typeof stored).toBe("string");
      const parsed = parseEnvelope<Record<string, unknown>>(stored as string);
      expect(parsed.ok).toBe(true);
      if (parsed.ok) {
        expect(parsed.envelope.payload["currency"]).toEqual({ essenceBalance: 0 });
        expect(parsed.envelope.integrity.value).toBe(
          fnv1a64Hex(canonicalPayload(parsed.envelope.payload)),
        ); // integrity recomputed INSIDE the tx (§8.3 :944), verified post-commit
      }
    } finally {
      spy.restore();
    }
  });
});

describe("migration — v1.0 record through the chain (T4: migrated ⇒ write-back)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("runs the 1.0→1.1 step, and the write-back payload EQUALS the golden v1.1 payload (the T2 fixture pair, end to end)", async () => {
    // The REAL v1.0 fixture (legacy `…Unlocked` booleans, carried stagesCompleted)
    // — the same bytes the schema suite pins, through the real chain.
    await plant("profile", SAVE_LOCAL_KEY, JSON.stringify(V10_ENVELOPE));
    const spy = installWriteSpy();
    try {
      const { doc, load } = await quietService().load();
      expect(load.class).toBe("migrated");
      if (load.class === "migrated") expect(load.from).toBe("1.0");
      expect(load.writeBack).toBe(true);
      expect(spy.putsTo("profile")).toBe(1);
      const stored = parseEnvelope<Record<string, unknown>>(
        (await readRecord("profile", SAVE_LOCAL_KEY)) as string,
      );
      expect(stored.ok).toBe(true);
      if (stored.ok) {
        expect(stored.envelope.saveVersion).toBe("1.1");
        expect(stored.envelope.domainSchemas?.["characters"]).toBe("1.0"); // §6.7.5 :907 "next write of a migrated record"
        expect(stored.envelope.integrity.value).toBe(
          fnv1a64Hex(canonicalPayload(stored.envelope.payload)),
        );
        expect(stored.envelope.payload).toEqual(V11_PAYLOAD); // THE pair: migrate(v1_0) === v1_1, all domains
        expect(doc).toEqual(V11_PAYLOAD);
      }
    } finally {
      spy.restore();
    }
  });
});

describe("F4 — record newer than the build (§7.3 :852)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("refuses: quarantines a COPY with the stored bytes BYTE-IDENTICAL after, fresh default in memory, NO write anywhere", async () => {
    const newer = envelopeText(V11_PAYLOAD, { saveVersion: "9.9" });
    await plant("profile", SAVE_LOCAL_KEY, newer);
    const before = await readRaw("profile", SAVE_LOCAL_KEY);
    const spy = installWriteSpy();
    try {
      const { doc, load } = await quietService().load();
      expect(load.class).toBe("F4-refused");
      expect(load.notice).toBe(NOTICE_F4_NEWER);
      expect(doc.currency.essenceBalance).toBe(0); // session runs on the fresh default (§6.4 :659 "never on the partial data")
      expect(spy.putsTo("profile")).toBe(0);
      expect(spy.putsTo("profile_backup")).toBe(0);
      expect(await readRaw("profile", SAVE_LOCAL_KEY)).toStrictEqual(before); // "byte-for-byte untouched" (§6.4 :656)
      const q = await quarantineList();
      expect(q).toHaveLength(1);
      expect(q[0]?.entry.reason).toBe("newer_than_build");
      expect(q[0]?.entry.record).toBe(newer); // the QUARANTINE holds the copy of the bytes
    } finally {
      spy.restore();
    }
  });
});

describe("F5 — migration cannot run (§6.4 :655-:657)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it('chain gap: no step bridges 0.9 → build ⇒ quarantine reason "migration_failed" (the doc-NAMED literal, :657), original record untouched, fresh default in memory', async () => {
    const gapped = envelopeText(V11_PAYLOAD, { saveVersion: "0.9" });
    await plant("profile", SAVE_LOCAL_KEY, gapped);
    const spy = installWriteSpy();
    try {
      const { load, doc } = await quietService().load();
      expect(load.class).toBe("F5-refused");
      expect(load.notice).toBe(NOTICE_F5_MIGRATION);
      expect(spy.putsTo("profile")).toBe(0); // "(a) leaves the original record on disk untouched" (:657); "A failed migration writes nothing" (:656)
      expect(await readRaw("profile", SAVE_LOCAL_KEY)).toBe(gapped);
      const q = await quarantineList();
      expect(q).toHaveLength(1);
      expect(q[0]?.entry.reason).toBe("migration_failed");
      expect(doc.currency.essenceBalance).toBe(0);
    } finally {
      spy.restore();
    }
  });

  it("step throw: a 1.0 record whose unlocks already carry ownedCreatureIds makes the migration step THROW — caught here and routed to F5 (runChain PROPAGATES by design)", async () => {
    const payload = { ...V11_PAYLOAD }; // v1.0 shape but D3 field pre-present ⇒ step throws
    await plant("profile", SAVE_LOCAL_KEY, envelopeText(payload, { saveVersion: "1.0" }));
    const spy = installWriteSpy();
    try {
      const { load } = await quietService().load();
      expect(load.class).toBe("F5-refused");
      expect(load.class === "F5-refused" && load.detail).toBe("step-threw");
      expect(spy.putsTo("profile")).toBe(0);
      const q = await quarantineList();
      expect(q[0]?.entry.reason).toBe("migration_failed"); // one literal for BOTH §6.4 causes (:657 names only this one)
    } finally {
      spy.restore();
    }
  });
});

describe("F6 — primary AND backup unreadable (§7.3 :854; §9.3 :1022)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("quarantines BOTH slots, THEN writes the fresh default — the order observed at the store, not asserted from the code path", async () => {
    const primaryGarbage = "primary-garbage-not-json";
    const backupGarbage = "backup-garbage-not-json";
    await plant("profile", SAVE_LOCAL_KEY, primaryGarbage);
    await plant("profile_backup", SAVE_LOCAL_KEY, backupGarbage);
    const spy = installWriteSpy();
    try {
      const { load, doc } = await quietService().load();
      expect(load.class).toBe("F6-fresh");
      expect(load.notice).toBe(NOTICE_F6_UNREADABLE);
      const q = await quarantineList();
      expect(q).toHaveLength(2); // "F6 → primary AND backup" (quarantine.ts header table)
      // Order law: every add:quarantine precedes the first put:profile (§9.3 :1022
      // "written to `profile` only after the quarantine copy is committed").
      const seq = spy.order();
      const lastQuarantine = seq.lastIndexOf("add:quarantine");
      const firstProfilePut = seq.indexOf("put:profile");
      expect(firstProfilePut).toBeGreaterThanOrEqual(0);
      expect(lastQuarantine).toBeGreaterThanOrEqual(0);
      expect(lastQuarantine).toBeLessThan(firstProfilePut);
      // The fresh profile is now readable and validates:
      const stored = parseEnvelope<Record<string, unknown>>(
        await readRecord("profile", SAVE_LOCAL_KEY),
      );
      expect(stored.ok).toBe(true);
      if (stored.ok) expect(stored.envelope.saveVersion).toBe("1.1");
      expect(doc.currency.essenceBalance).toBe(0);
    } finally {
      spy.restore();
    }
  });

  it("control: F2-with-GOOD-backup writes NOTHING here where F6 writes exactly once — the fresh-write is scoped to the class §9.3 names", async () => {
    await plant("profile", SAVE_LOCAL_KEY, "garbage primary");
    await plant("profile_backup", SAVE_LOCAL_KEY, goldenText());
    const spy = installWriteSpy();
    try {
      const { load } = await quietService().load();
      expect(load.class).toBe("recovered");
      expect(spy.putsTo("profile")).toBe(0);
      expect(spy.putsTo("profile_backup")).toBe(0);
    } finally {
      spy.restore();
    }
  });
});

describe("clean load writes NOTHING and emits NOTHING (§6.8; §3.5 step 7 — the 12-3 ruling)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("golden v1.1 record: zero puts, zero lane-D events, zero quarantines, writeBack false", async () => {
    await plant("profile", SAVE_LOCAL_KEY, goldenText());
    const spy = installWriteSpy();
    const events: unknown[] = [];
    try {
      const service = quietService();
      service.subscribeLaneD("RunResultCommitted", (e) => events.push(e));
      service.subscribeLaneD("MetaUpgradePurchased", (e) => events.push(e));
      service.subscribeLaneD("CreatureUnlocked", (e) => events.push(e));
      const { load } = await service.load();
      expect(load.class).toBe("loaded");
      expect(load.writeBack).toBe(false);
      expect(spy.putsTo("profile")).toBe(0); // VACUITY TARGET (§6.8): delete this line / break the branch and it goes RED
      expect(spy.putsTo("profile_backup")).toBe(0);
      expect(spy.putsTo("characters")).toBe(0);
      expect(events).toHaveLength(0);
      expect(await quarantineList()).toHaveLength(0);
    } finally {
      spy.restore();
    }
  });

  it("control: the SAME assertions go red-material on a load that MUST write (migrated ⇒ writeBack true, puts > 0)", async () => {
    await plant("profile", SAVE_LOCAL_KEY, JSON.stringify(V10_ENVELOPE));
    const spy = installWriteSpy();
    try {
      const { load } = await quietService().load();
      expect(load.class).toBe("migrated");
      expect(load.writeBack).toBe(true);
      expect(spy.putsTo("profile")).toBe(1);
    } finally {
      spy.restore();
    }
  });
});

describe("REV3-03 — concurrent loads on an F6 store: the recovery write obeys the §8.4 :952 mutex AND copy-dedupe protects retained evidence", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("two concurrent load()s: maxConcurrent(profile) === 1 at the STORE SPY, and a pre-existing legitimate quarantine entry SURVIVES", async () => {
    const primaryGarbage = "primary-garbage{{{double-load";
    const backupGarbage = "backup-garbage{{{double-load";
    await plant("profile", SAVE_LOCAL_KEY, primaryGarbage);
    await plant("profile_backup", SAVE_LOCAL_KEY, backupGarbage);
    // A legitimate older copy the cap must not spend on duplicates (the
    // §9.3.5 evidence this store exists to preserve).
    const legitKey = await quarantineAdd("LEGIT-OLD-COPY", "migration_failed"); // §6.4 :657 doc-named reason
    const txSpy = installTxSpy(); // AFTER seeding — counts READWRITE txs at the store
    try {
      const service = quietService();
      const [first, second] = await Promise.all([service.load(), service.load()]);
      expect(first.load.class).toBe("F6-fresh");
      expect(second.load.class).toBe("F6-fresh");
      // §8.4 `:952` "at most one transaction is open" — measured at the
      // store, not from the code path. Pre-fix the F6 fresh write bypassed
      // the tail: two loads ran two profile transactions at once (measured
      // pre-fix: maxConcurrent === 2).
      expect(txSpy.maxConcurrent("profile")).toBe(1);
      // Copy-dedupe: the second load's copies of the SAME bytes resolve to
      // the existing entries instead of re-adding. Pre-fix (measured): four
      // adds against the cap of 3 — the LEGIT entry was evicted
      // (`legitStillThere: false`, retained `[primary, backup, backup]`).
      const q = await quarantineList();
      expect(q.map((i) => i.entry.record)).toEqual([
        "LEGIT-OLD-COPY",
        primaryGarbage,
        backupGarbage,
      ]);
      expect(q.some((i) => i.key === legitKey)).toBe(true); // legitStillThere
      // And the recovery write still happened: the fresh default is stored.
      const stored = parseEnvelope<Record<string, unknown>>(
        await readRecord("profile", SAVE_LOCAL_KEY),
      );
      expect(stored.ok).toBe(true);
    } finally {
      txSpy.restore();
    }
  });

  it("control (dedupe the other direction): a load on a CLEAN store quarantines nothing and the LEGIT copy is untouched", async () => {
    await plant("profile", SAVE_LOCAL_KEY, goldenText());
    const legitKey = await quarantineAdd("LEGIT-OLD-COPY", "migration_failed");
    try {
      const { load } = await quietService().load();
      expect(load.class).toBe("loaded");
      const q = await quarantineList();
      expect(q.map((i) => i.entry.record)).toEqual(["LEGIT-OLD-COPY"]); // dedupe never invents entries either
      expect(q[0]?.key).toBe(legitKey);
    } finally {
      /* no spy installed — this control pins the dedupe check is a SKIP, not a filter of real evidence */
    }
  });
});

describe("REV3-04 — §6.6.5 contentVersion mismatch: reported, not fatal — BOTH directions (§6)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("plant stamped with a FOREIGN contentVersion: load proceeds AND the log carries the {saved, running} pair", async () => {
    const entries: Record<string, unknown>[] = [];
    await plant(
      "profile",
      SAVE_LOCAL_KEY,
      envelopeText(V11_PAYLOAD, { contentVersion: "v9-foreign-not-running" }),
    );
    const service = new SaveService({ log: (e) => entries.push(e) });
    const { doc, load } = await service.load();
    expect(load.class).toBe("loaded"); // "reported, not fatal" — the mismatch never refuses the load
    expect(doc).toEqual(V11_PAYLOAD);
    const mismatches = entries.filter((e) => e["contentVersionMismatch"] === true);
    expect(mismatches).toHaveLength(1);
    expect(mismatches[0]).toMatchObject({
      where: "loadProfile",
      savedContentVersion: "v9-foreign-not-running",
      runningContentVersion: CONTENT_VERSION, // imported — the test cannot drift from the running build
    });
  });

  it("control: plant stamped with the RUNNING CONTENT_VERSION loads with NO mismatch line", async () => {
    // The opposite direction: a test suite whose every fixture is a mismatch
    // (env.ts's default stamp is foreign on purpose) cannot see the
    // no-mismatch path at all — this control is the second half of §6's
    // both-directions rule. Break the guard to always-log and this goes RED.
    await plant(
      "profile",
      SAVE_LOCAL_KEY,
      envelopeText(V11_PAYLOAD, { contentVersion: CONTENT_VERSION }),
    );
    const entries: Record<string, unknown>[] = [];
    const service = new SaveService({ log: (e) => entries.push(e) });
    const { load } = await service.load();
    expect(load.class).toBe("loaded");
    expect(entries.filter((e) => e["contentVersionMismatch"] === true)).toHaveLength(0);
  });
});
