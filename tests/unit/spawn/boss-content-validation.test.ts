/**
 * `R-12.6` / `06` §10.4 (BINDING) — content validation rejects a `heavy` move
 * with `requiresTelegraph: false`, and accepts a legal heavy move
 * (`15` §5 M4's).
 *
 * **Both directions are asserted**, because a one-directional test cannot find a
 * validator that rejects legal content: the negative case proves an illegal heavy
 * move fails, and the positive case proves the shipped catalogue — which contains
 * heavy moves — passes. `AGENTS.md` §6's M0 lesson is exactly this: *"illegal
 * input must fail **and** sanctioned input must pass."*
 *
 * The validator is also asserted to name the **file, field and rule ID**, because
 * `AGENTS.md` §4 makes the diagnostic part of the rule: *"A validation failure
 * names the content file, the field, and the rule ID it violates — a crash
 * without that is a diagnostics defect."*
 */

import { describe, expect, it } from "vitest";
import {
  BOSS_DEFS,
  BOSS_SOURCES,
  assertValidBossCatalog,
  guardianRootbeast,
  validateBoss,
  validateBossCatalog,
  type BossDef,
  type BossMoveDef,
} from "@/content/bosses";

/** A minimal legal boss record, used as the base for deliberate breakage. */
function legalBoss(): BossDef {
  const heavy: BossMoveDef = {
    id: "mv_heavy",
    abilityRef: "rootbeast_slam" as BossMoveDef["abilityRef"],
    selectionWeight: 10,
    minRangeM: 0,
    maxRangeM: 5,
    windupS: 1.4,
    activeS: 0.3,
    recoveryS: 0.7,
    heavy: true,
    requiresTelegraph: true,
    cooldownS: 4,
  };
  return {
    id: "guardian_rootbeast" as BossDef["id"],
    displayName: "Test Beast",
    arenaId: "arena_test",
    baseMaxHealth: 100,
    baseDamage: 5,
    moveSpeedMps: 3,
    addsEnemyDefId: "basic_crawler",
    capsule: { radius: 1, height: 2 },
    element: "Earth",
    cc: "boss",
    damageCapPerHit: 0,
    phases: [
      {
        index: 1,
        enterAtHpFrac: 1.0,
        attackSpeedMult: 1.0,
        recoveryMult: 1.0,
        slowImmune: true,
        moves: [heavy],
      },
    ],
    arenaMechanics: [],
    summonBudgetPerPhase: [0],
    rewards: { essencePerTier: true },
    isFinal: false,
    tier: "guardian",
    telegraphStyle: "ground_ring" as BossDef["telegraphStyle"],
  };
}

describe("06 §10.4 (BINDING) — a heavy move must telegraph", () => {
  it("NEGATIVE: rejects a heavy move with requiresTelegraph: false", () => {
    const def = legalBoss();
    const broken = {
      ...def.phases[0]!.moves[0]!,
      heavy: true,
      requiresTelegraph: false,
    };
    const bad: BossDef = {
      ...def,
      phases: [{ ...def.phases[0]!, moves: [broken] }],
    };

    const issues = validateBoss("content/bosses/__bad__.ts", bad);
    expect(issues.length).toBeGreaterThan(0);

    const telegraph = issues.find((i) => i.field.endsWith("requiresTelegraph"));
    expect(telegraph, "the failure must name the offending field").toBeDefined();
    expect(telegraph!.ruleId).toBe("R-12.6");
    expect(telegraph!.file).toBe("content/bosses/__bad__.ts");
    // The diagnostic must name the move, so a reader need not diff the file.
    expect(telegraph!.message).toContain("mv_heavy");
  });

  it("POSITIVE: accepts the same move with requiresTelegraph: true", () => {
    const issues = validateBoss("content/bosses/__ok__.ts", legalBoss());
    expect(issues).toEqual([]);
  });

  it("POSITIVE: a non-heavy move needs no telegraph", () => {
    const def = legalBoss();
    const light = { ...def.phases[0]!.moves[0]!, heavy: false, requiresTelegraph: false };
    const ok: BossDef = { ...def, phases: [{ ...def.phases[0]!, moves: [light] }] };
    expect(validateBoss("x.ts", ok)).toEqual([]);
  });
});

describe("the shipped catalogue passes its own validator", () => {
  it("every authored boss record validates clean", () => {
    // The positive direction against real content: if a heavy shipped move lost
    // its telegraph flag, this fails.
    expect(validateBossCatalog(BOSS_SOURCES)).toEqual([]);
  });

  it("assertValidBossCatalog does not throw for the shipped catalogue", () => {
    expect(() => assertValidBossCatalog(BOSS_SOURCES)).not.toThrow();
  });

  it("every recorded heavy move carries requiresTelegraph: true", () => {
    // A direct census, independent of the validator: the property `06` §10.4
    // requires, asserted over the data rather than over the checker.
    let heavySeen = 0;
    for (const def of BOSS_DEFS) {
      for (const phase of def.phases) {
        for (const move of phase.moves) {
          if (move.heavy) {
            heavySeen += 1;
            expect(move.requiresTelegraph, `${def.id}/${move.id} is heavy`).toBe(true);
            // A heavy move also uses the longer heavy wind-up (R-12.6).
            expect(move.windupS).toBeGreaterThanOrEqual(1.4);
          }
        }
      }
    }
    // The census is non-vacuous only if heavy moves actually exist.
    expect(heavySeen).toBeGreaterThan(0);
  });

  it("every move's range bracket is coherent and every weight is positive", () => {
    for (const def of BOSS_DEFS) {
      for (const phase of def.phases) {
        for (const move of phase.moves) {
          expect(move.maxRangeM, `${move.id} bracket`).toBeGreaterThanOrEqual(move.minRangeM);
          expect(move.selectionWeight, `${move.id} weight`).toBeGreaterThan(0);
        }
      }
    }
  });

  it("the catalogue's ids are unique", () => {
    const ids = BOSS_DEFS.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("R-12.3 / R-12.12 — the validator's other checks fire", () => {
  it("rejects a phase whose enterAtHpFrac is not R-12.3's threshold", () => {
    const def = legalBoss();
    const bad: BossDef = {
      ...def,
      phases: [{ ...def.phases[0]!, index: 1, enterAtHpFrac: 0.5 }],
    };
    const issues = validateBoss("x.ts", bad);
    expect(issues.some((i) => i.ruleId === "R-12.3")).toBe(true);
  });

  it("rejects a per-phase summon budget above BOSS_SUMMON_CAP", () => {
    const def = legalBoss();
    const bad: BossDef = { ...def, summonBudgetPerPhase: [99] };
    const issues = validateBoss("x.ts", bad);
    expect(issues.some((i) => i.ruleId === "R-12.12")).toBe(true);
  });

  it("rejects a summon burst above its own phase budget", () => {
    const def = legalBoss();
    const bad: BossDef = {
      ...def,
      summonBudgetPerPhase: [2],
      phases: [{ ...def.phases[0]!, summonBurstOnEnter: 5 }],
    };
    const issues = validateBoss("x.ts", bad);
    expect(issues.some((i) => i.ruleId === "R-12.12")).toBe(true);
  });

  it("rejects a budget array shorter than the phase list", () => {
    const def = legalBoss();
    const bad: BossDef = { ...def, summonBudgetPerPhase: [] };
    const issues = validateBoss("x.ts", bad);
    expect(issues.some((i) => i.field === "summonBudgetPerPhase")).toBe(true);
  });

  it("rejects a non-boss CC profile on a boss record (R-12.10)", () => {
    const def = legalBoss();
    const bad: BossDef = { ...def, cc: "elite" };
    const issues = validateBoss("x.ts", bad);
    expect(issues.some((i) => i.ruleId === "R-12.10")).toBe(true);
  });

  it("rejects a wind-up below BOSS_MIN_WINDUP_S (R-12.7)", () => {
    const def = legalBoss();
    const slow = { ...def.phases[0]!.moves[0]!, windupS: 0.1 };
    const bad: BossDef = { ...def, phases: [{ ...def.phases[0]!, moves: [slow] }] };
    const issues = validateBoss("x.ts", bad);
    expect(issues.some((i) => i.ruleId === "R-12.7")).toBe(true);
  });

  it("rejects an empty phase script", () => {
    const def = legalBoss();
    const bad: BossDef = { ...def, phases: [{ ...def.phases[0]!, moves: [] }] };
    const issues = validateBoss("x.ts", bad);
    expect(issues.some((i) => i.field.endsWith(".moves"))).toBe(true);
  });

  it("reports ALL issues at once rather than throwing on the first", () => {
    const def = legalBoss();
    const bad: BossDef = {
      ...def,
      cc: "elite",
      summonBudgetPerPhase: [99],
      phases: [{ ...def.phases[0]!, enterAtHpFrac: 0.5 }],
    };
    const issues = validateBoss("x.ts", bad);
    // Three independent problems ⇒ three issues, so one load reports everything.
    expect(issues.length).toBeGreaterThanOrEqual(3);
  });

  it("assertValidBossCatalog throws a diagnostic naming file, field and rule", () => {
    const def = legalBoss();
    const bad: BossDef = { ...def, cc: "none" };
    expect(() =>
      assertValidBossCatalog([{ file: "content/bosses/bad.ts", def: bad }]),
    ).toThrowError(/content\/bosses\/bad\.ts/);
    expect(() =>
      assertValidBossCatalog([{ file: "content/bosses/bad.ts", def: bad }]),
    ).toThrowError(/R-12\.10/);
  });
});

describe("R-12.1 — the shipped records carry the rulebook's own flags", () => {
  it("Rootbeast is the guardian, phase 1 matches 06 §10.5's worked example shape", () => {
    const phase1 = guardianRootbeast.phases[0]!;
    expect(guardianRootbeast.tier).toBe("guardian");
    expect(phase1.index).toBe(1);
    expect(phase1.enterAtHpFrac).toBe(1.0);
    // 06 §10.5's worked example: rb_swipe / rb_slam / rb_seedpack, then D-685's Bull Rush.
    expect(phase1.moves.map((m) => m.id)).toEqual([
      "rb_swipe",
      "rb_slam",
      "rb_seedpack",
      "rb_charge",
    ]);
    // rb_slam is the heavy AoE with the slamZone hook.
    const slam = phase1.moves.find((m) => m.id === "rb_slam")!;
    expect(slam.heavy).toBe(true);
    expect(slam.spawnsHazard?.kind).toBe("slamZone");
    expect(phase1.summonBurstOnEnter).toBe(3);
  });
});
