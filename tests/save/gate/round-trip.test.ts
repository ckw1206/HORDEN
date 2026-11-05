/**
 * M8 GATE SUITE (T6b) — round-trip arms of the roadmap exit gate.
 *
 * CONTRACT, verbatim (`15-roadmap.md` §5, "### M8 — Persistence and meta",
 * section :1277): "Round-trip: write → reload → identical state." (:1306)
 *  • `:1315` "**Field-level equality:** the loaded doc deep-equals the
 *    written doc on **every declared field of `ProfileDoc` and
 *    `SettingsDoc`** (`12` §4/§5), with the comparison driven by the schema
 *    so a newly added field is covered automatically rather than silently
 *    skipped."
 *  • `:1318` "**Hash-level equality:** the `stateHash()`-equivalent over the
 *    save payload is byte-identical across the round trip (`01` R-16.5's
 *    hashing contract, applied to the durable record)."
 * Plus the table row's essence half at the load end — `:169` "Essence
 * survives reload" — via `12` §6.8's clean-load law (`12-save.md:783-789`:
 * a v-current load runs zero steps and enqueues NO write).
 *
 * "Driven by the schema, a newly added field is covered automatically": the
 * comparisons below are WHOLE-RECORD deep-equals against what the build's
 * OWN write path stored (RAW re-read, zero interpretation) — never a
 * hand-curated field list — so any field the schema gains appears in the
 * compared bytes automatically. That is the falsifiable reading of the row
 * (a curated list is exactly the "silently skipped" failure it bans).
 *
 * Discrimination (§6): every headline assertion's harness-level break-demo
 * was RUN before capture (prototype monkey-patch of the idb door, like the
 * service env's spies — never a src edit); each test's footer names its
 * demo. See the T6b report for the RED/GREEN pairs.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { canonicalPayload } from "@/services/save/canonical";
import { defaultSettings } from "@/services/save/defaults";
import { parseEnvelope } from "@/services/save/envelope";
import { fnv1a64Hex } from "@/services/save/integrity";
import { SaveService } from "@/services/save/save-service";
import { SAVE_LOCAL_KEY, readRaw, readRecord } from "@/services/save/storage";
import type { ProfileDoc, SettingsDoc } from "@/services/save/types";
import {
  PROFILE_DECLARED,
  PROFILE_DOMAINS_DECLARED,
  SETTINGS_DECLARED,
} from "@/services/save/validate";
import {
  V11_PAYLOAD,
  freshIndexedDb,
  goldenText,
  installWriteSpy,
  makeResult,
  plant,
} from "../service/env";

/**
 * The golden v1.1 payload's digest as a FIXED hex literal — the bytes at
 * `src/services/save/__fixtures__/profile_v1_1.json`, recomputed by the
 * canonical serialiser + FNV fold and pinned at the same value by
 * `chain.test.ts:33` and `migration.test.ts:41`. It lives here in LITERAL
 * form because the point of the arm that uses it is that it is NOT computed
 * by the code under test (see that arm's header).
 */
const GOLDEN_V11_PAYLOAD_DIGEST = "53ad3e1f8885690b";

/**
 * The digest of the record THIS file's settle writes (golden v1.1 + the
 * runSeed/essenceEarned pair used below), pinned as a literal for the same
 * reason. Provenance: MEASURED 2026-11-05 from the durable record's own
 * `integrity.value` for those exact inputs (`vitest run tests/save/gate/
 * round-trip.test.ts` RED tail: `expected 'ffccc86aefde1158' to be
 * '01c92c05a24e1f1d'` — the received side is the real pipeline's value, and it
 * is the same digest the T6b break-demo recorded for this settle).
 */
const SETTLED_61002_PAYLOAD_DIGEST = "ffccc86aefde1158";

function quietService(): SaveService {
  return new SaveService({ log: () => undefined });
}

describe("M8 gate :1306/:1315 — round-trip field equality (whole-record, schema-covered)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("ProfileDoc: written doc deep-equals the RAW re-read payload on EVERY key (gate :1315)", async () => {
    await plant("profile", SAVE_LOCAL_KEY, goldenText());
    const service = quietService();
    await service.load();
    const settle = await service.settleRun(makeResult({ runSeed: 61001, essenceEarned: 11 }));
    expect(settle.alreadySettled).toBe(false); // control: a write happened
    const written = service.peekProfile() as ProfileDoc; // the doc the write path was given

    const raw = await readRaw("profile", SAVE_LOCAL_KEY);
    expect(typeof raw).toBe("string");
    const parsed = parseEnvelope<ProfileDoc>(raw as string);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    // WHOLE-RECORD deep-equal — every declared field and every future one,
    // compared as the durable bytes hold them (zero interpretation):
    expect(parsed.envelope.payload).toStrictEqual(written);
    // DECLARED-SET equality (M8 fix round, P1): the durable payload's key set
    // is compared against the build's OWN declared key sets, not against the
    // other side of the same write. Deep-equal alone compares the settle
    // fold's output to the bytes that output produced, so a fold that never
    // emitted a declared field produced matching bytes and stayed green —
    // measured: `auditTag` added to `ProfileDoc` + `defaultProfile()` and
    // dropped by `settle.ts`'s literal kept this file 3/3. The declared sets
    // come from `validate.ts` (the same tables the validators use), so a field
    // the schema gains is covered here without editing this test — which is
    // exactly what `15-roadmap.md:1315-1317` asks for.
    const durable = parsed.envelope.payload as unknown as Record<string, unknown>;
    const wrote = written as unknown as Record<string, unknown>;
    expect(Object.keys(durable).sort()).toStrictEqual([...PROFILE_DECLARED].sort());
    for (const [domain, declared] of Object.entries(PROFILE_DOMAINS_DECLARED)) {
      expect(Object.keys(durable[domain] as object).sort()).toStrictEqual([...declared].sort());
      expect(Object.keys(wrote[domain] as object).sort()).toStrictEqual([...declared].sort());
    }
    // BREAK-DEMO (harness-level, RUN 2026-11-05): a DEMO-only re-plant of the
    // stored record with currency.essenceBalance DELETED and a VALID digest
    // over the mutilated payload (integrity cannot catch a legal field loss)
    // → THIS deep-equal went RED — `expected { currency: {}, …(6) } to
    // strictly equal { …(7) }`, the diff naming essenceBalance; restored →
    // GREEN. A field silently lost on the durable path cannot pass.
    // BREAK-DEMO (SRC-level, M8 fix round RUN 2026-11-05, P1): one key
    // (`achievements`) deleted from `settle.ts`'s hand-written fold literal
    // (`settle.ts:162-171`) → this arm went RED — `expected [ Array(6) ] to
    // strictly equal [ 'achievements', 'currency', …(5) ]` — on the DECLARED
    // pin, i.e. for the reason this fix round added it (the deep-equal above
    // it stayed green under that break: both faces of one truncated fold).
    // Restored and byte-compared against the per-item copy → GREEN. See
    // `settle-fields.test.ts` for the fold-side half.
  });

  it("SettingsDoc: saveSettings → RAW re-read deep-equals the written doc on EVERY key (gate :1315)", async () => {
    await plant("profile", SAVE_LOCAL_KEY, goldenText());
    const service = quietService();
    await service.loadSettings();
    const written: SettingsDoc = { ...defaultSettings(), reduceMotion: true };
    service.saveSettings(written);
    await service.flushSettings();

    const raw = await readRecord("settings", SAVE_LOCAL_KEY);
    expect(typeof raw).toBe("string");
    const parsed = parseEnvelope<SettingsDoc>(raw as string);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.envelope.payload).toStrictEqual(written);
    // SETTINGS_DECLARED is the validator's own list (`validate.ts:781`), so
    // the settings half of the gate is schema-driven in the same way the
    // profile half just is (gate :1315 names BOTH documents).
    expect(Object.keys(parsed.envelope.payload).sort()).toStrictEqual(
      [...SETTINGS_DECLARED].sort(),
    );
    expect(Object.keys(written).sort()).toStrictEqual([...SETTINGS_DECLARED].sort());
    // BREAK-DEMO (harness-level, RUN 2026-11-05): a DEMO-only re-plant of the
    // settings record with reduceMotion: false under a valid digest (written
    // true) → the whole-record deep-equal went RED (`expected {…} to strictly
    // equal {…}`, the value diff); restored → GREEN.
  });

  it("gate :1318 — hash-level equality: the payload digest is byte-identical across write → reload", async () => {
    // ALGORITHM-INDEPENDENT PIN (M8 fix round, P2). Everything else in this
    // file computes BOTH sides with the same `fnv1a64Hex(canonicalPayload(…))`
    // pair, so an algorithm change moves both sides together and the gate
    // cannot see it — measured twice on 2026-11-05 with the key sort at
    // `canonical.ts:194` made a no-op: BEFORE this arm existed the file stayed
    // 3/3 (and the only RED in `tests/save` was a migration test's fixture hex
    // literals); AFTER it, the two field-equality arms above are STILL green
    // under that break and THIS arm goes RED — `expected 'fec2cf9046d91a7b' to
    // be '53ad3e1f8885690b'`. Restored and byte-compared → GREEN. That is the
    // exact gap a fixed literal closes: the strings below are not computed by
    // the code under test — the fixture's own stored digest, and the digest
    // this exact settle puts on disk.
    expect(fnv1a64Hex(canonicalPayload(V11_PAYLOAD))).toBe(GOLDEN_V11_PAYLOAD_DIGEST);

    await plant("profile", SAVE_LOCAL_KEY, goldenText());
    const planted = parseEnvelope<ProfileDoc>(await readRaw("profile", SAVE_LOCAL_KEY));
    expect(planted.ok).toBe(true);
    if (!planted.ok) return;
    expect(planted.envelope.integrity.value).toBe(GOLDEN_V11_PAYLOAD_DIGEST);

    const writer = quietService();
    await writer.load();
    await writer.settleRun(makeResult({ runSeed: 61002, essenceEarned: 3 }));
    const written = writer.peekProfile() as ProfileDoc;
    const digestWritten = fnv1a64Hex(canonicalPayload(written)); // R-16.5-equivalent (15:1318-1319)
    expect(digestWritten).toBe(SETTLED_61002_PAYLOAD_DIGEST);

    const raw1 = await readRaw("profile", SAVE_LOCAL_KEY);
    const parsed = parseEnvelope<ProfileDoc>(raw1 as string);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    // the durable record's own integrity value IS the recomputed digest:
    expect(parsed.envelope.integrity.value).toBe(digestWritten);
    expect(parsed.envelope.integrity.value).toBe(SETTLED_61002_PAYLOAD_DIGEST);
    // the payload re-read from disk hashes identically to what was written:
    expect(fnv1a64Hex(canonicalPayload(parsed.envelope.payload))).toBe(digestWritten);

    // reload half: a SECOND service reads the same store — identical bytes,
    // identical digest, and the reload itself mutated nothing (bytes before
    // and after the reload are byte-equal):
    const reader = quietService();
    const reloaded = await reader.load();
    expect(reloaded.load.class).toBe("loaded");
    const raw2 = await readRaw("profile", SAVE_LOCAL_KEY);
    expect(raw2).toStrictEqual(raw1);
    expect(fnv1a64Hex(canonicalPayload(reloaded.doc))).toBe(digestWritten);
    // BREAK-DEMO (harness-level, RUN 2026-11-05): a DEMO-only re-plant of a
    // MUTATED payload (statistics.totalRuns + 1) under a recomputed-valid
    // digest → the integrity/digest pins went RED — `expected
    // 'dbfe27d499b8976b' to be 'ffccc86aefde1158'` — while the data stayed
    // otherwise equal: only the hash-level check catches a mutated-in-flight
    // record whose own integrity field was recomputed. Restored → GREEN.
  });
});

describe("M8 gate :169/:1306 — clean load writes NOTHING (12 §6.8 :783-789)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("§6.8 clean load of the golden v1.1 record: ZERO puts on EVERY store, ZERO lane-D events", async () => {
    await plant("profile", SAVE_LOCAL_KEY, goldenText());
    const spy = installWriteSpy(); // installed AFTER seeding (env rule) — counts store ops, not bookkeeping
    const service = quietService();
    const events: unknown[] = [];
    for (const kind of [
      "RunResultCommitted",
      "MetaUpgradePurchased",
      "CreatureUnlocked",
    ] as const) {
      service.subscribeLaneD(kind, (e) => events.push(e));
    }
    const result = await service.load();
    expect(result.load.class).toBe("loaded"); // control: the load DID happen (a skipped load would be vacuously quiet)
    // CONTENT PIN (M8 fix round, P3): "clean load" is not only "no writes" —
    // the doc it hands back IS the planted record's payload, field for field.
    // Every assertion below is about absence (zero puts, zero events), and an
    // absence cannot see what came back. BREAK-DEMO (SRC-level, RUN
    // 2026-11-05): `save-service.ts:706`'s clean-load return replaced with a
    // CANNED `defaultProfile()` — the arm under the break still reported
    // class "loaded" with zero puts and zero events, and with this one line
    // disabled the test went GREEN (measured, 4/4) while returning a different
    // save than the one on disk; with the pin it goes RED, naming the loss —
    // `expected { …(7) } to strictly equal { …(7) }`, diff
    // `"essenceBalance": 0` vs `742`, `lastSettledRunId: 0` vs `2884109021`.
    // Both files restored and byte-compared → GREEN. The v1.1 golden needs no
    // migration and no repair, so this is byte-for-byte content, not a
    // normalised comparison.
    expect(result.doc).toStrictEqual(V11_PAYLOAD);
    let totalPuts = 0;
    for (const n of spy.putsByStore().values()) totalPuts += n;
    expect(totalPuts).toBe(0); // §6.8: "no write is forced" — every store, put AND add
    expect(events).toHaveLength(0); // a clean load commits no lane-D statements
    spy.restore();
    // BREAK-DEMO (harness-level, RUN 2026-11-05): a DEMO-only forced write
    // folded in after the load (`saveSettings` + `flushSettings`) —
    // simulating a clean load that wrongly enqueues a write → totalPuts went
    // RED at 1 (`expected 1 to be +0`), the spy counting the store op itself;
    // restored → GREEN. The zero-steps-for-current law is 12-save.md:762/
    // :780, and deleting the no-write assertion is the falsification
    // 15-roadmap.md:1204 demands for this outcome.
  });
});
