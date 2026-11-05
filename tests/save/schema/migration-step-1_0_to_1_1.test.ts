/**
 * `tests/save/schema/migration-step-1_0_to_1_1.test.ts` — the §6.5 worked
 * example tested in isolation (§13.2, `12-save.md:1190`: "Each step is tested
 * in isolation … `expect(migrate_1_0_to_1_1(fixture_1_0)).toEqual(expected_1_1)`"),
 * with purity asserted operationally (§13.2, `:1193`) and the doc's own
 * per-line checklist (`12-save.md:712-717`) each independently asserted.
 *
 * **The expected value is the STEP output, not the write-back golden.** The
 * step output differs from `profile_v1_1.json` in exactly two documented
 * ways, and this file pins both:
 *  1. `integrity` — "the step's output envelope carries a stale value that is
 *     never used to write" (`12-save.md:717`); here that is the v1_0 fixture's
 *     digest, byte-identical to its input (§6.5's "…").
 *  2. `statistics.stagesCompleted` — carried **verbatim** as `1` ("Everything
 *     else (`currency`, `metaUpgrades`, `statistics`, …) is carried through
 *     verbatim", `:716`); the §5.4:550 invariant recomputes it to `0` during
 *     **validation**, which is why the write-back golden carries `0`
 *     (`chain.test.ts` lands there). The step transforms shapes; it repairs
 *     nothing.
 */
import { describe, expect, it, vi } from "vitest";

import { migrate_1_0_to_1_1 } from "@/services/save/migrations/step-1_0_to_1_1";
import type { SaveEnvelope } from "@/services/save/types";

import v10 from "@/services/save/__fixtures__/profile_v1_0.json";
import v11 from "@/services/save/__fixtures__/profile_v1_1.json";

/** Wire-shaped mutable clone (a stored record arrives over structured clone). */
function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function step(record: unknown): SaveEnvelope<unknown> {
  return migrate_1_0_to_1_1(record as unknown as SaveEnvelope<unknown>);
}

/**
 * `expected_1_1` — a literal transcription of the §6.5 after-block
 * (`12-save.md:687-708`), with the two real-world spellings: `contentVersion`
 * without the doc's illustrative ellipsis ("c7a1f0e2", as in the fixtures and
 * `tests/save/format/envelope.test.ts`), and `createdAt` per the §6.5 PROSE
 * back-fill (`:715` "back-filled from `updatedAt`", i.e. 1793040000000 — NOT
 * the after-block's 1793000000000, which contradicts its own prose; finding
 * recorded in the step file header and escalated).
 */
function expected_1_1(): SaveEnvelope<unknown> {
  return {
    saveVersion: "1.1", // :714
    domainSchemas: {
      // :690-691 — unlocks moved to "1.1", all other domains stay "1.0" (:713).
      currency: "1.0",
      metaUpgrades: "1.0",
      unlocks: "1.1",
      statistics: "1.0",
      progress: "1.0",
      achievements: "1.0",
    },
    contentVersion: "c7a1f0e2", // carried verbatim (:716)
    createdAt: 1793040000000, // back-filled from the INPUT envelope's updatedAt (:715; ruling)
    updatedAt: 1793040000000, // verbatim
    integrity: { algo: "fnv1a64", value: clone(v10.integrity).value }, // STALE — the input's value, untouched (:717)
    payload: {
      currency: { essenceBalance: 742 }, // verbatim (:716)
      metaUpgrades: {
        levels: { vitality: 3, power: 2, agility: 1, precision: 0, recovery: 0 },
      }, // verbatim (:716)
      unlocks: { ownedCreatureIds: ["aquafin", "emberling"] }, // :712
      statistics: {
        // verbatim (:716) — stagesCompleted stays 1; the §5.4:550 recompute is
        // validation's, not the step's.
        totalRuns: 14,
        totalKills: 4210,
        bossesDefeated: 3,
        stagesCompleted: 1,
        creaturesUnlocked: 2,
        totalPlaytimeS: 5210.4,
        bestSurvivalTimeS: 612,
        bestRunScore: 9800,
        totalEssenceEarned: 3140,
      },
      progress: { stages: {} }, // added with its §5.3 default (:715, :529)
      achievements: {}, // added with its §5.3 default (:715, :530)
      lastSettledRunId: 2884109021, // verbatim (:716)
    },
  };
}

/* ------------------------------------------------------------------ *
 * 1. §13.3 verbatim isolation: fixture_1_0 → expected_1_1             *
 * ------------------------------------------------------------------ */

describe("migrate_1_0_to_1_1 — §6.5/§13.2 golden pair", () => {
  it("expect(migrate_1_0_to_1_1(fixture_1_0)).toEqual(expected_1_1) — the §13.3 verbatim law", () => {
    expect(step(clone(v10))).toEqual(expected_1_1());
  });

  it("step output differs from the write-back golden only in the two documented ways", () => {
    // Control pair (AGENTS §6, both directions): (a) integrity is STALE here,
    // fresh in the golden; (b) stagesCompleted is 1 here (verbatim), 0 there
    // (§5.4:550 recompute during validation). If either silently collapses,
    // one of these two expectations flips — so the fixtures cannot drift into
    // each other unnoticed.
    const output = step(clone(v10));
    const golden = clone(v11) as unknown as SaveEnvelope<unknown>;
    expect(output.integrity).toEqual(clone(v10.integrity));
    expect(output.integrity).not.toEqual(golden.integrity);
    const outPayload = output.payload as Record<string, Record<string, unknown>>;
    const goldPayload = golden.payload as Record<string, Record<string, unknown>>;
    expect(outPayload["statistics"]?.["stagesCompleted"]).toBe(1);
    expect(goldPayload["statistics"]?.["stagesCompleted"]).toBe(0);
  });
});

/* ------------------------------------------------------------------ *
 * 2. The doc's own checklist, one assertion per line (:712-717)       *
 * ------------------------------------------------------------------ */

describe("migrate_1_0_to_1_1 — the §6.5 checklist line by line", () => {
  const out = step(clone(v10));
  const payload = out.payload as Record<string, Record<string, unknown>>;

  it(":712 — booleans became the ids whose boolean was true, then sorted; false contributes nothing", () => {
    expect(payload["unlocks"]?.["ownedCreatureIds"]).toEqual(["aquafin", "emberling"]);
  });

  it(":713 — domainSchemas.unlocks moved 1.0 → 1.1; every other domain stays 1.0", () => {
    expect(out.domainSchemas).toEqual({
      currency: "1.0",
      metaUpgrades: "1.0",
      unlocks: "1.1",
      statistics: "1.0",
      progress: "1.0",
      achievements: "1.0",
    });
  });

  it(":714 — saveVersion moved 1.0 → 1.1", () => {
    expect(out.saveVersion).toBe("1.1");
  });

  it(":715 — progress/achievements added with their defaults; createdAt back-filled from the input's own updatedAt; no clock read", () => {
    expect(payload["progress"]).toEqual({ stages: {} });
    expect(payload["achievements"]).toEqual({});
    expect(out.createdAt).toBe(1793040000000); // === the INPUT envelope's updatedAt
    expect(out.createdAt).toBe(clone(v10).updatedAt);
    expect(out.createdAt).not.toBe(1793000000000); // NOT §4.3's unrelated example stamp
  });

  it(":716 — currency, metaUpgrades, statistics, lastSettledRunId, contentVersion carried verbatim", () => {
    const input = clone(v10);
    expect(payload["currency"]).toEqual(input.payload.currency);
    expect(payload["metaUpgrades"]).toEqual(input.payload.metaUpgrades);
    expect(payload["statistics"]).toEqual(input.payload.statistics);
    expect(payload["lastSettledRunId"]).toBe(input.payload.lastSettledRunId);
    expect(out.contentVersion).toBe(input.contentVersion);
    expect(out.updatedAt).toBe(input.updatedAt);
  });

  it(":717 — integrity untouched by the step: the output carries the input's exact value", () => {
    expect(out.integrity).toEqual(clone(v10.integrity));
  });
});

/* ------------------------------------------------------------------ *
 * 3. Purity, asserted operationally (§13.2 :1193)                     *
 * ------------------------------------------------------------------ */

describe("migrate_1_0_to_1_1 — purity operational assertions (§13.2 :1193)", () => {
  /** A store/clock that throws on ANY touch — "a step that reads a clock or
   * the store fails the test" (:1193). */
  function hostile(): never {
    throw new Error("purity violation: the step touched an injected store or clock");
  }
  const hostileAdapter = new Proxy(
    {},
    {
      get: hostile,
      set: hostile,
      has: hostile,
      apply: hostile,
      construct: hostile,
      ownKeys: hostile,
    },
  );

  it("same input twice → deep-equal outputs (idempotent-by-construction determinism, §6.3.1 :643)", () => {
    const first = step(clone(v10));
    const second = step(clone(v10));
    expect(second).toEqual(first);
    // …and under the hostile globals, same answer — the stub is not theater:
    let stubbed: SaveEnvelope<unknown> | undefined;
    vi.stubGlobal("Date", hostileAdapter);
    vi.stubGlobal("performance", hostileAdapter);
    vi.stubGlobal("indexedDB", hostileAdapter);
    vi.stubGlobal("localStorage", hostileAdapter);
    try {
      stubbed = step(clone(v10)); // throws out of this test if the step touches any of them
    } finally {
      vi.unstubAllGlobals();
    }
    expect(stubbed).toEqual(first);
  });

  it("does not mutate the input (deep-frozen; strict-mode writes would throw)", () => {
    const frozen = clone(v10);
    deepFreeze(frozen);
    expect(() => step(frozen)).not.toThrow();
    expect(frozen).toEqual(clone(v10)); // byte-for-byte the untouched original record
    expect(step(frozen)).toEqual(expected_1_1());
  });

  it("returns NEW top-level containers (§6.3.1 'returns a new one'); untouched nested domains are carried verbatim by reference, which the no-mutation discipline above keeps honest", () => {
    const input = clone(v10);
    const output = step(input);
    expect(output).not.toBe(input);
    expect(output.payload).not.toBe(input.payload as unknown);
    // The transformed domain is freshly built — mutating it cannot reach the
    // stored record:
    const outPayload = output.payload as Record<string, Record<string, unknown>>;
    expect(outPayload["unlocks"]).not.toBe(input.payload.unlocks as unknown);
    outPayload["unlocks"]!["ownedCreatureIds"] = ["tampered"];
    expect(
      (input.payload.unlocks as unknown as Record<string, unknown>)["ownedCreatureIds"],
    ).toBeUndefined(); // the 1.0 record still spells them as booleans
  });
});

function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null) {
    for (const inner of Object.values(value as Record<string, unknown>)) deepFreeze(inner);
    Object.freeze(value);
  }
  return value;
}

/* ------------------------------------------------------------------ *
 * 4. Totality over every 1.0 record the loader can hand it (§6.3.3)   *
 * ------------------------------------------------------------------ */

describe("migrate_1_0_to_1_1 — total over partial/legacy 1.0 records (§6.3.3 :645)", () => {
  it("payload with no unlocks at all → ownedCreatureIds [] (the §5.4 starter invariant restores emberling at validation)", () => {
    const record = clone(v10);
    delete (record.payload as Record<string, unknown>)["unlocks"];
    const payload = step(record).payload as Record<string, Record<string, unknown>>;
    expect(payload["unlocks"]?.["ownedCreatureIds"]).toEqual([]);
  });

  it("empty payload {} migrates (a 1.0 record missing every optional-era field)", () => {
    const record = clone(v10);
    record.payload = {} as unknown as typeof record.payload;
    expect(() => step(record)).not.toThrow();
  });

  it("one boolean missing entirely contributes nothing; only trues become ids", () => {
    const record = clone(v10);
    record.payload.unlocks = {
      emberlingUnlocked: true,
      thornbackUnlocked: false,
    } as unknown as typeof record.payload.unlocks;
    const payload = step(record).payload as Record<string, Record<string, unknown>>;
    expect(payload["unlocks"]?.["ownedCreatureIds"]).toEqual(["emberling"]);
  });

  it("an existing createdAt is CARRIED, never back-filled over (:716 verbatim + :715 covers the absent case only)", () => {
    const record = clone(v10);
    (record as unknown as Record<string, unknown>)["createdAt"] = 1700000000000;
    expect(step(record).createdAt).toBe(1700000000000);
  });

  it("an existing progress/achievements is preserved verbatim, not overwritten with the default (:659)", () => {
    const record = clone(v10);
    (record.payload as Record<string, unknown>)["progress"] = {
      stages: { classic_verdant_wilds: { completed: true, firstCompletedAt: 1 } },
    };
    const payload = step(record).payload as Record<string, unknown>;
    expect(payload["progress"]).toEqual({
      stages: { classic_verdant_wilds: { completed: true, firstCompletedAt: 1 } },
    });
  });
});

/* ------------------------------------------------------------------ *
 * 5. Explicit rejection branches (§6.3.3 "…or explicitly reject")     *
 * ------------------------------------------------------------------ */

describe("migrate_1_0_to_1_1 — the documented reject (throw → F5) branches (§6.4 :657)", () => {
  it("payload of the wrong top-level type → throws (the loader routes the throw to F5 quarantine)", () => {
    const record = clone(v10);
    record.payload = "a string where an object is required" as unknown as typeof record.payload;
    expect(() => step(record)).toThrow(/12-save\.md/);
  });

  it("no createdAt AND no updatedAt → throws rather than reading a clock (:715; R-16.3)", () => {
    const record = clone(v10) as unknown as Record<string, unknown>;
    delete record["updatedAt"];
    expect(() => step(record)).toThrow(/clock/);
  });

  it('a 1.0 unlocks already carrying "ownedCreatureIds" → refuses rather than overwriting it (:659)', () => {
    const record = clone(v10);
    (record.payload.unlocks as unknown as Record<string, unknown>)["ownedCreatureIds"] = ["x"];
    expect(() => step(record)).toThrow(/ownedCreatureIds/);
  });

  it("domainSchemas present but not an object → refuses rather than discarding it (:659)", () => {
    const record = clone(v10) as unknown as Record<string, unknown>;
    record["domainSchemas"] = "currency:1.0";
    expect(() => step(record)).toThrow(/domainSchemas/);
  });
});

/* ------------------------------------------------------------------ *
 * 6. Unknown fields survive the step VERBATIM (§6.4 :659, §7.4 :868)  *
 * ------------------------------------------------------------------ */

describe("migrate_1_0_to_1_1 — dangerous-and-silent is forbidden", () => {
  it("unknown keys survive at envelope level, payload level, and INSIDE the transformed unlocks", () => {
    const record = clone(v10) as unknown as Record<string, unknown>;
    const rec = record as unknown as {
      payload: Record<string, unknown>;
    };
    record["futureEnvelopeField"] = { hi: true };
    rec.payload["futureDomain"] = { some: "shape" };
    (rec.payload["unlocks"] as Record<string, unknown>)["dracoClaim"] = true; // not …Unlocked → uninterpreted, verbatim
    (rec.payload["unlocks"] as Record<string, unknown>)["aquafinUnlocked"] = "yes"; // legacy key, non-boolean → uninterpretable, verbatim
    (rec.payload["currency"] as Record<string, unknown>)["futureCoinField"] = 7;

    const out = step(record);
    expect(out["futureEnvelopeField" as keyof typeof out]).toEqual({ hi: true });
    const payload = out.payload as Record<string, unknown>;
    expect(payload["futureDomain"]).toEqual({ some: "shape" });
    const unlocks = payload["unlocks"] as Record<string, unknown>;
    expect(unlocks["dracoClaim"]).toBe(true);
    expect(unlocks["aquafinUnlocked"]).toBe("yes");
    expect((payload["currency"] as Record<string, unknown>)["futureCoinField"]).toBe(7);
    // …and the interpreted keys still did their job alongside them:
    expect(unlocks["ownedCreatureIds"]).toEqual(["emberling"]); // "yes" ≠ true → no aquafin id
  });

  it("a legacy boolean for an id this build may not know still converts (the encoding is generic, §6.5 :712; content-id resolution is the loader's §6.6 pass, never a step-side drop)", () => {
    const record = clone(v10);
    (record.payload.unlocks as unknown as Record<string, unknown>)["dracoUnlocked"] = true;
    const payload = step(record).payload as Record<string, Record<string, unknown>>;
    expect(payload["unlocks"]?.["ownedCreatureIds"]).toEqual(["aquafin", "draco", "emberling"]);
  });

  it("an existing domainSchemas map keeps its entries — including unknown future domains (:690-691, §6.7.5)", () => {
    const record = clone(v10) as unknown as Record<string, unknown>;
    record["domainSchemas"] = { unlocks: "1.0", futureDomain: "2.3", statistics: "1.0" };
    const out = step(record);
    expect(out.domainSchemas).toEqual({
      futureDomain: "2.3", // survives verbatim
      unlocks: "1.1", // moved (:713)
      statistics: "1.0", // stays (:713)
      currency: "1.0", // stated (:690-691)
      metaUpgrades: "1.0",
      progress: "1.0",
      achievements: "1.0",
    });
  });

  it("sort order is insertion-order-independent (the §6.5 :712 sorted-set, not an accidental key order)", () => {
    const shuffled = clone(v10);
    shuffled.payload.unlocks = {
      thornbackUnlocked: true,
      emberlingUnlocked: true,
      aquafinUnlocked: true,
    } as unknown as typeof shuffled.payload.unlocks;
    const payload = step(shuffled).payload as Record<string, Record<string, unknown>>;
    expect(payload["unlocks"]?.["ownedCreatureIds"]).toEqual(["aquafin", "emberling", "thornback"]);
  });
});
