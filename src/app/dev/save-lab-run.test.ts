/**
 * Headless tests for the M8.1 save lab's non-DOM halves: the run driver
 * (`./save-lab-run`) and the lab's pure functions (`./save-lab.ts`'s D8 fold,
 * profile diff and gate predicates). `pnpm exec vitest run tests/browser` covers
 * the browser half (`tests/browser/m8-save-reload.spec.ts`, `@M8`); this file is
 * the half that proves the payload the browser settles is a real, deterministic,
 * rulebook-shaped `RunResult` before any IndexedDB byte is written.
 *
 * Both directions are asserted where a one-directional check would be the
 * `AGENTS.md` §6 defect: the driver is tested against a run that is **not**
 * ended (a payload appearing there would mean the test's own expectation was
 * the default, not the sim), the fold is tested against a **lower** score (a
 * best that only ever overwrites would pass a one-directional max test), and the
 * two drive keys are asserted to differ (the dedupe control's other arm).
 */

import { describe, expect, it } from "vitest";
import { stepSimulation, type RunResult } from "@/sim";
import type { CharacterDoc, ProfileDoc } from "@/services/save";
import { LAB_NEUTRAL_INPUT } from "./feel-harness";
import { buildFixtureSim } from "./fixture-loader";
import {
  SAVE_LAB_CREATURE_ID,
  SAVE_LAB_FIXTURES,
  SAVE_LAB_TICKS,
  driveSaveLabRun,
  driveSaveLabRunTwiceIdentically,
} from "./save-lab-run";
import {
  buildAllowsSaveLab,
  foldCharacterRank,
  profileFieldDiff,
  urlRequestsSaveLab,
} from "./save-lab";

/**
 * §2.9.1's D8 default set and §2.8's fresh profile, written as literals against
 * the barrel's types. `defaults.ts` is not part of the save barrel's public
 * surface, and `AGENTS.md` §3 does not allow a cross-layer leaf import to reach
 * it — so the test pins the documented *values* (which is the stronger
 * assertion anyway: a changed default breaks here instead of being mirrored),
 * and the types make a schema change a compile error rather than a silent pass.
 */
const DEFAULT_CHARACTER: CharacterDoc = {
  bestRunScore: 0,
  bestSurvivalTimeS: 0,
  runsCompleted: 0,
  tier: 0,
};

const DEFAULT_PROFILE: ProfileDoc = {
  currency: { essenceBalance: 0, goldBalance: 0 },
  inventory: {
    nextItemUid: 1,
    items: [],
    equipped: { archer: {}, mage: {}, warrior: {} },
    materials: { ember_shard: 0, aether_core: 0 },
    mendingSigils: 0,
    wardenSeals: 0,
    hardenedSeals: 0,
    nextGlyphUid: 1,
    glyphs: [],
    ink: 0,
    mastery: {},
    quarantined: [],
  },
  skillTrees: {
    byClass: {
      archer: { allocated: {}, essenceSpent: 0 },
      mage: { allocated: {}, essenceSpent: 0 },
      warrior: { allocated: {}, essenceSpent: 0 },
    },
  },
  unlocks: { ownedCreatureIds: [SAVE_LAB_CREATURE_ID] },
  statistics: {
    totalRuns: 0,
    totalKills: 0,
    bossesDefeated: 0,
    stagesCompleted: 0,
    creaturesUnlocked: 1,
    totalPlaytimeS: 0,
    bestSurvivalTimeS: 0,
    bestRunScore: 0,
    totalEssenceEarned: 0,
  },
  progress: { stages: {} },
  achievements: {},
  lastSettledRunId: 0,
};

describe("S-M8.1 save-lab run driver — the payload is the real terminal payload", () => {
  const run = driveSaveLabRun("a");

  it("ends the run through the registered termination system and reports RUN_RESULTS", () => {
    expect(run.phase).toBe("RUN_RESULTS");
    expect(run.result.outcome).toBe("abandoned");
    // The exit is R-11.11(c)'s manual exit, so the outcome is `abandoned` by
    // rule, not by default. A `failure` here would mean a death path fired that
    // an empty content registry cannot produce.
    expect(run.result.mode).toBe("survival");
    expect(run.fixture.creatureId).toBe(SAVE_LAB_CREATURE_ID);
  });

  it("measures the payload's fields: 441/60 s of run time, a non-zero score, the kill tally", () => {
    // 440 ticks at 1/60 s, plus the one tick it takes the registered
    // `RunTerminationSystem` (order 1500) to turn the manual exit into the
    // transition: `RunTimer` (order 50) advances `runTimeS` earlier in that same
    // tick, so the measured run time is 441/60 = 7.35 s, not 7.33 s. Measured,
    // not assumed — these are the numbers the browser spec is written against.
    expect(run.result.runTimeS).toBeCloseTo((SAVE_LAB_TICKS + 1) / 60, 9);
    expect(run.result.survivalSeconds).toBe(run.result.runTimeS);
    // R-1.13's Survival score is time-based, so a zero-input run still scores.
    // This is the field the double-credit control keys on together with
    // `statistics.totalRuns` — a zero here would make the control vacuous.
    expect(run.result.score).toBeGreaterThan(0);
    // `essenceEarned` is the `R-9.3` Essence the run's kills bank, asserted against
    // its independent derivation in `tests/unit/app/save-lab-essence.test.ts`.
    // The run's kill tally is a real count (never the not-tallied -1). An enemy step resolves
    // against the authored region through the shared XZ slide mover plus the think tick's
    // forward avoidance probe (`06` §4.3, `06` §4.4, `R-11.8`, `R-3.10`), so an enemy whose
    // pursuit line runs into a blocked face travels around it instead of reaching the kit
    // through it: inside the driven ticks the starting kit kills 4 of the drained enemies, and
    // no boss falls.
    expect(run.result.totalKills).toBe(4);
    // R-1.13's Survival score is time plus the kill tally, so it moves with the count above:
    // floor(`SURVIVAL_SCORE_PER_SECOND` × 441/60) = 73, plus the 4 kills' summed
    // `enemyTierScore` (R-15.2) at 50.
    expect(run.result.score).toBe(113);
    expect(run.result.bossesDefeated).toBe(0);
    expect(run.result.unlocksEarned).toEqual([]);
    expect(run.ticksDriven).toBe(SAVE_LAB_TICKS + 1);
  });

  it("is deterministic: two drives of one key serialise to the same JSON (AGENTS §4)", () => {
    const probe = driveSaveLabRunTwiceIdentically("a");
    expect(probe.identical).toBe(true);
    // The control on the probe itself (AGENTS §6: the control variable must
    // actually vary): the same helper over the OTHER key must NOT be identical,
    // so `identical === true` above cannot be a probe that always says yes.
    const other = driveSaveLabRunTwiceIdentically("b");
    expect(other.identical).toBe(true);
    expect(probe.json).not.toBe(other.json);
  });

  it("the two drive keys are different runs (the dedupe control's must-credit arm)", () => {
    const a = driveSaveLabRun("a").result;
    const b = driveSaveLabRun("b").result;
    expect(a.runSeed).not.toBe(b.runSeed);
    expect(a.runSeed).toBe(SAVE_LAB_FIXTURES.a.runSeed);
    expect(b.runSeed).toBe(SAVE_LAB_FIXTURES.b.runSeed);
    // §11.1: `lastSettledRunId` of 0 means "nothing settled yet", so a lab seed
    // of 0 would false-positive the dedupe guard the browser spec asserts on.
    expect(a.runSeed).not.toBe(0);
    expect(b.runSeed).not.toBe(0);
  });

  it("CONTROL: a run that is never ended has no payload (the payload is not a default)", () => {
    const { sim } = buildFixtureSim(SAVE_LAB_FIXTURES.a);
    stepSimulation(sim, SAVE_LAB_TICKS, LAB_NEUTRAL_INPUT);
    expect(sim.world.run.outcome).toBeNull();
    expect(sim.terminationScratch.result).toBeNull();
    expect(sim.world.run.phase).not.toBe("RUN_RESULTS");
    // And the driver refuses to hand back a payload-less run rather than
    // settling a run that never ended.
    expect(() => driveSaveLabRun("a", 0)).toThrow(/never produced a RunResult/);
  });

  it("the payload is frozen (05 §6.4: computed once, read thereafter)", () => {
    const result = driveSaveLabRun("a").result as RunResult;
    expect(Object.isFrozen(result)).toBe(true);
  });
});

describe("S-M8.1 foldCharacterRank — the D8 fold, and the two fields it refuses", () => {
  const base = DEFAULT_CHARACTER;

  it("folds the two personal-record bests from the payload (§2.9.1, 05 §11.2)", () => {
    const result = driveSaveLabRun("a").result;
    const folded = foldCharacterRank(base, result);
    expect(folded.bestRunScore).toBe(result.score);
    expect(folded.bestSurvivalTimeS).toBe(result.survivalSeconds);
    expect(folded.bestRunScore).toBeGreaterThan(base.bestRunScore);
    expect(folded.bestSurvivalTimeS).toBeGreaterThan(base.bestSurvivalTimeS);
  });

  it("CONTROL: a WORSE run never lowers a best (a max that only overwrites would pass a one-way test)", () => {
    const holder = { ...base, bestRunScore: 999_999, bestSurvivalTimeS: 999_999 };
    const folded = foldCharacterRank(holder, driveSaveLabRun("a").result);
    expect(folded.bestRunScore).toBe(999_999);
    expect(folded.bestSurvivalTimeS).toBe(999_999);
  });

  it("carries tier and runsCompleted — E-12.1 mints no threshold and no rule names the count", () => {
    const holder = { ...base, tier: 7, runsCompleted: 5 };
    const folded = foldCharacterRank(holder, driveSaveLabRun("a").result);
    expect(folded.tier).toBe(7);
    expect(folded.runsCompleted).toBe(5);
    // …and from the default they stay at the default, so a guest-only settle
    // cannot write a byte the §5.4 cross-record rows (E-12.7, unimplemented
    // repairs) would later clamp away.
    const fresh = foldCharacterRank(base, driveSaveLabRun("a").result);
    expect(fresh.tier).toBe(DEFAULT_CHARACTER.tier);
    expect(fresh.runsCompleted).toBe(DEFAULT_CHARACTER.runsCompleted);
  });

  it("is idempotent — the reason D8's missing dedupe key (§6.9.3) costs nothing here", () => {
    const result = driveSaveLabRun("a").result;
    const once = foldCharacterRank(base, result);
    const twice = foldCharacterRank(once, result);
    expect(twice).toEqual(once);
  });

  it("CONTROL: a fold over a LOWER base does move the record (so idempotence is not 'nothing ever moves')", () => {
    const low = { ...DEFAULT_CHARACTER, bestRunScore: 1, bestSurvivalTimeS: 0.5 };
    const resultB = driveSaveLabRun("b").result;
    const moved = foldCharacterRank(low, resultB);
    expect(moved).not.toEqual(low);
    expect(moved.bestRunScore).toBe(resultB.score);
    expect(moved.bestSurvivalTimeS).toBe(resultB.survivalSeconds);
  });

  it("CONTROL: a max never lowers, even across seeds (the direction that would silently corrupt a record)", () => {
    const holder = { ...DEFAULT_CHARACTER, bestRunScore: 10 ** 9, bestSurvivalTimeS: 10 ** 6 };
    const held = foldCharacterRank(holder, driveSaveLabRun("b").result);
    expect(held).toEqual(holder);
  });

  it("measured: the two seeds differ in kills and score, and the weaker run folds into the stronger one's rank unchanged", () => {
    // Seed a kills 4 enemies and scores 113, above seed b (3 kills, 103 since D-694); both runs last the same
    // number of ticks, so `survivalSeconds` is equal. Recorded here because it decides the
    // browser gate's design: the rank record keeps the best of each field, so once seed a has
    // written it, seed b's fold changes no byte and the rank lane commits nothing for the second
    // run. The account lane (`lastSettledRunId`, `statistics.totalRuns`) is what distinguishes a
    // re-delivered run from a new one.
    const a = driveSaveLabRun("a").result;
    const b = driveSaveLabRun("b").result;
    expect(a.totalKills).toBe(4);
    expect(b.totalKills).toBe(3);
    expect(b.score).toBe(103);
    expect(a.totalKills).toBeGreaterThan(b.totalKills);
    expect(a.score).toBeGreaterThan(b.score);
    expect(b.survivalSeconds).toBe(a.survivalSeconds);
    expect(b.runSeed).not.toBe(a.runSeed);
    const afterA = foldCharacterRank(DEFAULT_CHARACTER, a);
    expect(foldCharacterRank(afterA, b)).toEqual(afterA);
  });
});

describe("S-M8.1 profileFieldDiff — the enumeration behind 'differs in precisely the fold fields'", () => {
  it("names nothing for two identical profiles (the guest-settle direction)", () => {
    expect(profileFieldDiff(DEFAULT_PROFILE, DEFAULT_PROFILE)).toEqual([]);
  });

  it("names every field the account fold moves, and no others (the convert direction)", () => {
    const before = DEFAULT_PROFILE;
    const after: typeof before = {
      ...structuredClone(before),
      currency: { essenceBalance: 3, goldBalance: 0 },
      statistics: { ...before.statistics, totalRuns: 1, totalPlaytimeS: 10 },
      lastSettledRunId: 0x5ab10001,
    };
    expect(profileFieldDiff(before, after).sort()).toEqual([
      "currency.essenceBalance",
      "lastSettledRunId",
      "statistics.totalPlaytimeS",
      "statistics.totalRuns",
    ]);
  });

  it("CONTROL: a change OUTSIDE the fold's named set is caught, not missed", () => {
    const before = DEFAULT_PROFILE;
    const sneaky: typeof before = {
      ...structuredClone(before),
      skillTrees: {
        byClass: {
          ...before.skillTrees.byClass,
          mage: { allocated: { mage_start: 1 }, essenceSpent: 30 },
        },
      },
    };
    expect(profileFieldDiff(before, sneaky)).toEqual(["skillTrees.byClass.mage.essenceSpent"]);
    const unlocked: typeof before = {
      ...structuredClone(before),
      unlocks: { ownedCreatureIds: [...before.unlocks.ownedCreatureIds, "thornback"] },
    };
    expect(profileFieldDiff(before, unlocked)).toEqual(["unlocks.ownedCreatureIds"]);
  });
});

describe("S-M8.1 gate predicates — both directions (D-11)", () => {
  it("?save=1 in a dev build mounts; everything else does not", () => {
    expect(urlRequestsSaveLab(new URLSearchParams("save=1"))).toBe(true);
    expect(urlRequestsSaveLab(new URLSearchParams("save=0"))).toBe(false);
    expect(urlRequestsSaveLab(new URLSearchParams("save"))).toBe(false);
    expect(urlRequestsSaveLab(new URLSearchParams(""))).toBe(false);
    expect(buildAllowsSaveLab(true)).toBe(true);
    expect(buildAllowsSaveLab(false)).toBe(false);
    expect(buildAllowsSaveLab(undefined)).toBe(false);
  });

  it("the creature the lab names for D8 is the starter id the save defaults already carry", () => {
    expect(SAVE_LAB_CREATURE_ID).toBe("emberling");
    expect(DEFAULT_PROFILE.unlocks.ownedCreatureIds).toContain(SAVE_LAB_CREATURE_ID);
  });
});
