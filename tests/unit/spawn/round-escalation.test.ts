/**
 * `tests/unit/spawn/round-escalation.test.ts` — the round escalation of `R-11.22`
 * (the round factor in `D`), `R-11.23` (archetypes unlock by round), `R-11.24`
 * (the round-start burst), `R-11.17` (the event spawn multiplier) and `R-9.1`
 * (the event XP multiplier), plus the demon display names and the Gilded Imp
 * record (`06` §2.3, `R-19.7`).
 *
 * Every assertion calls the repo's own `difficulty()`, `drawArchetype()`,
 * `applyRoundBurst()` and `stepSpawnDirector()`; none re-implements a formula
 * (`06` §13). Each rule is checked in both directions.
 */

import { describe, expect, it } from "vitest";

import type { Rng } from "@/core/rng";
import { createRngStreams } from "@/core/rng";
import { createSim, stepSimulation, type Sim, type SimDeps } from "@/sim";
import { idx, type EntityHandle } from "@/core/ecs";
import {
  ARCHETYPE_UNLOCK_ROUND_BASIC,
  ARCHETYPE_UNLOCK_ROUND_EXPLOSIVE,
  ARCHETYPE_UNLOCK_ROUND_FAST,
  ARCHETYPE_UNLOCK_ROUND_RANGED,
  ARCHETYPE_UNLOCK_ROUND_TANK,
  MAX_ENEMIES_ALIVE,
  ROUND_BURST_BASE_POINTS,
  ROUND_BURST_STEP_POINTS,
  ROUND_DIFFICULTY_STEP,
  SPAWN_BASE_RATE,
  SPAWN_BUDGET_BACKLOG_MAX,
  TREASURE_IMP_HP,
  TREASURE_IMP_XP_ORBS,
} from "@/content/balance";
import { ELITE_DEFS } from "@/content/enemies/elites";
import { ENEMY_DEFS, basicCrawler, treasureImp, type EnemyDef } from "@/content/enemies";
import {
  applyRoundBurst,
  createSpawnDirectorScratch,
  createSpawnDirectorState,
  difficulty,
  roundBurstPoints,
  roundMult,
  roundWaveOf,
  stepSpawnDirector,
  type SpawnDirectorWorld,
} from "@/sim/spawn";
import { drawArchetype, isEligible, type ArchetypeCandidate } from "@/sim/spawn/archetype-table";
import type { ArchetypeDraw } from "@/sim/spawn/archetype-table";
import { NULL_ARCHETYPE_ID } from "@/sim/spawn/null-archetype";
import { HealthStore, type TransformStore } from "@/sim/combat";
import { ENEMY_FACTION_HOSTILE, type EnemyStore } from "@/sim/combat/enemy-store";
import { progressionFor } from "@/sim/progression";

import { createFixtureSpec } from "../../harness/content-fixture";
import { createFixedClock } from "../../harness/clock-fixture";

/* -------------------------------------------------------------------------- */
/* Fixtures                                                                    */
/* -------------------------------------------------------------------------- */

/** The five director archetypes as the spawn system projects them, ascending id. */
const CANDIDATES: readonly ArchetypeCandidate[] = ENEMY_DEFS.map((def) => ({
  id: def.id,
  spawnCost: def.spawn.spawnCost,
  unlockAtRunTimeS: def.spawn.unlockAtRunTimeS,
  unlockRound: def.spawn.unlockRound,
  directorEligible: def.spawn.directorEligible,
}))
  .slice()
  .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

/** A stream that returns a fixed float, so a draw lands on a chosen weight band. */
function fixedRng(value: number): Rng {
  return { nextFloat: () => value, nextU32: () => 0 };
}

/** The archetype ids a long seeded draw sequence reaches at `roundIndex`. */
function reachableAt(roundIndex: number): Set<string> {
  const rng = createRngStreams(99).STREAM_SIM;
  const draw: ArchetypeDraw = { archetypeId: NULL_ARCHETYPE_ID, spawnCost: 0, empty: true };
  const seen = new Set<string>();
  for (let i = 0; i < 2000; i += 1) {
    drawArchetype(draw, CANDIDATES, "region1", 0, SPAWN_BUDGET_BACKLOG_MAX, rng, roundIndex);
    if (!draw.empty) seen.add(draw.archetypeId as string);
  }
  return seen;
}

/** A director world with a chosen population, funded and open. */
function directorWorld(overrides: Partial<SpawnDirectorWorld> = {}): SpawnDirectorWorld {
  return {
    runTimeS: 0,
    playerLevel: 1,
    difficultySetting: "normal",
    concurrentEnemiesAlive: 0,
    livePooledEnemies: 0,
    playerX: 0,
    playerZ: 0,
    surface: {
      bounds: { minX: -70, maxX: 70, minZ: -70, maxZ: 70 },
      obstacles: [],
      anchors: [],
    },
    candidates: CANDIDATES,
    registryHas: (): boolean => false,
    ...overrides,
  };
}

/* -------------------------------------------------------------------------- */
/* R-11.22 — the round factor in D                                              */
/* -------------------------------------------------------------------------- */

describe("R-11.22 round difficulty factor", () => {
  const base = { runTimeS: 60, regionIndex: 1, playerLevel: 5, setting: "normal" as const };

  it("R-11.22: D at wave 5 exceeds D at wave 1 at equal time and level", () => {
    const wave1 = difficulty({ ...base, roundWave: 1 });
    const wave5 = difficulty({ ...base, roundWave: 5 });
    expect(wave5).toBeGreaterThan(wave1);
    // The step is the rulebook's: wave 5 is four steps above wave 1.
    expect(wave5 / wave1).toBeCloseTo(1 + ROUND_DIFFICULTY_STEP * 4, 12);
  });

  it("R-11.22: roundMult is 1.0 at wave 1 and grows by the step per wave", () => {
    expect(roundMult(1)).toBe(1.0);
    expect(roundMult(2)).toBeCloseTo(1 + ROUND_DIFFICULTY_STEP, 12);
    expect(roundMult(5)).toBeCloseTo(1 + ROUND_DIFFICULTY_STEP * 4, 12);
  });

  it("R-11.22: roundMult is 1.0 when no round runs, and D is unchanged by it", () => {
    expect(roundMult(0)).toBe(1.0);
    expect(difficulty({ ...base })).toBe(difficulty({ ...base, roundWave: 0 }));
    expect(difficulty({ ...base })).toBe(difficulty({ ...base, roundWave: 1 }));
  });

  it("R-11.22: the round wave counts in WAVE_ACTIVE and WAVE_COMPLETE of Classic", () => {
    expect(roundWaveOf("classic", "WAVE_ACTIVE", 3)).toBe(3);
    expect(roundWaveOf("classic", "WAVE_COMPLETE", 5)).toBe(5);
  });

  it("R-11.22: roundMult is 1.0 in a gate encounter and every non-wave stage state", () => {
    for (const state of [
      "REGION_ENTER",
      "REGION_COMPLETE",
      "GATE_ENCOUNTER",
      "PORTAL_SPAWNED",
      "PORTAL_CHARGING",
      "REGION_TRANSITION",
      "FINAL_REGION",
      "RUN_COMPLETE",
    ]) {
      const wave = roundWaveOf("classic", state, 5);
      expect(wave, state).toBe(0);
      expect(roundMult(wave), state).toBe(1.0);
    }
  });

  it("R-11.22: roundMult is 1.0 in Survival even while it holds WAVE_ACTIVE", () => {
    const wave = roundWaveOf("survival", "WAVE_ACTIVE", 5);
    expect(wave).toBe(0);
    expect(roundMult(wave)).toBe(1.0);
  });

  it("R-11.22: the director's accrual follows the stage wave (wave 5 accrues faster than wave 1)", () => {
    const accrued = (stageWaveIndex: number): number => {
      const state = createSpawnDirectorState("classic", 1);
      state.waveIndex = 1; // the director's own throttle is held equal
      const world = directorWorld({
        candidates: [],
        stageState: "WAVE_ACTIVE",
        stageWaveIndex,
      });
      stepSpawnDirector(
        state,
        world,
        1,
        createRngStreams(1).STREAM_SIM,
        createSpawnDirectorScratch(),
      );
      return state.budget;
    };
    const wave1 = accrued(1);
    const wave5 = accrued(5);
    expect(wave5).toBeGreaterThan(wave1);
    expect(wave5 / wave1).toBeCloseTo(1 + ROUND_DIFFICULTY_STEP * 4, 9);
  });

  it("R-11.22: in a gate encounter the director's accrual ignores the stage wave", () => {
    const accrued = (stageState: string): number => {
      const state = createSpawnDirectorState("classic", 1);
      state.waveIndex = 1;
      stepSpawnDirector(
        state,
        directorWorld({ candidates: [], stageState, stageWaveIndex: 5 }),
        1,
        createRngStreams(1).STREAM_SIM,
        createSpawnDirectorScratch(),
      );
      return state.budget;
    };
    const gate = accrued("GATE_ENCOUNTER");
    expect(gate).toBeCloseTo(accrued("WAVE_ACTIVE") / roundMult(5), 12);
    // Neutral: the same accrual as a director given no stage state at all.
    expect(gate).toBe(accrued(""));
  });
});

/* -------------------------------------------------------------------------- */
/* R-11.23 — archetypes unlock by round                                         */
/* -------------------------------------------------------------------------- */

describe("R-11.23 archetype unlock by round", () => {
  it("R-11.23: the archetype set at round 1 is basic_crawler only", () => {
    expect([...reachableAt(1)]).toEqual(["basic_crawler"]);
  });

  it("R-11.23: the set grows by the unlock table, one archetype per round", () => {
    expect([...reachableAt(2)].sort()).toEqual(["basic_crawler", "fast_skitter"]);
    expect([...reachableAt(3)].sort()).toEqual(["basic_crawler", "fast_skitter", "ranged_spitter"]);
    expect([...reachableAt(4)].sort()).toEqual([
      "basic_crawler",
      "fast_skitter",
      "ranged_spitter",
      "tank_bulwark",
    ]);
    expect([...reachableAt(5)].sort()).toEqual([
      "basic_crawler",
      "explosive_bloom",
      "fast_skitter",
      "ranged_spitter",
      "tank_bulwark",
    ]);
    // A later round keeps every archetype.
    expect(reachableAt(10).size).toBe(5);
  });

  it("R-11.23: the records carry the table's unlock rounds", () => {
    const rounds = new Map(ENEMY_DEFS.map((def) => [def.id as string, def.spawn.unlockRound]));
    expect(rounds.get("basic_crawler")).toBe(ARCHETYPE_UNLOCK_ROUND_BASIC);
    expect(rounds.get("fast_skitter")).toBe(ARCHETYPE_UNLOCK_ROUND_FAST);
    expect(rounds.get("ranged_spitter")).toBe(ARCHETYPE_UNLOCK_ROUND_RANGED);
    expect(rounds.get("tank_bulwark")).toBe(ARCHETYPE_UNLOCK_ROUND_TANK);
    expect(rounds.get("explosive_bloom")).toBe(ARCHETYPE_UNLOCK_ROUND_EXPLOSIVE);
  });

  it("R-11.23: the weight row renormalises over the unlocked set", () => {
    // Round 2 on the region 1 row leaves basic (40) and fast (25): the eligible total
    // is 65, so a draw at 0.61 lands at 39.65 (basic) and one at 0.62 at 40.3 (fast).
    // Over the whole five-wide row (total 100) 0.62 would still land in basic.
    const draw: ArchetypeDraw = { archetypeId: NULL_ARCHETYPE_ID, spawnCost: 0, empty: true };
    drawArchetype(draw, CANDIDATES, "region1", 0, 20, fixedRng(0.61), 2);
    expect(draw.archetypeId).toBe("basic_crawler");
    drawArchetype(draw, CANDIDATES, "region1", 0, 20, fixedRng(0.62), 2);
    expect(draw.archetypeId).toBe("fast_skitter");
  });

  it("R-11.23: a round below an archetype's unlock fails the gate and the unlock round passes it", () => {
    const tank = CANDIDATES.find((c) => c.id === ("tank_bulwark" as EnemyDef["id"]))!;
    expect(isEligible(tank, 0, 20, ARCHETYPE_UNLOCK_ROUND_TANK - 1)).toBe(false);
    expect(isEligible(tank, 0, 20, ARCHETYPE_UNLOCK_ROUND_TANK)).toBe(true);
  });

  it("R-11.23: a round-event-only record (directorEligible false) is never drawn", () => {
    const imp: ArchetypeCandidate = {
      id: treasureImp.id,
      spawnCost: 1,
      unlockAtRunTimeS: 0,
      unlockRound: treasureImp.spawn.unlockRound,
      directorEligible: treasureImp.spawn.directorEligible,
    };
    expect(isEligible(imp, 0, 20, 10)).toBe(false);
  });

  it("R-11.23: the director draws by world.round, clamping round 0 to round 1", () => {
    const spawned = (roundIndex: number): Set<string> => {
      const seen = new Set<string>();
      const rng = createRngStreams(7).STREAM_SIM;
      for (let i = 0; i < 40; i += 1) {
        const state = createSpawnDirectorState("classic", 1);
        state.budget = SPAWN_BUDGET_BACKLOG_MAX;
        const scratch = createSpawnDirectorScratch();
        const n = stepSpawnDirector(state, directorWorld({ roundIndex }), 1, rng, scratch);
        for (let r = 0; r < n; r += 1) seen.add(scratch.requests.archetypeIds[r] as string);
      }
      return seen;
    };
    expect([...spawned(0)]).toEqual(["basic_crawler"]);
    expect([...spawned(1)]).toEqual(["basic_crawler"]);
    expect(spawned(5).size).toBeGreaterThan(1);
  });
});

/* -------------------------------------------------------------------------- */
/* R-26.4 — a region's named weight column                                      */
/* -------------------------------------------------------------------------- */

describe("R-26.4 region weight column", () => {
  /** The archetype tally of 400 seeded director steps at round 5, region 1, under `weightColumn`. */
  const tally = (weightColumn?: "region1" | "region2" | "region3"): Record<string, number> => {
    const counts: Record<string, number> = {};
    const rng = createRngStreams(11).STREAM_SIM;
    for (let i = 0; i < 400; i += 1) {
      const state = createSpawnDirectorState("classic", 1);
      state.budget = SPAWN_BUDGET_BACKLOG_MAX;
      const scratch = createSpawnDirectorScratch();
      const world = directorWorld({
        roundIndex: 5,
        ...(weightColumn === undefined ? {} : { weightColumn }),
      });
      const n = stepSpawnDirector(state, world, 1, rng, scratch);
      for (let r = 0; r < n; r += 1) {
        const id = scratch.requests.archetypeIds[r] as string;
        counts[id] = (counts[id] ?? 0) + 1;
      }
    }
    return counts;
  };

  it("R-26.4: naming the region-index column changes nothing; naming a heavier column shifts the mix", () => {
    expect(tally("region1")).toEqual(tally());
    const heavy = tally("region3");
    expect(heavy).not.toEqual(tally());
    // region3's tank weight (25) exceeds region1's (15) in R-11.16.
    expect(heavy.tank_bulwark ?? 0).toBeGreaterThan(tally().tank_bulwark ?? 0);
  });
});

/* -------------------------------------------------------------------------- */
/* R-11.24 — the round burst                                                    */
/* -------------------------------------------------------------------------- */

describe("R-11.24 round burst", () => {
  it("R-11.24: the burst adds base plus step per round after the first", () => {
    for (const round of [1, 2, 5, 10]) {
      const target = { budget: 0 };
      applyRoundBurst(target, round);
      expect(target.budget).toBe(ROUND_BURST_BASE_POINTS + ROUND_BURST_STEP_POINTS * (round - 1));
    }
    expect(roundBurstPoints(3)).toBeGreaterThan(roundBurstPoints(1));
  });

  it("R-11.24: the burst never lifts the accumulator past the backlog clamp", () => {
    const nearFull = { budget: SPAWN_BUDGET_BACKLOG_MAX - 1 };
    applyRoundBurst(nearFull, 10);
    expect(nearFull.budget).toBe(SPAWN_BUDGET_BACKLOG_MAX);

    const full = { budget: SPAWN_BUDGET_BACKLOG_MAX };
    applyRoundBurst(full, 1);
    expect(full.budget).toBe(SPAWN_BUDGET_BACKLOG_MAX);

    const empty = { budget: 0 };
    applyRoundBurst(empty, 10);
    expect(empty.budget).toBeLessThanOrEqual(SPAWN_BUDGET_BACKLOG_MAX);
  });

  it("R-11.24: the ordinary director path spends the burst (round 1 burst funds crawlers)", () => {
    const state = createSpawnDirectorState("classic", 1);
    applyRoundBurst(state, 1);
    const scratch = createSpawnDirectorScratch();
    const n = stepSpawnDirector(
      state,
      directorWorld({ roundIndex: 1 }),
      1,
      createRngStreams(3).STREAM_SIM,
      scratch,
    );
    // A basic_crawler costs 1 point, so the 4-point burst funds several this tick.
    expect(n).toBeGreaterThan(1);
    for (let i = 0; i < n; i += 1) expect(scratch.requests.archetypeIds[i]).toBe("basic_crawler");
  });

  it("R-11.24: at the R-11.14 concurrency cap the burst waits, clamped, and spawns nothing", () => {
    const state = createSpawnDirectorState("classic", 1);
    state.budget = SPAWN_BUDGET_BACKLOG_MAX - 1;
    applyRoundBurst(state, 10);
    const n = stepSpawnDirector(
      state,
      directorWorld({
        concurrentEnemiesAlive: MAX_ENEMIES_ALIVE,
        livePooledEnemies: MAX_ENEMIES_ALIVE,
      }),
      1,
      createRngStreams(3).STREAM_SIM,
      createSpawnDirectorScratch(),
    );
    expect(n).toBe(0);
    expect(state.budget).toBe(SPAWN_BUDGET_BACKLOG_MAX);
  });
});

/* -------------------------------------------------------------------------- */
/* R-11.17 — the event spawn multiplier                                         */
/* -------------------------------------------------------------------------- */

describe("R-11.17 event spawn multiplier", () => {
  const accrue = (eventSpawnMult: number | undefined): number => {
    const state = createSpawnDirectorState("classic", 1);
    state.waveIndex = 1;
    stepSpawnDirector(
      state,
      directorWorld({
        candidates: [],
        ...(eventSpawnMult === undefined ? {} : { eventSpawnMult }),
      }),
      60,
      createRngStreams(1).STREAM_SIM,
      createSpawnDirectorScratch(),
    );
    return state.budget;
  };

  it("R-11.17: eventSpawnMult of 1.0 reproduces the pre-change accrual exactly", () => {
    expect(accrue(1)).toBe(accrue(undefined));
    // The pre-change value: D = 1 at t = 0, wave 1, one second of accrual.
    expect(accrue(1)).toBeCloseTo(SPAWN_BASE_RATE, 9);
  });

  it("R-11.17: a multiplier above 1.0 scales the accrual by it", () => {
    expect(accrue(1.6)).toBeCloseTo(accrue(1) * 1.6, 9);
  });
});

/* -------------------------------------------------------------------------- */
/* R-9.1 — the event XP multiplier                                              */
/* -------------------------------------------------------------------------- */

const NEUTRAL_INPUT = {
  move: { x: 0, y: 0 },
  aimYaw: 0,
  aimPitch: 0,
  buttons: 0,
  pressed: 0,
  seq: 0,
};

function liveSim(): Sim {
  const deps: SimDeps = {
    rng: { create: (seed: number) => createRngStreams(seed) },
    clock: createFixedClock(),
    content: createFixtureSpec().build(),
    events: { emit: (): void => undefined },
    config: {
      mode: "classic",
      difficulty: "Normal",
      creatureId: "emberling",
      runSeed: 12345,
      metaStats: {},
    },
  };
  const sim = createSim(deps);
  sim.world.run.phase = "RUN_ACTIVE";
  return sim;
}

/** Seeds one dying crawler far from the player and returns the orb values it drops. */
function orbValuesAfterKill(eventXpMult: number): number[] {
  const sim = liveSim();
  sim.world.round.eventXpMult = eventXpMult;
  const handle: EntityHandle = sim.world.handles.alloc();
  const slot = idx(handle);
  (sim.world.stores.byName.get("Enemy") as EnemyStore).set(slot, {
    archetypeId: ENEMY_DEFS.indexOf(basicCrawler),
    faction: ENEMY_FACTION_HOSTILE,
    spawnAnchorIdx: 0,
    tier: 0,
  });
  (sim.world.stores.byName.get("Transform") as TransformStore).place(slot, { x: 30, z: 40 }, 0);
  const health = sim.world.stores.byName.get("Health") as HealthStore;
  const record = health.recordFor(handle);
  record.health = 0;
  record.maxHealth = 100;
  stepSimulation(sim, 1, NEUTRAL_INPUT);
  return progressionFor(sim.world).orbs.map((orb) => orb.value);
}

describe("R-9.1 event XP multiplier", () => {
  it("R-9.1: eventXpMult of 1.0 leaves the orb at its tier value", () => {
    // `R-9.1` basic row: 3 XP per orb at region 1.
    expect(orbValuesAfterKill(1)).toEqual([4]);
  });

  it("R-9.1: an active event multiplier scales the orb created while it is active", () => {
    expect(orbValuesAfterKill(2)).toEqual([8]);
  });
});

/* -------------------------------------------------------------------------- */
/* Display names and the Gilded Imp record (06 §2.3, R-19.7)                    */
/* -------------------------------------------------------------------------- */

describe("demon display names (06 §2.3)", () => {
  it("06 §2.3: the roster carries the demon names and the ids are unchanged", () => {
    const names = new Map(ENEMY_DEFS.map((def) => [def.id as string, def.displayName]));
    expect(names.get("basic_crawler")).toBe("Gloomimp");
    expect(names.get("fast_skitter")).toBe("Flitfiend");
    expect(names.get("tank_bulwark")).toBe("Obsidian Brute");
    expect(names.get("ranged_spitter")).toBe("Bogcaster");
    expect(names.get("explosive_bloom")).toBe("Blastling");
    const elites = new Map(ELITE_DEFS.map((def) => [def.id as string, def.displayName]));
    expect(elites.get("elite_alpha")).toBe("Gloomlord");
    expect(elites.get("elite_stormshell")).toBe("Thunderhorn");
  });
});

describe("R-19.7 Gilded Imp record", () => {
  it("R-19.7: the record is the event-only, never-attacking, always-fleeing basic", () => {
    expect(treasureImp.id).toBe("treasure_imp");
    expect(treasureImp.displayName).toBe("Gilded Imp");
    expect(treasureImp.tier).toBe("basic");
    expect(treasureImp.spawn.directorEligible).toBe(false);
    expect(treasureImp.attack).toBeNull();
    expect(treasureImp.stats.damage).toBe(0);
    expect(treasureImp.stats.maxHealth).toBe(TREASURE_IMP_HP);
    expect(treasureImp.drops.xpOrbCount).toBe(TREASURE_IMP_XP_ORBS);
    expect(treasureImp.flags.countsTowardConcurrency).toBe(true);
    expect(treasureImp.flags.elitePromotable).toBe(false);
    expect(treasureImp.behaviours[0]?.key).toBe("flee_low_hp");
  });

  it("R-19.7: the five roster archetypes stay director-eligible", () => {
    // `treasure_imp` is the event-tier record, spawned by the event and never by
    // the director (R-19.7); every other record is a roster archetype.
    for (const def of ENEMY_DEFS) {
      expect(def.spawn.directorEligible, def.id).toBe(def.id !== ("treasure_imp" as typeof def.id));
    }
  });
});
