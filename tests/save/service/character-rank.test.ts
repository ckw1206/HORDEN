/**
 * T5 — `SaveService.settleCharacterRank`, the `characters[charId]`-only durable
 * write (`12-save.md` §8.1's T5 row, §8.1.1's case table "a D8 change with no
 * accompanying account-profile change", §8.1.2 clauses 1–2; owner decision O-2,
 * 2026-11-05). This is the **headless half** of the evidence for the one
 * save-module gap edit the M8.1 mount made; the browser half is
 * `tests/browser/m8-save-reload.spec.ts` (`@M8`) on real Chromium IndexedDB.
 *
 * **Why the suite cares about both directions.** Every claim this method makes
 * is a two-sided one, and a one-directional test cannot tell "correct" from
 * "never happens" (`AGENTS.md` §6):
 *
 * - it writes **exactly one** record for a changed rank — and writes **nothing**
 *   for a rank that did not change (§8.1: a durable write happens on an event,
 *   so an event that changes no value writes no bytes);
 * - it leaves the account half **byte-identical** — and the profile write path
 *   is still alive behind it, since a `settleRun` for a fresh run must still
 *   bank after a rank write (O-2: "if the guest settle moved `lastSettledRunId`,
 *   T6 would be a no-op for every run");
 * - the guard it deliberately does NOT take is real: a settle of the id already
 *   in `lastSettledRunId` is still rejected (`§11.1`);
 * - a default is **read, never written** (§6.8) — and a missing record does not
 *   turn the port into a permanent no-op;
 * - rotation is **conditional on previous bytes** (§9.6's header: promote, then
 *   put), so a first-ever rank record leaves no backup slot behind;
 * - a base read that **fails** is refused as `store-unavailable` with no write —
 *   and the same input against a store that answers IS `unchanged`. These two
 *   results are one field apart and only the read tells them apart
 *   (`save-service.ts:1373-1391`), so the arm below measures both outcomes in
 *   one run over identical bytes.
 *
 * **Instrumentation.** The `env.ts` spies, not the service's own bookkeeping:
 * `installWriteSpy` counts what reaches `IDBObjectStore.prototype.put/add`, and
 * `installTxSpy` counts committed readwrite transactions per store and their
 * maximum overlap. So "no profile transaction" and "never two concurrent
 * characters transactions" are measurements at the store door. The one lever
 * `env.ts` does not carry is a failing base **READ**; this file supplies it as
 * `installReadFault`, the read-side mirror of the spy's `throwNextPutTo` —
 * `IDBObjectStore.prototype.get` raising inside the transaction body for one
 * store — and proves inside the test that the fault is live *and* leaves the
 * write direction working, so a refusal cannot be blamed on a dead database.
 *
 * **What this file does NOT claim.** It cannot exercise the D8 *fold* (the
 * max-fold of a `RunResult` onto a record) because that fold is not in the save
 * module: `RunResult` carries no creature id (INTAKE F-7, 05 Deferred Q-5.O), so
 * `settle.ts` refuses to synthesise a `CharacterDoc` transform and the M8.1 lab
 * folds and names the key itself. The fold is pinned headlessly in
 * `src/app/dev/save-lab-run.test.ts`; this file pins the write port it feeds.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { defaultCharacter } from "@/services/save/defaults";
import { parseEnvelope } from "@/services/save/envelope";
import { SaveService } from "@/services/save/save-service";
import { SAVE_LOCAL_KEY, readRaw, readRecord } from "@/services/save/storage";
import type { CharacterDoc, ProfileDoc } from "@/services/save/types";
import {
  V11_PAYLOAD,
  drainWriteQueue,
  envelopeText,
  freshIndexedDb,
  goldenText,
  installTxSpy,
  installWriteSpy,
  makeResult,
  plant,
} from "./env";

/** A good rank record, planted as real envelope text (env.ts's helper). */
const GOOD_CHAR: CharacterDoc = {
  bestRunScore: 1500,
  bestSurvivalTimeS: 610.5,
  runsCompleted: 9,
  tier: 2,
};

const LANE_D_KINDS = ["RunResultCommitted", "MetaUpgradePurchased", "CreatureUnlocked"] as const;

function quietService(): SaveService {
  return new SaveService({ log: () => undefined });
}

/** A lane-D + profile-change recorder, attached AFTER `load()` so the load's own
 * notifications cannot be mistaken for the write's. */
function observeEmissions(service: SaveService): {
  emitted: string[];
  profileChanges: () => number;
} {
  const emitted: string[] = [];
  for (const kind of LANE_D_KINDS) {
    service.subscribeLaneD(kind, () => {
      emitted.push(kind);
    });
  }
  let changes = 0;
  service.subscribeProfileChange(() => {
    changes += 1;
  });
  return { emitted, profileChanges: () => changes };
}

/** Read a stored record as a parsed envelope, insisting the record exists —
 * otherwise every `if (parsed.ok)` below would silently skip its assertions. */
async function storedPayload<T>(store: "characters" | "characters_backup", id: string): Promise<T> {
  const raw = await readRecord(store, id);
  expect(typeof raw, `${store}[${id}] must exist as stored text`).toBe("string");
  const parsed = parseEnvelope<T>(raw);
  expect(parsed.ok, `${store}[${id}] must parse as an envelope`).toBe(true);
  if (!parsed.ok) throw new Error("unreachable: the assertions above already failed");
  return parsed.envelope.payload;
}

/** The store-unavailable arm's own words, measured from `save-service.ts:1389` and
 * pinned like the F3 lines below. The arm's substance is `reason` plus zero writes,
 * asserted independently; if the wording ever changes, this const is the one line to
 * re-measure. */
const STORE_UNAVAILABLE_DETAIL =
  "base read of the record failed — disk content unconfirmed, nothing written";

interface Gettable {
  get(query: IDBValidKey | IDBKeyRange): IDBRequest;
}

type FaultedStore = { name: string };

/**
 * The store-unavailable fault: every `get` against `store` raises INSIDE the
 * transaction body, which is exactly where a real read failure kills a readonly
 * transaction — `runTx` (`storage.ts:269-285`) catches, aborts and re-raises, so
 * `readRecord(store, key)` rejects and `getCharacter` swallows that into
 * `F1-fresh` + `storeError` (`save-service.ts:1189-1199`), the premise of the
 * port's `store-unavailable` arm.
 *
 * This is the read-side twin of `installWriteSpy().throwNextPutTo` (same
 * mechanism, same place in the transaction, same `(this: {name})` scoping), and
 * it is deliberately narrower than every other fault this tree carries: it
 * touches ONE store and ONE method, leaving `put`/`add` and the other six stores
 * working. The arm below measures that liveness rather than assuming it — an
 * unfalsifiable fault would make the refusal worth nothing (`AGENTS.md` §6).
 */
function installReadFault(store: string): { restore(): void } {
  const proto = (globalThis as unknown as { IDBObjectStore: { prototype: Gettable } })
    .IDBObjectStore.prototype;
  const original = proto.get;
  proto.get = function (this: FaultedStore, query: IDBValidKey | IDBKeyRange): IDBRequest {
    if (this.name === store) throw new Error(`forced-read-failure(test):${store}`);
    return original.call(this, query);
  };
  return {
    restore: () => {
      proto.get = original;
    },
  };
}

describe("S8.1 T5 — settleCharacterRank, the characters-only rank write", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("a CHANGED rank writes exactly one characters record, promotes the previous bytes to the backup, and leaves the profile bytes identical", async () => {
    await plant("profile", SAVE_LOCAL_KEY, goldenText());
    await plant("characters", "emberling", envelopeText(GOOD_CHAR));
    const profileBytesBefore = await readRaw("profile", SAVE_LOCAL_KEY);

    const service = quietService();
    await service.load();
    const { emitted, profileChanges } = observeEmissions(service);
    const spy = installWriteSpy();
    const tx = installTxSpy();
    try {
      const next: CharacterDoc = { ...GOOD_CHAR, bestRunScore: 9801, bestSurvivalTimeS: 613 };
      const write = await service.settleCharacterRank("emberling", next);
      await drainWriteQueue();

      expect(write).toStrictEqual({ written: true, charId: "emberling", doc: next });
      // One record write for one event, and its one-deep promote (§9.2, §9.6).
      expect(spy.putsTo("characters")).toBe(1);
      expect(spy.putsTo("characters_backup")).toBe(1);
      // O-2: the account half is not part of this trigger.
      expect(spy.putsTo("profile")).toBe(0);
      expect(spy.putsTo("settings")).toBe(0);
      expect(tx.commits("characters")).toBe(1);
      expect(tx.commits("profile"), "no profile transaction at all").toBe(0);
      expect(tx.commits("settings")).toBe(0);
      // §8.1.2: "a guest settle emits nothing".
      expect(emitted).toStrictEqual([]);
      expect(profileChanges(), "the profile cache was never touched").toBe(0);

      // Byte identity of the profile record, then the two fields a caller might
      // wrongly fold into this trigger.
      const profileBytesAfter = await readRaw("profile", SAVE_LOCAL_KEY);
      expect(profileBytesAfter).toStrictEqual(profileBytesBefore);
      const parsedProfile = parseEnvelope<ProfileDoc>(profileBytesAfter);
      expect(parsedProfile.ok).toBe(true);
      if (parsedProfile.ok) {
        expect(parsedProfile.envelope.payload.lastSettledRunId).toBe(V11_PAYLOAD.lastSettledRunId);
        expect(parsedProfile.envelope.payload.currency.essenceBalance).toBe(742);
        expect(parsedProfile.envelope.payload.statistics.totalRuns).toBe(
          V11_PAYLOAD.statistics.totalRuns,
        );
      }

      // Durable round-trip: what was written is what a later read returns, and
      // the previous record survived in the backup slot.
      expect(await storedPayload<CharacterDoc>("characters", "emberling")).toStrictEqual(next);
      expect(await storedPayload<CharacterDoc>("characters_backup", "emberling")).toStrictEqual(
        GOOD_CHAR,
      );
      const readBack = await service.getCharacter("emberling");
      expect(readBack.load.class).toBe("loaded");
      expect(readBack.doc).toStrictEqual(next);
    } finally {
      spy.restore();
      tx.restore();
    }
  });

  it("CONTROL (other direction): a record already holding these values takes the NO-OP arm — zero puts, zero transactions, identical bytes", async () => {
    await plant("characters", "emberling", envelopeText(GOOD_CHAR));
    const bytesBefore = await readRaw("characters", "emberling");

    const service = quietService();
    await service.load();
    const { emitted } = observeEmissions(service);
    const spy = installWriteSpy();
    const tx = installTxSpy();
    try {
      const write = await service.settleCharacterRank("emberling", GOOD_CHAR);
      await drainWriteQueue();

      expect(write).toStrictEqual({ written: false, charId: "emberling", reason: "unchanged" });
      // Nothing at the store door at all — not "one write that changed nothing".
      expect(spy.order()).toStrictEqual([]);
      expect(tx.commits("characters")).toBe(0);
      expect(tx.commits("characters_backup")).toBe(0);
      expect(tx.commits("profile")).toBe(0);
      expect(await readRaw("characters", "emberling")).toStrictEqual(bytesBefore);
      expect(emitted).toStrictEqual([]);
    } finally {
      spy.restore();
      tx.restore();
    }
  });

  it("a missing record is a default READ that writes nothing (§6.8), and the rank write that follows has no previous bytes to promote (§9.6)", async () => {
    const service = quietService();
    await service.load();
    const spy = installWriteSpy();
    const tx = installTxSpy();
    try {
      const read = await service.getCharacter("emberling");
      expect(read.load.class).toBe("F1-fresh");
      expect(read.doc).toStrictEqual(defaultCharacter());
      await drainWriteQueue();
      expect(spy.order(), "§6.8: a default is read, never written").toStrictEqual([]);

      const first: CharacterDoc = {
        ...defaultCharacter(),
        bestRunScore: 100,
        bestSurvivalTimeS: 10.016666666666666,
      };
      const write = await service.settleCharacterRank("emberling", first);
      await drainWriteQueue();

      expect(write.written).toBe(true);
      expect(spy.putsTo("characters")).toBe(1);
      // The rotation is conditional: `previous === undefined` ⇒ no backup put
      // (`writeRecordWithRotation`'s step 2), so no phantom backup record.
      expect(spy.putsTo("characters_backup")).toBe(0);
      expect(await readRecord("characters_backup", "emberling")).toBeUndefined();
      expect(await storedPayload<CharacterDoc>("characters", "emberling")).toStrictEqual(first);
      // …and the same call again now IS the no-op arm, so the two arms are
      // distinguished by the record's contents and not by a per-session memory.
      expect((await service.settleCharacterRank("emberling", first)).written).toBe(false);
    } finally {
      spy.restore();
      tx.restore();
    }
  });

  it("input that is not a record at all is REJECTED and writes nothing; an empty charId is rejected too (§7.4 :874)", async () => {
    // Measured, and pinned rather than assumed. `validateCharacterDoc`'s own
    // header: it "repairs field-by-field and rejects only a structurally-not-a-record
    // payload (§7.4 `:874` class)". So the reject arm belongs to non-record input
    // ONLY — a record with one wrong-typed field is *repaired*, which is the next
    // test's subject. This test's first draft asserted the opposite and red; the
    // code was right and the premise was wrong, so the premise was corrected
    // against the documented behaviour — not the value corrected to pass
    // (`AGENTS.md` §6).
    await plant("characters", "emberling", envelopeText(GOOD_CHAR));
    const bytesBefore = await readRaw("characters", "emberling");
    const service = quietService();
    await service.load();
    const spy = installWriteSpy();
    try {
      for (const notARecord of [null, 42, "characters-not-a-record"]) {
        const rejected = await service.settleCharacterRank(
          "emberling",
          notARecord as unknown as CharacterDoc,
        );
        await drainWriteQueue();
        expect(rejected.written, `${String(notARecord)} must not be written`).toBe(false);
        expect(rejected).toMatchObject({ charId: "emberling", reason: "rejected" });
        expect(
          (rejected as { detail?: string }).detail ?? "",
          "the validator's reason is carried out, not swallowed",
        ).not.toBe("");
      }
      expect(spy.order(), "three rejections, zero bytes").toStrictEqual([]);
      expect(await readRaw("characters", "emberling")).toStrictEqual(bytesBefore);

      // D8 is keyed by a content id; an empty key names a record no read path
      // can find (§2.9.1).
      expect(await service.settleCharacterRank("", GOOD_CHAR)).toStrictEqual({
        written: false,
        charId: "",
        reason: "rejected",
        detail: "empty character id",
      });
      expect(spy.order(), "and that rejection wrote nothing either").toStrictEqual([]);
    } finally {
      spy.restore();
    }
  });

  it("a field that needs repair logs its F3 line, persists the REPAIRED value, and the backup keeps what the repair destroyed", async () => {
    // The saveSettings symmetry (§7.4 :851): this port writes what validation
    // produced. Pinned here with the repair's own words, measured verbatim in a
    // probe run — `"action":"out-of-grammar-defaulted","from":"1500","to":0` and
    // `"action":"out-of-range-clamped","from":-3,"to":0`.
    await plant("characters", "emberling", envelopeText(GOOD_CHAR));
    const log: Record<string, unknown>[] = [];
    const service = new SaveService({ log: (entry) => log.push(entry as Record<string, unknown>) });
    await service.load();

    const clamped = await service.settleCharacterRank("emberling", {
      ...GOOD_CHAR,
      bestRunScore: -5,
    });
    expect(clamped.written).toBe(true);
    if (!clamped.written) throw new Error("the clamp arm must still write the repaired record");
    expect(clamped.doc).toStrictEqual({
      ...GOOD_CHAR,
      bestRunScore: defaultCharacter().bestRunScore,
    });
    const f3 = log.filter(
      (entry) => entry["fClass"] === "F3" && entry["where"] === "settleCharacterRank",
    );
    expect(
      f3,
      "a clamped field arriving from a caller is named, never echoed silently",
    ).toHaveLength(1);
    expect((f3[0] as { id?: string }).id).toBe("emberling");
    expect(await storedPayload<CharacterDoc>("characters", "emberling")).toStrictEqual(clamped.doc);
    // …and §9.6's one-deep rotation preserved the value the repair destroyed:
    expect(await storedPayload<CharacterDoc>("characters_backup", "emberling")).toStrictEqual(
      GOOD_CHAR,
    );

    // MEASURED HAZARD, pinned as fact rather than assumed: a wrong-typed field is
    // DEFAULTED, so a caller that sends garbage for one field gets that field at
    // its D8 default — here the stored `runsCompleted: 9` is lowered to 0. The
    // repair line is the visible signal and the backup slot is the recovery, both
    // existing mechanisms; nothing here hides it. Reported to the coordinator as a
    // finding about the port's contract, and the reason the M8.1 lab's fold is
    // max-only and never echoes a `RunResult` field it has not read.
    const defaulted = await service.settleCharacterRank("emberling", {
      ...GOOD_CHAR,
      runsCompleted: "9x",
    } as unknown as CharacterDoc);
    expect(defaulted.written).toBe(true);
    if (!defaulted.written)
      throw new Error("the defaulted arm must still write the repaired record");
    expect(defaulted.doc.runsCompleted).toBe(defaultCharacter().runsCompleted);
    expect(defaulted.doc.bestSurvivalTimeS).toBe(GOOD_CHAR.bestSurvivalTimeS); // untouched fields survive
    expect(
      log.filter((entry) => entry["fClass"] === "F3" && entry["where"] === "settleCharacterRank"),
      "the second repair is logged too",
    ).toHaveLength(2);
    expect(await storedPayload<CharacterDoc>("characters", "emberling")).toStrictEqual(
      defaulted.doc,
    );
  });

  it("two rank writes never hold concurrent characters transactions (§8.4 :952's one-open-tx law, REV3-03)", async () => {
    const service = quietService();
    await service.load();
    const tx = installTxSpy();
    try {
      const [emberling, aquafin] = await Promise.all([
        service.settleCharacterRank("emberling", { ...GOOD_CHAR, tier: 1 }),
        service.settleCharacterRank("aquafin", { ...GOOD_CHAR, tier: 2 }),
      ]);
      await drainWriteQueue();
      expect([emberling.written, aquafin.written]).toStrictEqual([true, true]);
      expect(tx.commits("characters")).toBe(2);
      expect(tx.maxConcurrent("characters"), "the characters tail serialises them").toBe(1);
    } finally {
      tx.restore();
    }
  });

  it("does NOT take the §11.1 guard: after a rank write a fresh run still banks, and the already-settled id is still rejected (both directions)", async () => {
    // The O-2 law this port must satisfy: "if it moved lastSettledRunId, T6 would
    // be a no-op for every run". Both halves are asserted because each catches a
    // different defect — a rank write that consumed the id (T6 dead), and a
    // guard that was never live to begin with (double credit).
    await plant("profile", SAVE_LOCAL_KEY, goldenText());
    const service = quietService();
    await service.load();
    const { emitted } = observeEmissions(service);
    const spy = installWriteSpy();
    try {
      const rank = await service.settleCharacterRank("emberling", {
        ...GOOD_CHAR,
        bestRunScore: 9999,
      });
      expect(rank.written).toBe(true);
      expect(service.peekProfile()?.lastSettledRunId, "the guard field did not move").toBe(
        V11_PAYLOAD.lastSettledRunId,
      );
      expect(emitted, "and the rank write emitted nothing").toStrictEqual([]);

      // CONTROL FIRST, so the arm below cannot be satisfied by a guard that was
      // never live: the id the planted record already holds is rejected before
      // anything else in this test runs.
      expect(
        (await service.settleRun(makeResult({ runSeed: V11_PAYLOAD.lastSettledRunId })))
          .alreadySettled,
        "the already-settled id is rejected — the §11.1 guard is live",
      ).toBe(true);
      expect(emitted, "and a rejected settle emits nothing").toStrictEqual([]);

      // Direction 1: a DIFFERENT run still banks, through the same single-writer
      // queue — the outcome O-2 exists to protect.
      const settled = await service.settleRun(makeResult({ runSeed: 4242 }));
      expect(settled.alreadySettled, "T6 is NOT a no-op after a guest settle").toBe(false);
      expect(emitted).toStrictEqual(["RunResultCommitted"]);
      expect(service.peekProfile()?.lastSettledRunId).toBe(4242);
      expect(spy.putsTo("characters"), "the account settle wrote no second rank record").toBe(1);

      // Direction 2: that banked id is now itself rejected, and credits
      // nothing — asserted at the store door, not only in the return shape and
      // the emissions. The `putsTo` read above lands BEFORE this replay, so it
      // cannot see a write the replay makes; snapshot the spy's observable
      // order first (`order()` is the spy's live array, hence the length
      // snapshot), then require zero new puts across the replay once the queue
      // has drained — the same `drainWriteQueue()` every other arm here uses
      // to settle the queue before counting.
      const putsBeforeReplay = spy.order().length;
      const replay = await service.settleRun(makeResult({ runSeed: 4242 }));
      await drainWriteQueue();
      expect(replay).toStrictEqual({ alreadySettled: true });
      expect(emitted, "a rejected settle emits nothing").toHaveLength(1);
      expect(
        spy.order().slice(putsBeforeReplay),
        "refused with ZERO durable writes — no put/add reached any store across the replay",
      ).toStrictEqual([]);
    } finally {
      spy.restore();
    }
  });

  it("a FAILED base read is refused as store-unavailable with zero writes and never a false 'unchanged'; the same input on a healthy store IS 'unchanged' (§7.1 step 1's storeError, mirrored at the outcome level)", async () => {
    // Disk for the whole test, fixed before any fault: a real rank record whose
    // bytes a blind write would destroy, and a second record already holding the
    // D8 default — the shape `getCharacter`'s own F6 recovery write puts on disk
    // (`save-service.ts:1292-1293`), and the only content a healthy read can
    // honestly answer `unchanged` about.
    await plant("profile", SAVE_LOCAL_KEY, goldenText());
    await plant("characters", "emberling", envelopeText(GOOD_CHAR));
    await plant("characters", "aquafin", envelopeText(defaultCharacter()));
    const profileBytesBefore = await readRaw("profile", SAVE_LOCAL_KEY);
    const emberBytesBefore = await readRaw("characters", "emberling");
    const aquaBytesBefore = await readRaw("characters", "aquafin");

    // A LOGGING service (the repair arm's idiom, :281): the arm's own F-none
    // diagnostic at `save-service.ts:1384` is the only place this failure is
    // surfaced besides the return value, so counting it makes the refusal
    // attributable to the arm rather than merely observed in the result shape.
    const log: Record<string, unknown>[] = [];
    const service = new SaveService({ log: (entry) => log.push(entry as Record<string, unknown>) });
    await service.load();
    const { emitted, profileChanges } = observeEmissions(service);
    /** The arm's own line (:1384) counted — it carries no F-class, so
     * `storeUnavailable` is its only marker, and the `where` keeps `getCharacter`'s
     * `readFailed` line from being mistaken for it. */
    const unavailableLines = (): number =>
      log.filter(
        (entry) => entry["where"] === "settleCharacterRank" && entry["storeUnavailable"] === true,
      ).length;

    // CONTROL 0, pre-fault: the store answers a `characters` read normally, so the
    // fault below is a change of state and not the state of the database.
    const healthyBeforeFault = await service.getCharacter("emberling");
    expect(healthyBeforeFault.load.class).toBe("loaded");
    expect(healthyBeforeFault.doc).toStrictEqual(GOOD_CHAR);

    // FAULT SURVEY (what was rejected, and why). This tree carries four fault
    // idioms, and none of the first three is usable here because each fails the
    // READ by disabling everything around it:
    //  · `vi.stubGlobal("indexedDB", hostileAdapter)`
    //    (`schema/migration-step-1_0_to_1_1.test.ts:175-200`) — every store, reads
    //    AND writes, plus `localStorage`/`Date`; a refusal under it could not be
    //    attributed to the read arm. `indexedDB.deleteDatabase()` is the same
    //    problem with extra steps (and `freshIndexedDb()` already owns the factory).
    //  · Closing a connection (`storage/quarantine.test.ts:45`,
    //    `storage/records.test.ts:222`) — inerts here by construction: `runTx`
    //    opens its own connection per call (`storage.ts:268-288`), so a closed
    //    handle stops nothing the service later does.
    //  · Planting corrupt bytes — the read then SUCCEEDS and the record fails to
    //    parse: that is the F2/F6 family (this file's sibling arms), never
    //    `storeError`, so it cannot reach this arm at all.
    //  · `installWriteSpy().throwNextPutTo` (`env.ts:176-178`) — the write-side
    //    lever, the wrong direction for a read failure.
    // `installReadFault` is therefore the surgical one: `get` on ONE store raises
    // inside the transaction body, exactly where `throwNextPutTo` raises for a
    // write. Controls 1a–1c below measure that it is live, that the service
    // surfaces it as `storeError`, and that writes still commit.
    const fault = installReadFault("characters");
    try {
      const control = installWriteSpy();
      const controlTx = installTxSpy();
      try {
        // CONTROL 1a — the fault is LIVE at the store door: the production read
        // primitive rejects, it does not return `undefined` (an absent record).
        await expect(readRecord("characters", "emberling")).rejects.toThrow(/forced-read-failure/);
        // CONTROL 1b — and the service turns that rejection into the arm's premise:
        // `F1-fresh` WITH `storeError`, default in hand, no write-back.
        const faultedRead = await service.getCharacter("emberling");
        expect(faultedRead.load).toStrictEqual({
          class: "F1-fresh",
          storeError: true,
          notice: null,
          writeBack: false,
        });
        expect(faultedRead.doc).toStrictEqual(defaultCharacter());
        // CONTROL 1c — the fault kills the READ direction ONLY: a write to the
        // SAME store still reaches the door and its transaction still commits.
        // `plant` is the bare `writeRecord` primitive; the service's own
        // `writeRecordWithRotation` also `get`s the previous bytes
        // (`save-service.ts:1750-1757`) and would fail under this fault — which is
        // the hazard, and the reason the port must never reach it from a failed
        // read (asserted by Direction 1's zero puts, not by this line).
        await plant("characters", "probe-under-fault", envelopeText(GOOD_CHAR));
        expect(control.putsTo("characters"), "put reached the door while get() failed").toBe(1);
        expect(controlTx.commits("characters"), "…and that transaction committed").toBe(1);
        expect(controlTx.commits("profile"), "…with the account store never opened").toBe(0);
      } finally {
        control.restore();
        controlTx.restore();
      }

      // Fresh spies: everything below measures the three arms alone, with Control
      // 1c's one probe put out of the count.
      const spy = installWriteSpy();
      const tx = installTxSpy();
      try {
        // DIRECTION 1 — the arm's point. A changed rank arriving over a read that
        // failed must be REFUSED: `current.doc` here is the default, not disk, so
        // writing would rotate over bytes this port never saw.
        const refused = await service.settleCharacterRank("emberling", {
          ...GOOD_CHAR,
          bestRunScore: 9999,
        });
        await drainWriteQueue();
        expect(refused).toStrictEqual({
          written: false,
          charId: "emberling",
          reason: "store-unavailable",
          detail: STORE_UNAVAILABLE_DETAIL,
        });

        // DIRECTION 2 — the confusion this arm exists to prevent. A DEFAULT-equal
        // input over the same failed read reads as "no change" to any caller that
        // trusts `current.doc`, and the plain no-op arm sits one field away; the
        // port must not claim equality against bytes no read confirmed.
        const blind = await service.settleCharacterRank("aquafin", defaultCharacter());
        await drainWriteQueue();
        expect(blind).toStrictEqual({
          written: false,
          charId: "aquafin",
          reason: "store-unavailable",
          detail: STORE_UNAVAILABLE_DETAIL,
        });
        // Narrow the union the way the repair arm does (:289): a refusal that ever
        // came back as a write fails the `toStrictEqual` above, and this throw
        // names it before `.reason` is readable at all.
        if (blind.written) throw new Error("Direction 2 must measure a refusal, not a write");
        expect(blind.reason, "not the no-op arm — nothing confirmed these bytes").not.toBe(
          "unchanged",
        );

        // Both refusals, measured at the store door: no put, no committed
        // readwrite transaction on the rank store, its backup, or the account.
        expect(spy.order(), "two refusals, zero bytes at the door").toStrictEqual([]);
        expect(tx.commits("characters")).toBe(0);
        expect(tx.commits("characters_backup"), "no promote over bytes the read never saw").toBe(0);
        expect(tx.commits("profile"), "and no account transaction either").toBe(0);
        expect(emitted).toStrictEqual([]);
        expect(profileChanges(), "the profile cache was never touched").toBe(0);
        // The backup slots are empty in the DATA, not just uncounted: the one-deep
        // promote is the destruction this refusal prevents (§9.6, §6.8). These reads
        // also re-prove the fault's scope — `characters_backup` still answers.
        expect(await readRecord("characters_backup", "emberling")).toBeUndefined();
        expect(await readRecord("characters_backup", "aquafin")).toBeUndefined();
        // Both refusals logged themselves — §8.4's "never a silent loss" is the
        // caller-visible half of the refusal, and the count is what pins the
        // outcome above to the arm at :1373-1391.
        expect(unavailableLines(), "one line per refusal").toBe(2);

        // DIRECTION 3 — the healthy-store pair, on the SAME record, the SAME input
        // and the SAME bytes, with only the read restored: `unchanged`. This is
        // also the exact value the hypothesis "the store-unavailable arm never
        // fires" predicts for Direction 2; the two outcomes are measured in one run
        // and differ, so the hypothesis is falsified and the fault demonstrably
        // varied the thing it claims to vary. (`getCharacter` answering `loaded`
        // first is the proof the fault is reversible — the database was never dead.)
        fault.restore();
        const healthyRead = await service.getCharacter("aquafin");
        expect(healthyRead.load.class).toBe("loaded");
        expect(healthyRead.doc).toStrictEqual(defaultCharacter());
        const unchanged = await service.settleCharacterRank("aquafin", defaultCharacter());
        await drainWriteQueue();
        expect(unchanged).toStrictEqual({
          written: false,
          charId: "aquafin",
          reason: "unchanged",
        });
        if (unchanged.written) throw new Error("Direction 3 must measure the no-op arm");
        expect(unchanged.reason).not.toBe(blind.reason);
        expect(unavailableLines(), "the healthy arms logged no unavailable line").toBe(2);
        expect(spy.order(), "the three arms together still wrote nothing").toStrictEqual([]);
        expect(tx.commits("characters")).toBe(0);
        expect(tx.commits("profile")).toBe(0);

        // Nothing moved on disk across all three arms — the profile included.
        expect(await readRaw("profile", SAVE_LOCAL_KEY)).toStrictEqual(profileBytesBefore);
        expect(await readRaw("characters", "emberling")).toStrictEqual(emberBytesBefore);
        expect(await readRaw("characters", "aquafin")).toStrictEqual(aquaBytesBefore);

        // CLOSING CONTROL — the refusals were caused by the READ, not by a dead
        // write lane: with the read working, the very input Direction 1 refused is
        // written, and it promotes the SAME previous bytes the failed read could
        // not see (§9.6's promote-then-put order). `probe-under-fault` is read back
        // too: Control 1c's write really committed, it did not merely not throw.
        const putsBeforeHealthy = spy.order().length;
        const rank: CharacterDoc = { ...GOOD_CHAR, bestRunScore: 9999 };
        const written = await service.settleCharacterRank("emberling", rank);
        await drainWriteQueue();
        expect(written.written, "the write lane is alive once the read answers").toBe(true);
        if (!written.written) throw new Error("the healthy-store pair must WRITE");
        expect(written.doc).toStrictEqual(rank);
        expect(spy.order().slice(putsBeforeHealthy)).toStrictEqual([
          "put:characters_backup",
          "put:characters",
        ]);
        expect(await storedPayload<CharacterDoc>("characters_backup", "emberling")).toStrictEqual(
          GOOD_CHAR,
        );
        expect(await storedPayload<CharacterDoc>("characters", "probe-under-fault")).toStrictEqual(
          GOOD_CHAR,
        );
        expect(
          emitted,
          "and the whole test emitted nothing — no lane-D, no profile change",
        ).toStrictEqual([]);
      } finally {
        spy.restore();
        tx.restore();
      }
    } finally {
      // The fault is method- and store-scoped, but never left armed: it lives on a
      // shared prototype, so a leak would fail the next test's reads too.
      fault.restore();
    }
  });
});
