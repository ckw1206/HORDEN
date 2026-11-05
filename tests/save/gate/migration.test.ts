/**
 * M8 GATE SUITE (T6b) — the migration arms of the roadmap exit gate.
 *
 * CONTRACT (`15-roadmap.md` §5 M8, section :1277; table row :169): "a v1
 * fixture migrates forward to the current version"; the gate block: "A real
 * historical fixture per `12` §13.3" (:1306-:1307) and "**Migration direction
 * only forward**, per the note below." (:1323) — the note records the
 * original gate's error: "'and back' is a downgrade migration, which `12`
 * explicitly refuses (`12:428` 'A record NEWER than the build is refused,
 * not migrated')".
 *
 * PROVENANCE OF THE WORD "historical" (M8 fix round, P10). The gate's sentence
 * is quoted above because that is what `15` says; it is NOT a claim about these
 * two files. They are **spec-derived**: `profile_v1_0.json` is `12` §6.5's
 * worked example transcribed into the 1.0 shape (the `emberlingUnlocked`-style
 * booleans of `:712-715`), and `profile_v1_1.json` is the §13.2 chain GOLDEN —
 * the current-version expectation, not a record of anything. §13.3's words
 * "as that version actually wrote it" are met in shape only, and the roadmap
 * itself concedes the reason at `15-roadmap.md:1326-1330`: "M8 is the *first*
 * persistence milestone, so on the day it lands there is no v2 to migrate to
 * and no v1 record on disk to migrate from". Nothing here is captured from a
 * shipped build, because none has ever existed; what IS verified by this file
 * is the digest pair, recomputed from the committed bytes below.
 *
 * The named digests are the gate's OWN fixed pair (`docs/evidence/M8/`
 * rounds; task brief): v1.0 payload `fc0473c27696cea2` → golden v1.1 payload
 * `53ad3e1f8885690b`. Per the brief they are VERIFIED BY RECOMPUTING here —
 * `fnv1a64Hex(canonicalPayload(fixture.payload))` over the fixture bytes
 * themselves — not taken on trust from any fixture header.
 *
 * "EXACTLY ONE step" is the chain's own shape (§6.3, `12-save.md:635-638`):
 * `CHAIN` lists one entry and `planSteps` bridges 1.0→1.1 with one step,
 * 1.1→1.1 with ZERO steps (`:647` "zero steps"; §6.8 `:780` "no write is
 * forced"), anything newer with the `newer-than-build` refusal — the one
 * direction `12` :428 allows to be a plan at all is the forward one.
 *
 * Discrimination (§6): harness-level break-demos RUN per headline assertion
 * (footers name them); the chain module itself is proven by this plan-level
 * pin plus tests/save/schema/chain.test.ts (its own suite).
 */

import { beforeEach, describe, expect, it } from "vitest";
import { canonicalPayload } from "@/services/save/canonical";
import { parseEnvelope } from "@/services/save/envelope";
import { fnv1a64Hex } from "@/services/save/integrity";
import { CHAIN, SAVE_VERSION, planSteps } from "@/services/save/migrations";
import { SaveService } from "@/services/save/save-service";
import { SAVE_LOCAL_KEY, readRaw } from "@/services/save/storage";
import type { ProfileDoc } from "@/services/save/types";
import { V10_ENVELOPE, V11_ENVELOPE, freshIndexedDb, plant } from "../service/env";

/** The gate's fixed digest pair (task brief / GATE-RUN rounds). */
const V10_DIGEST = "fc0473c27696cea2";
const V11_DIGEST = "53ad3e1f8885690b";

describe("M8 gate :169/:1306 — the fixtures are what the gate says they are (spec-derived v1.0 shape + §13.2 golden; see the header)", () => {
  it("recomputed payload digests equal the gate's fixed pair (verify-by-recompute, not trust)", () => {
    const v10 = V10_ENVELOPE as unknown as { saveVersion: string; payload: unknown };
    const v11 = V11_ENVELOPE as unknown as { saveVersion: string; payload: unknown };
    expect(v10.saveVersion).toBe("1.0");
    expect(v11.saveVersion).toBe("1.1");
    expect(fnv1a64Hex(canonicalPayload(v10.payload))).toBe(V10_DIGEST);
    expect(fnv1a64Hex(canonicalPayload(v11.payload))).toBe(V11_DIGEST);
    // the fixtures are parseable envelopes with VALID integrity over their
    // own payloads — the §13.3 "literal record as that version wrote it"
    // claim, checked against the bytes, not a comment:
    for (const text of [JSON.stringify(V10_ENVELOPE), JSON.stringify(V11_ENVELOPE)]) {
      const parsed = parseEnvelope<ProfileDoc>(text);
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) continue;
      expect(parsed.envelope.integrity.value).toBe(
        fnv1a64Hex(canonicalPayload(parsed.envelope.payload)),
      );
    }
    // BREAK-DEMO (harness-level, RUN 2026-11-05): the pin recomputed over a
    // payload with currency.essenceBalance + 1 → RED — `expected
    // '25d06d07725b1e63' to be 'fc0473c27696cea2'`; restored → GREEN. A
    // fixture re-serialized from mutated data (not the committed bytes the
    // gate names) cannot pass — its digest differs from the pin. The pin
    // verifies BYTES, not pedigree: it cannot tell a capture from a
    // transcription, and this file does not claim otherwise (P10).
  });
});

describe("M8 gate :169/:1323 — forward-only migration, EXACTLY ONE step", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("the chain plans exactly one step 1.0→1.1, ZERO steps for current, and refuses newer (one direction only)", () => {
    expect(SAVE_VERSION).toBe("1.1");
    expect(CHAIN.length).toBe(1); // §6.3 `12-save.md:635-638`'s one-step sketch
    const forward = planSteps("1.0", SAVE_VERSION);
    expect(forward.ok).toBe(true);
    if (forward.ok) {
      expect(forward.steps.length).toBe(1); // EXACTLY ONE step — the gate's word
      expect(forward.steps[0]?.from).toBe("1.0");
      expect(forward.steps[0]?.to).toBe("1.1");
    }
    const current = planSteps(SAVE_VERSION, SAVE_VERSION);
    expect(current.ok).toBe(true);
    if (current.ok) expect(current.steps).toHaveLength(0); // §6.3.5 :647 zero steps
    const newer = planSteps("9.9", SAVE_VERSION); // the refused direction (12:428)
    expect(newer.ok).toBe(false);
    if (!newer.ok) expect(newer.reason).toBe("newer-than-build");
    const gap = planSteps("0.9", SAVE_VERSION); // unbridgeable: refused too, never "backfilled"
    expect(gap.ok).toBe(false);
    if (!gap.ok) expect(gap.reason).toBe("chain-gap");
    // BREAK-DEMO (harness-level, RUN 2026-11-05): CHAIN spliced EMPTY at
    // runtime (a fabricated no-step world — the module's one exported array
    // is `readonly` in type but mutable at runtime; the demo edited ONLY this
    // test file) → `forward.ok` went RED (`expected false to be true`, the
    // plan falls to chain-gap); restored → GREEN. The same splice bled into
    // the next test in the same process — see its footer for the third RED.
  });

  it("v1.0 fixture planted RAW → service.load migrates it forward; result.doc IS the golden v1.1 (digest :1323 pair)", async () => {
    // The committed v1.0 shape, verbatim — spec-derived from §6.5, planted with
    // NO normalization so the step receives exactly what the file holds.
    const v10Text = JSON.stringify(V10_ENVELOPE);
    expect(fnv1a64Hex(canonicalPayload((V10_ENVELOPE as { payload: unknown }).payload))).toBe(
      V10_DIGEST,
    );
    await plant("profile", SAVE_LOCAL_KEY, v10Text);

    const service = new SaveService({ log: () => undefined });
    const result = await service.load();
    expect(result.load.class).toBe("migrated"); // :169 "migrates forward to the current version"
    if (result.load.class === "migrated") {
      expect(result.load.from).toBe("1.0");
      expect(result.load.writeBack).toBe(true); // a migrated load MUST write back
    }
    // the migrated doc hashes to the golden v1.1's payload digest — the gate
    // pair fc0473c27696cea2 → 53ad3e1f8885690b, end to end through the
    // REAL service + storage + fake-indexeddb:
    expect(fnv1a64Hex(canonicalPayload(result.doc))).toBe(V11_DIGEST);
    // and the durable record now carries the current version (write-back
    // landed) with valid integrity:
    const raw = await readRaw("profile", SAVE_LOCAL_KEY);
    const stored = parseEnvelope<ProfileDoc>(raw as string);
    expect(stored.ok).toBe(true);
    if (!stored.ok) return;
    expect(stored.envelope.saveVersion).toBe(SAVE_VERSION);
    expect(fnv1a64Hex(canonicalPayload(stored.envelope.payload))).toBe(V11_DIGEST);
    // BREAK-DEMO (RUN 2026-11-05, harness-level): with the chain spliced
    // empty by the previous test's demo (module-level CHAIN, same process —
    // disclosed), the REAL service could not migrate the planted v1.0: this
    // test went RED at `expected 'F5-refused' to be 'migrated'` — the pin
    // pair (class + digest) cannot coincide with a no-migration world
    // (AGENTS §6: expected value chosen so it differs from the buggy one).
    // Restored → GREEN.
  });
});
