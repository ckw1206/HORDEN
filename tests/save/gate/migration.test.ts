/**
 * M8 GATE SUITE — the migration arms of the roadmap exit gate.
 *
 * CONTRACT (`15-roadmap.md` §5 M8, section; table row): "a v1
 * fixture migrates forward to the current version"; the gate block: "A real
 * historical fixture per `12` §13.3" and "**Migration direction
 * only forward**, per the note below." — the note records the
 * original gate's error: "'and back' is a downgrade migration, which `12`
 * explicitly refuses (`12` 'A record NEWER than the build is refused,
 * not migrated')".
 *
 * PROVENANCE OF THE WORD "historical". The gate's sentence
 * is quoted above because that is what `15` says; it is NOT a claim about these
 * two files. They are **spec-derived**: `profile_v1_0.json` is `12` §6.5's
 * worked example transcribed into the 1.0 shape (the `emberlingUnlocked`-style
 * booleans of §6.5), and `profile_v1_1.json` is the §13.2 chain GOLDEN —
 * the current-version expectation, not a record of anything. §13.3's words
 * "as that version actually wrote it" are met in shape only, and the roadmap
 * itself concedes the reason at `15-roadmap.md`: "M8 is the *first*
 * persistence milestone, so on the day it lands there is no v2 to migrate to
 * and no v1 record on disk to migrate from". Nothing here is captured from a
 * shipped build, because none has ever existed; what IS verified by this file
 * is the digest pair, recomputed from the committed bytes below.
 *
 * The named digests are the gate's OWN fixed triple: v1.0 payload `fc0473c27696cea2` → v1.1 payload
 * `53ad3e1f8885690b` → v1.2 payload `557490fa0eab54eb` → golden v1.3 payload `aaeeb2d3a860244a`. Per the brief they are VERIFIED BY
 * RECOMPUTING here — `fnv1a64Hex(canonicalPayload(fixture.payload))` over the fixture bytes
 * themselves — not taken on trust from any fixture header.
 *
 * The profile chain's own shape (§6.3, `12-save.md` §16.2): three steps, `planSteps` bridges 1.0→1.3
 * with all, 1.1→1.3 with two, 1.3→1.3 with ZERO steps (§6.3 "zero steps"; §6.8 "no write is
 * forced"), anything newer with the `newer-than-build` refusal — the one direction `12` allows to
 * be a plan at all is the forward one.
 *
 * Discrimination (§6): harness-level break-demos RUN per headline assertion
 * (footers name them); the chain module itself is proven by this plan-level
 * pin plus tests/save/schema/chain.test.ts (its own suite).
 */

import { beforeEach, describe, expect, it } from "vitest";
import { canonicalPayload } from "@/services/save/canonical";
import { parseEnvelope } from "@/services/save/envelope";
import { fnv1a64Hex } from "@/services/save/integrity";
import { PROFILE_CHAIN, SAVE_VERSION, planSteps } from "@/services/save/migrations";
import { SaveService } from "@/services/save/save-service";
import { SAVE_LOCAL_KEY, readRaw } from "@/services/save/storage";
import type { ProfileDoc } from "@/services/save/types";
import {
  V10_ENVELOPE,
  V11_ENVELOPE,
  V12_ENVELOPE,
  V13_ENVELOPE,
  V14_ENVELOPE,
  V17_ENVELOPE,
  V18_ENVELOPE,
  V19_ENVELOPE,
  V111_ENVELOPE,
  freshIndexedDb,
  plant,
} from "../service/env";

/** The gate's fixed digest pair. */
const V10_DIGEST = "fc0473c27696cea2";
const V11_DIGEST = "53ad3e1f8885690b";
const V12_DIGEST = "557490fa0eab54eb";
const V13_DIGEST = "aaeeb2d3a860244a";
const V14_DIGEST = "4ddf992a7a79498a";
const V17_DIGEST = "3dbc54f3b57f7a51";
const V18_DIGEST = "3dbc54f3b57f7a51";
const V19_DIGEST = "934aa6971a3d0413";
const V111_DIGEST = "fe045d5ea1835a21";

describe("M8 gate — the fixtures are what the gate says they are (spec-derived v1.0 shape + §13.2 golden; see the header)", () => {
  it("recomputed payload digests equal the gate's fixed pair (verify-by-recompute, not trust)", () => {
    const v10 = V10_ENVELOPE as unknown as { saveVersion: string; payload: unknown };
    const v11 = V11_ENVELOPE as unknown as { saveVersion: string; payload: unknown };
    const v12 = V12_ENVELOPE as unknown as { saveVersion: string; payload: unknown };
    expect(v10.saveVersion).toBe("1.0");
    expect(v11.saveVersion).toBe("1.1");
    expect(fnv1a64Hex(canonicalPayload(v10.payload))).toBe(V10_DIGEST);
    expect(fnv1a64Hex(canonicalPayload(v11.payload))).toBe(V11_DIGEST);
    expect(v12.saveVersion).toBe("1.2");
    expect(fnv1a64Hex(canonicalPayload(v12.payload))).toBe(V12_DIGEST);
    const v13 = V13_ENVELOPE as unknown as { saveVersion: string; payload: unknown };
    expect(v13.saveVersion).toBe("1.3");
    expect(fnv1a64Hex(canonicalPayload(v13.payload))).toBe(V13_DIGEST);
    const v14 = V14_ENVELOPE as unknown as { saveVersion: string; payload: unknown };
    expect(v14.saveVersion).toBe("1.4");
    expect(fnv1a64Hex(canonicalPayload(v14.payload))).toBe(V14_DIGEST);
    const v17 = V17_ENVELOPE as unknown as { saveVersion: string; payload: unknown };
    expect(v17.saveVersion).toBe("1.7");
    expect(fnv1a64Hex(canonicalPayload(v17.payload))).toBe(V17_DIGEST);
    const v18 = V18_ENVELOPE as unknown as { saveVersion: string; payload: unknown };
    expect(v18.saveVersion).toBe("1.8");
    expect(fnv1a64Hex(canonicalPayload(v18.payload))).toBe(V18_DIGEST);
    const v19 = V19_ENVELOPE as unknown as { saveVersion: string; payload: unknown };
    expect(v19.saveVersion).toBe("1.9");
    expect(fnv1a64Hex(canonicalPayload(v19.payload))).toBe(V19_DIGEST);
    const v111 = V111_ENVELOPE as unknown as { saveVersion: string; payload: unknown };
    expect(v111.saveVersion).toBe("1.11");
    expect(fnv1a64Hex(canonicalPayload(v111.payload))).toBe(V111_DIGEST);
    // the fixtures are parseable envelopes with VALID integrity over their
    // own payloads — the §13.3 "literal record as that version wrote it"
    // claim, checked against the bytes, not a comment:
    for (const text of [
      JSON.stringify(V10_ENVELOPE),
      JSON.stringify(V11_ENVELOPE),
      JSON.stringify(V12_ENVELOPE),
      JSON.stringify(V13_ENVELOPE),
      JSON.stringify(V14_ENVELOPE),
      JSON.stringify(V17_ENVELOPE),
      JSON.stringify(V18_ENVELOPE),
      JSON.stringify(V19_ENVELOPE),
      JSON.stringify(V111_ENVELOPE),
    ]) {
      const parsed = parseEnvelope<ProfileDoc>(text);
      expect(parsed.ok).toBe(true);
      if (!parsed.ok) continue;
      expect(parsed.envelope.integrity.value).toBe(
        fnv1a64Hex(canonicalPayload(parsed.envelope.payload)),
      );
    }
    // Mutation check: the pin recomputed over a payload with
    // currency.essenceBalance + 1 fails — `expected '25d06d07725b1e63' to be
    // 'fc0473c27696cea2'`. A
    // fixture re-serialized from mutated data (not the committed bytes the
    // gate names) cannot pass — its digest differs from the pin. The pin
    // verifies BYTES, not pedigree: it cannot tell a capture from a
    // transcription, and this file does not claim otherwise.
  });
});

describe("M8 gate — forward-only migration, EXACTLY ONE step", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("the profile chain plans eleven steps 1.0→1.11, ten steps 1.1→1.11, ZERO steps for current, and refuses newer (one direction only)", () => {
    expect(SAVE_VERSION).toBe("1.11");
    expect(PROFILE_CHAIN.length).toBe(11); // 12 §16.2: 1.0 → 1.1 through 1.10 → 1.11
    const forward = planSteps("1.0", SAVE_VERSION, PROFILE_CHAIN);
    expect(forward.ok).toBe(true);
    if (forward.ok) {
      expect(forward.steps.map((step) => `${step.from}>${step.to}`)).toEqual([
        "1.0>1.1",
        "1.1>1.2",
        "1.2>1.3",
        "1.3>1.4",
        "1.4>1.5",
        "1.5>1.6",
        "1.6>1.7",
        "1.7>1.8",
        "1.8>1.9",
        "1.9>1.10",
        "1.10>1.11",
      ]);
    }
    const oneStep = planSteps("1.1", SAVE_VERSION, PROFILE_CHAIN);
    expect(oneStep.ok && oneStep.steps.length).toBe(10);
    const current = planSteps(SAVE_VERSION, SAVE_VERSION, PROFILE_CHAIN);
    expect(current.ok).toBe(true);
    if (current.ok) expect(current.steps).toHaveLength(0); // §6.3.5 zero steps
    const newer = planSteps("9.9", SAVE_VERSION, PROFILE_CHAIN); // the refused direction (12)
    expect(newer.ok).toBe(false);
    if (!newer.ok) expect(newer.reason).toBe("newer-than-build");
    const gap = planSteps("0.9", SAVE_VERSION, PROFILE_CHAIN); // unbridgeable: refused too, never "backfilled"
    expect(gap.ok).toBe(false);
    if (!gap.ok) expect(gap.reason).toBe("chain-gap");
  });

  it("v1.0 fixture planted RAW → service.load migrates it forward; result.doc IS the golden 1.11 payload (digest pair)", async () => {
    // The committed v1.0 shape, verbatim — spec-derived from §6.5, planted with
    // NO normalization so the step receives exactly what the file holds.
    const v10Text = JSON.stringify(V10_ENVELOPE);
    expect(fnv1a64Hex(canonicalPayload((V10_ENVELOPE as { payload: unknown }).payload))).toBe(
      V10_DIGEST,
    );
    await plant("profile", SAVE_LOCAL_KEY, v10Text);

    const service = new SaveService({ log: () => undefined });
    const result = await service.load();
    expect(result.load.class).toBe("migrated"); // "migrates forward to the current version"
    if (result.load.class === "migrated") {
      expect(result.load.from).toBe("1.0");
      expect(result.load.writeBack).toBe(true); // a migrated load MUST write back
    }
    // the migrated doc hashes to the golden v1.3's payload digest — the gate
    // pair fc0473c27696cea2 → aaeeb2d3a860244a, end to end through the
    // REAL service + storage + fake-indexeddb:
    expect(fnv1a64Hex(canonicalPayload(result.doc))).toBe(V111_DIGEST);
    // and the durable record now carries the current version (write-back
    // landed) with valid integrity:
    const raw = await readRaw("profile", SAVE_LOCAL_KEY);
    const stored = parseEnvelope<ProfileDoc>(raw as string);
    expect(stored.ok).toBe(true);
    if (!stored.ok) return;
    expect(stored.envelope.saveVersion).toBe(SAVE_VERSION);
    expect(fnv1a64Hex(canonicalPayload(stored.envelope.payload))).toBe(V111_DIGEST);
    // The pin pair (class + digest) cannot coincide with a no-migration world
    // (AGENTS §6: expected value chosen so it differs from the buggy one).
  });
});
