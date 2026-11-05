/**
 * `tests/save/schema/chain.test.ts` — the §13.2 chain law
 * (`12-save.md:1192`): "A chain test runs the whole CHAIN from the oldest
 * retained version to `SAVE_VERSION` and asserts the result **validates**
 * against the current schema and **equals** a golden current-version
 * document." Plus the `planSteps` boundaries the loader (M8-T4) classifies
 * against (§7.1 step 3, `:827`; F4 newer-refusal is the loader's, §6.4
 * `:658` — this module only exposes the classification), the zero-step rule
 * for current records (§6.3.5 `:647`; §6.8 `:780`), and the fixture
 * self-consistency law (a real record carries its real digest).
 *
 * **Fixture digests are recomputed with the ACTUAL functions** —
 * `canonicalPayload` (RFC 8785 / JCS, ruled 2026-11-04) → `fnv1a64Hex` —
 * exactly the load-side recomputation of §7.1 step 2 (`:826`).
 * `[NEW — coordinator ruling]` the v1_0 digest is verified under the JCS
 * encoding: `canonical.ts` post-dates the hypothetical 1.0-era encoder, and
 * the ruling is that the canonical encoding **is the same scheme in 1.x
 * forever** (a scheme change would be a breaking change to the integrity
 * contract of every stored record, not a silent re-encode), so the v1_0
 * fixture — regenerated, per the ruling, by running the real pipeline —
 * carries a JCS-consistent digest.
 */
import { describe, expect, it } from "vitest";

import { canonicalPayload } from "@/services/save/canonical";
import { parseEnvelope } from "@/services/save/envelope";
import { fnv1a64Hex } from "@/services/save/integrity";
import {
  CHAIN,
  SAVE_VERSION,
  compareSaveVersions,
  planSteps,
  runChain,
} from "@/services/save/migrations";
import type { SaveEnvelope } from "@/services/save/types";
import { validateProfileDoc } from "@/services/save/validate";

import v10 from "@/services/save/__fixtures__/profile_v1_0.json";
import v11 from "@/services/save/__fixtures__/profile_v1_1.json";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

/** The §7.1 step-2 recomputation, using the actual encoding + actual hash. */
function recomputeHex(payload: unknown): string {
  return fnv1a64Hex(canonicalPayload(payload));
}

/** Own-key copy minus the named keys (no destructuring litter). */
function withoutKeys(obj: Record<string, unknown>, ...keys: string[]): Record<string, unknown> {
  return Object.fromEntries(Object.entries(obj).filter(([key]) => !keys.includes(key)));
}

/* ------------------------------------------------------------------ *
 * 1. SAVE_VERSION + chain shape (§6.3, S6.7)                          *
 * ------------------------------------------------------------------ */

describe("the chain itself", () => {
  it('SAVE_VERSION is exactly "1.1" — and D8 did not move it (S6.7 :756)', () => {
    expect(SAVE_VERSION).toBe("1.1");
  });

  it("CHAIN ships exactly one step, listed once, contiguous to SAVE_VERSION (§6.3 :635-638)", () => {
    expect(CHAIN).toHaveLength(1);
    expect(CHAIN[0]!.from).toBe("1.0");
    expect(CHAIN[0]!.to).toBe("1.1");
    expect(CHAIN[0]!.to).toBe(SAVE_VERSION);
    const froms = CHAIN.map((entry) => entry.from);
    expect(new Set(froms).size).toBe(froms.length); // no version listed twice (:634)
  });

  it("every step moves exactly one minor version (S6.3.4 :646)", () => {
    for (const entry of CHAIN) {
      expect(compareSaveVersions(entry.from, entry.to)).toBeLessThan(0);
      const [fromMajor, fromMinor] = entry.from.split(".");
      const [toMajor, toMinor] = entry.to.split(".");
      expect(toMajor).toBe(fromMajor); // same major line for a minor bump
      expect(Number(toMinor)).toBe(Number(fromMinor) + 1);
    }
  });

  it("§6.1 :620 compares NUMERICALLY, not lexicographically (control: 1.10 > 1.9)", () => {
    expect(compareSaveVersions("1.10", "1.9")).toBeGreaterThan(0);
    expect(compareSaveVersions("2.0", "1.9")).toBeGreaterThan(0); // major first
    expect(compareSaveVersions("1.0", "1.10")).toBeLessThan(0);
    expect(compareSaveVersions("1.2", "1.2")).toBe(0);
  });
});

/* ------------------------------------------------------------------ *
 * 2. planSteps boundaries (the loader's classification input)         *
 * ------------------------------------------------------------------ */

describe("planSteps boundaries", () => {
  it("1.0 → 1.1 = exactly one step, in chain order", () => {
    const plan = planSteps("1.0", "1.1");
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.steps).toHaveLength(1);
    expect(plan.steps[0]).toBe(CHAIN[0]); // identity: THE step, not a copy
  });

  it("1.1 → 1.1 = ZERO steps (§6.3.5 :647 — current records run nothing)", () => {
    const plan = planSteps(SAVE_VERSION, SAVE_VERSION);
    expect(plan).toEqual({ ok: true, steps: [] });
  });

  it("1.2 → 1.1 = NO steps + the newer flag for the loader's F4 refusal (§6.4 :658)", () => {
    expect(planSteps("1.2", SAVE_VERSION)).toEqual({
      ok: false,
      reason: "newer-than-build",
      saveVersion: "1.2",
      buildVersion: "1.1",
    });
  });

  it("2.0 → 1.1 = newer (major difference above the build counts, §7.1 :827)", () => {
    const plan = planSteps("2.0", SAVE_VERSION);
    expect(!plan.ok && plan.reason).toBe("newer-than-build");
  });

  it('1.10 → 1.9 = newer NUMERICALLY (the string-compare trap: "1.10" < "1.9" lexicographically)', () => {
    const plan = planSteps("1.10", "1.9");
    expect(!plan.ok && plan.reason).toBe("newer-than-build");
  });

  it("0.9 → 1.1 = chain-gap at 0.9 (no bridge → the loader's F5 material, :657)", () => {
    expect(planSteps("0.9", "1.1")).toEqual({
      ok: false,
      reason: "chain-gap",
      from: "0.9",
      buildVersion: "1.1",
    });
  });

  it("1.0 → 9.9 = chain-gap at 1.1 (the walk stops at the first unbridgeable version, it never overshoots)", () => {
    const plan = planSteps("1.0", "9.9");
    expect(!plan.ok && plan.reason === "chain-gap" && plan.from === "1.1").toBe(true);
  });

  it("a malformed saveVersion is an invalid-version guard (envelope parse already F2'd it, :826)", () => {
    expect(planSteps("v1", "1.1")).toEqual({ ok: false, reason: "invalid-version", value: "v1" });
  });
});

/* ------------------------------------------------------------------ *
 * 3. The chain test (§13.2 :1192) — the write-back simulation         *
 * ------------------------------------------------------------------ */

describe("chain: v1_0 fixture → v1_1 golden (§13.2 :1192)", () => {
  /** The pipeline this task owns, end to end, §7.1 steps 2–6 minus the F-class
   * outcomes (the loader adds the failure routing; the happy path is ours):
   * parse → plan → run → validate/repair. Returns everything the assertions
   * below need, including the payload the write-back would persist. */
  function pipeline() {
    const parsed = parseEnvelope<unknown>(clone(v10));
    if (!parsed.ok) throw new Error(`fixture must parse: ${JSON.stringify(parsed.failures)}`);
    const historical = parsed.envelope as unknown as SaveEnvelope<unknown>;
    const plan = planSteps(historical.saveVersion, SAVE_VERSION);
    const run = runChain(historical, plan);
    if (!run.ok) throw new Error(`plan must be executable: ${JSON.stringify(run)}`);
    const validation = validateProfileDoc(run.envelope.payload);
    if (validation.status === "reject")
      throw new Error(`chain output must validate, got reject: ${validation.reason}`);
    return { run, validation };
  }

  it("runs EXACTLY ONE step and lands on saveVersion 1.1 (15 §5 gate: 'a v1 fixture migrates forward')", () => {
    const { run } = pipeline();
    expect(run.stepsRun).toBe(1);
    expect(run.envelope.saveVersion).toBe(SAVE_VERSION);
  });

  it("the result validates against the current schema (status ok|repaired, never reject)", () => {
    const { validation } = pipeline();
    expect(["ok", "repaired"]).toContain(validation.status);
  });

  it("validation of the step output repairs EXACTLY the one §5.4 cross-domain repair — no more, no less", () => {
    // Discriminating both directions (AGENTS §6): if the step dropped the
    // verbatim statistics carriage (stagesCompleted 1) this repair would be
    // absent; if the step (illegitimately) repaired, this repair would be
    // absent; if the validator over-repaired, the count would grow.
    const { validation } = pipeline();
    if (validation.status !== "repaired")
      throw new Error(`expected repaired, got ${validation.status}`);
    expect(validation.repairs).toEqual([
      {
        path: "statistics.stagesCompleted",
        action: "derived-recomputed",
        rule: "12-save.md:550; 12-save.md:125",
        from: 1,
        to: 0,
      },
    ]);
  });

  it("equals the golden v1_1 document: envelope-minus-integrity deep-equal, payload deep-equal (§13.2 'equals a golden current-version document')", () => {
    const { run, validation } = pipeline();
    const golden = clone(v11) as unknown as SaveEnvelope<unknown>;
    expect(
      withoutKeys(run.envelope as unknown as Record<string, unknown>, "integrity", "payload"),
    ).toEqual(withoutKeys(golden as unknown as Record<string, unknown>, "integrity", "payload")); // envelope, integrity and payload aside
    expect(validation.value).toEqual(golden.payload); // the repaired payload IS the golden payload
  });

  it("integrity RECOMPUTES to the golden's value — the write-back simulation (§8.3 :944 over exactly the payload that would be written)", () => {
    // The write-back (§7.1 step 7, earned because a migration ran) persists
    // the repaired payload; the four-step transaction recomputes integrity
    // over THOSE bytes. `profile_v1_1.json` is that record: write-back-current,
    // FRESH digest — so recomputing over the pipeline output must equal the
    // fixture's literal hex.
    const { validation } = pipeline();
    const golden = clone(v11) as unknown as SaveEnvelope<unknown>;
    expect(recomputeHex(validation.value)).toBe(golden.integrity.value);
    // And the step's own stale integrity is NOT the golden's — the write-back
    // genuinely recomputes (control against the fixture carrying the stale hex).
    const { run } = pipeline();
    expect(run.envelope.integrity.value).not.toBe(golden.integrity.value);
  });
});

/* ------------------------------------------------------------------ *
 * 4. A current (1.1) record runs ZERO steps and needs no write-back   *
 * ------------------------------------------------------------------ */

describe("current-version records (§6.3.5 :647; §6.8)", () => {
  it("planSteps(1.1, SAVE_VERSION) = zero steps; runChain is the identity; validate = ok ⇒ §7.1 step 7 earns NO write", () => {
    const parsed = parseEnvelope<unknown>(clone(v11));
    if (!parsed.ok) throw new Error("the golden must parse");
    const envelope = parsed.envelope as unknown as SaveEnvelope<unknown>;
    const run = runChain(envelope, planSteps(envelope.saveVersion, SAVE_VERSION));
    if (!run.ok) throw new Error("current records plan zero steps");
    expect(run.stepsRun).toBe(0);
    expect(run.envelope).toEqual(envelope); // nothing ran ⇒ nothing changed
    const validation = validateProfileDoc(run.envelope.payload);
    expect(validation.status).toBe("ok"); // repairs === none ⇒ no write-back earned
  });

  it("the golden v1_1 validates CLEAN — write-back-current is a repair fixed point", () => {
    // If the golden still needed repair, it would not be "the write-back
    // record": persisting a doc that validates-clean is what stops the load-
    // repair-write loop from firing on every boot (§6.8 'merely launching
    // … does not rewrite a player's profile').
    expect(validateProfileDoc(clone(v11).payload).status).toBe("ok");
  });
});

/* ------------------------------------------------------------------ *
 * 5. Fixture self-consistency — a real record carries its real digest *
 * ------------------------------------------------------------------ */

describe("fixture self-consistency (recomputed digest == literal hex)", () => {
  it("profile_v1_0.json: fnv1a64Hex(canonicalPayload(payload)) equals its stored value", () => {
    // [NEW — coordinator ruling] checked under the JCS encoding (canonical.ts,
    // RFC 8785, ruled 2026-11-04), which is THE scheme in 1.x forever — the
    // canonical encoding is not re-decided per minor version; see the file
    // header for why the v1_0 fixture is generated with the current pipeline.
    const fixture = clone(v10);
    expect(recomputeHex(fixture.payload)).toBe(fixture.integrity.value);
    // Discrimination control (AGENTS §6): a mutated payload must NOT hit the
    // same hex — otherwise the equality above could hold for a constant.
    const mutated = clone(v10);
    mutated.payload.currency.essenceBalance = 743;
    expect(recomputeHex(mutated.payload)).not.toBe(fixture.integrity.value);
  });

  it("profile_v1_1.json: fnv1a64Hex(canonicalPayload(payload)) equals its stored value", () => {
    const fixture = clone(v11);
    expect(recomputeHex(fixture.payload)).toBe(fixture.integrity.value);
    const mutated = clone(v11);
    (mutated.payload as unknown as Record<string, Record<string, unknown>>)["statistics"]![
      "stagesCompleted"
    ] = 1; // the pre-repair value must NOT hash to the golden hex
    expect(recomputeHex(mutated.payload)).not.toBe(fixture.integrity.value);
  });

  it("profile_v1_0.json is a LITERAL 1.0 record, not a modernized one (§13.3 :1198)", () => {
    const fixture = clone(v10) as unknown as Record<string, unknown>;
    expect(fixture["saveVersion"]).toBe("1.0");
    expect(fixture["domainSchemas"]).toBeUndefined(); // added by the step, not present in 1.0 (§6.5)
    expect(fixture["createdAt"]).toBeUndefined(); // back-filled by the step (:715)
    const payload = fixture["payload"] as Record<string, unknown>;
    expect(payload["unlocks"]).toEqual({
      emberlingUnlocked: true,
      aquafinUnlocked: true,
      thornbackUnlocked: false,
    }); // the emberlingUnlocked-style booleans (:1198) — not the 1.1 set
    expect(payload["progress"]).toBeUndefined(); // D5 absent in 1.0 (:715)
    expect(payload["achievements"]).toBeUndefined(); // D7 absent in 1.0 (:715)
    expect(Object.keys(payload).sort()).toEqual([
      "currency",
      "lastSettledRunId",
      "metaUpgrades",
      "statistics",
      "unlocks",
    ]);
  });

  it("profile_v1_1.json is the CURRENT-shape write-back record: unlocks as the sorted id set, domains mapped", () => {
    const fixture = clone(v11);
    expect(fixture.saveVersion).toBe("1.1");
    const payload = fixture.payload as unknown as Record<string, unknown>;
    expect(payload["unlocks"]).toEqual({ ownedCreatureIds: ["aquafin", "emberling"] });
    expect(fixture.domainSchemas).toEqual({
      currency: "1.0",
      metaUpgrades: "1.0",
      unlocks: "1.1",
      statistics: "1.0",
      progress: "1.0",
      achievements: "1.0",
    });
    expect(fixture.createdAt).toBe(fixture.updatedAt); // the :715 back-fill, frozen
  });
});
