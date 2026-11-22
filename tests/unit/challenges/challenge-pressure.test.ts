/**
 * The pressure challenges Brutal, Swarm and Gauntlet (R-1.20).
 *
 * Rules held: R-1.20 (Brutal multiplies every enemy-faction hit on the player at `5b`; Swarm
 * multiplies R-11.17's effective spawn rate; Gauntlet is both), R-11.14 (the caps hold under
 * Swarm), R-1.17 (the two fields fold by multiplication into the hashed vector).
 */

import { describe, expect, it } from "vitest";
import {
  BRUTAL_ENEMY_DAMAGE_MULT,
  SWARM_SPAWN_MULT,
  resolveChallenge,
  validateChallengeCatalog,
  type ChallengeModifierDef,
} from "@/content/challenges";
import { MAX_ENEMIES_ALIVE, SPAWN_BUDGET_BACKLOG_MAX } from "@/content/balance";
import type { EntityHandle } from "@/core/ids";
import { createRngStreams } from "@/core/rng";
import { createDamageInstance, type DamageInstance } from "@/sim/combat";
import { playerHandleOf } from "@/sim/player";
import {
  createSpawnDirectorScratch,
  createSpawnDirectorState,
  stepSpawnDirector,
  type SpawnDirectorWorld,
} from "@/sim/spawn";
import { REGISTRY } from "@/sim/systems/registry";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim } from "../../harness/make-sim";

function run(mode: "classic" | "survival", challengeId?: string) {
  return makeSim({
    content: createFixtureSpec(),
    runSeed: 0x5eed_b007,
    mode,
    creatureId: "fix_creature",
    difficulty: "Normal",
    ...(challengeId === undefined ? {} : { challengeId }),
  });
}

describe("R-1.20: the pressure challenges fold", () => {
  it("R-1.20: Pins BRUTAL_ENEMY_DAMAGE_MULT and SWARM_SPAWN_MULT to their rulebook values", () => {
    expect(BRUTAL_ENEMY_DAMAGE_MULT).toBe(1.75);
    expect(SWARM_SPAWN_MULT).toBe(1.5);
  });

  it("R-1.20: Gauntlet folds to 1.75 enemy damage and 1.5 spawn rate, appended to the vector", () => {
    const g = resolveChallenge("gauntlet");
    expect(g.enemyDamageMult).toBe(1.75);
    expect(g.spawnRateMult).toBe(1.5);
    expect(g.vector.slice(4, 6)).toEqual([1.75, 1.5]);
    expect([g.healingMult, g.playerMaxHealthMult, g.orbFleeSpeedMps]).toEqual([1, 1, 0]);
  });

  it("R-1.20: Brutal sets only enemy damage, Swarm only the spawn rate", () => {
    const b = resolveChallenge("brutal");
    const s = resolveChallenge("swarm");
    expect([b.enemyDamageMult, b.spawnRateMult]).toEqual([BRUTAL_ENEMY_DAMAGE_MULT, 1]);
    expect([s.enemyDamageMult, s.spawnRateMult]).toEqual([1, SWARM_SPAWN_MULT]);
  });
});

describe("R-1.20: load-time validation of the two multipliers", () => {
  const mod = (id: string, effects: ChallengeModifierDef["effects"]) => ({
    file: `content/challenges/${id}.ts`,
    def: { id, displayName: id, description: "d", nameZhHant: id, descriptionZhHant: "d", effects },
  });

  it("R-1.20: rejects 0, a negative and a non-finite enemyDamageMult or spawnRateMult under R-1.20", () => {
    const issues = validateChallengeCatalog(
      [
        mod("a", { enemyDamageMult: 0 }),
        mod("b", { spawnRateMult: 0 }),
        mod("c", { enemyDamageMult: -1 }),
        mod("d", { spawnRateMult: Number.POSITIVE_INFINITY }),
      ],
      [],
    );
    expect(issues.map((i) => `${i.file}:${i.field}:${i.ruleId}`)).toEqual([
      "content/challenges/a.ts:effects.enemyDamageMult:R-1.20",
      "content/challenges/b.ts:effects.spawnRateMult:R-1.20",
      "content/challenges/c.ts:effects.enemyDamageMult:R-1.20",
      "content/challenges/d.ts:effects.spawnRateMult:R-1.20",
    ]);
  });

  it("R-1.20: accepts any finite value above 0, below 1 included", () => {
    expect(
      validateChallengeCatalog(
        [mod("e", { enemyDamageMult: 0.5 }), mod("f", { spawnRateMult: 2 })],
        [],
      ),
    ).toEqual([]);
  });
});

describe("R-1.20: Brutal on the damage path", () => {
  /** Run one instance through a fresh sim's DamageSystem and return it. */
  function hit(
    challengeId: string | undefined,
    build: (inst: DamageInstance, player: EntityHandle) => void,
  ): DamageInstance {
    const { sim } = run("classic", challengeId);
    const inst = createDamageInstance();
    inst.abilityId = null;
    inst.element = "Physical";
    inst.pctPool = 1;
    inst.tick = sim.world.tick;
    build(inst, playerHandleOf(sim.world)!);
    sim.world.queues.damage.enqueue(inst);
    REGISTRY.run(sim, sim.world.input, "RUN_ACTIVE");
    expect(inst.applied).toBe(true);
    return inst;
  }

  const enemyHit = (inst: DamageInstance, player: EntityHandle): void => {
    inst.sourceHandle = 0x7fff as EntityHandle;
    inst.targetHandle = player;
    inst.baseDamage = 7;
    inst.ignoresAttackerPools = false;
  };

  it("R-1.20: a Brutal enemy hit on the player is 1.75 × the same hit with no challenge", () => {
    const plain = hit(undefined, enemyHit).finalDamage;
    const brutal = hit("brutal", enemyHit).finalDamage;
    expect(plain).toBeGreaterThan(0);
    expect(brutal).toBe(plain * BRUTAL_ENEMY_DAMAGE_MULT);
    expect(hit("gauntlet", enemyHit).finalDamage).toBe(plain * 1.75);
  });

  it("R-1.20: a hit with no attacker (a status tick) on the player is unchanged", () => {
    const tick = (inst: DamageInstance, player: EntityHandle): void => {
      inst.sourceHandle = null;
      inst.targetHandle = player;
      inst.baseDamage = 7;
      inst.ignoresAttackerPools = true;
    };
    expect(hit("brutal", tick).finalDamage).toBe(hit(undefined, tick).finalDamage);
  });

  it("R-1.20: a hit on anything but the player is unchanged", () => {
    const other = (inst: DamageInstance, player: EntityHandle): void => {
      enemyHit(inst, player);
      inst.sourceHandle = player;
      inst.targetHandle = 0x7ffe as EntityHandle;
    };
    expect(hit("brutal", other).finalDamage).toBe(hit(undefined, other).finalDamage);
  });
});

describe("R-1.20: Swarm on the spawn rate", () => {
  /** An arena that always places, with one 1-point archetype. */
  function worldAt(alive: number, spawnRateMult?: number): SpawnDirectorWorld {
    return {
      runTimeS: 0,
      playerLevel: 1,
      difficultySetting: "normal",
      concurrentEnemiesAlive: alive,
      livePooledEnemies: alive,
      playerX: 0,
      playerZ: 0,
      surface: {
        bounds: { minX: -200, maxX: 200, minZ: -200, maxZ: 200 },
        obstacles: [],
        anchors: [],
      },
      candidates: [{ id: "basic_crawler" as never, spawnCost: 1, unlockAtRunTimeS: 0 }],
      registryHas: () => true,
      ...(spawnRateMult === undefined ? {} : { spawnRateMult }),
    };
  }

  /** The budget one tick accrues at the cap, where nothing is spent (R-11.14 defers). */
  function accrued(spawnRateMult?: number): number {
    const state = createSpawnDirectorState("survival", 0);
    stepSpawnDirector(
      state,
      worldAt(MAX_ENEMIES_ALIVE, spawnRateMult),
      1,
      createRngStreams(3).STREAM_SIM,
      createSpawnDirectorScratch(),
    );
    return state.budget;
  }

  it("R-1.20/R-11.17: the effective rate is 1.5 × the rate with no challenge", () => {
    const plain = accrued();
    expect(plain).toBeGreaterThan(0);
    expect(accrued(1)).toBe(plain);
    expect(accrued(SWARM_SPAWN_MULT)).toBeCloseTo(plain * 1.5, 12);
  });

  it("R-1.20/R-11.14: under Swarm the alive count stops exactly at MAX_ENEMIES_ALIVE", () => {
    const state = createSpawnDirectorState("survival", 0);
    const scratch = createSpawnDirectorScratch();
    const rng = createRngStreams(11).STREAM_SIM;
    let alive = 0;
    for (let tick = 0; tick < 200_000; tick += 1) {
      alive += stepSpawnDirector(state, worldAt(alive, SWARM_SPAWN_MULT), 1, rng, scratch);
      expect(alive).toBeLessThanOrEqual(MAX_ENEMIES_ALIVE);
    }
    expect(alive).toBe(MAX_ENEMIES_ALIVE);
    expect(state.budget).toBe(SPAWN_BUDGET_BACKLOG_MAX);
  });

  it("R-1.20: SpawnSystem hands the run's Swarm factor to the director; the R-11.24 burst is untouched", () => {
    // A deep debt keeps the accumulator from affording a spawn, so each tick's gain is read
    // back whole. The first tick also carries R-11.24's round-start burst.
    const gains = (challengeId?: string): { first: number; second: number } => {
      const { sim } = run("survival", challengeId);
      sim.world.budget.budget = -100;
      REGISTRY.run(sim, sim.world.input, "RUN_ACTIVE");
      const afterFirst = sim.world.budget.budget;
      REGISTRY.run(sim, sim.world.input, "RUN_ACTIVE");
      return { first: afterFirst + 100, second: sim.world.budget.budget - afterFirst };
    };
    const plain = gains();
    const swarm = gains("swarm");
    expect(plain.second).toBeGreaterThan(0);
    expect(swarm.second).toBeCloseTo(plain.second * SWARM_SPAWN_MULT, 9);
    // The burst is the first tick's gain less (about) its rate accrual, and Swarm leaves it
    // alone; the rate's time term moves between the two ticks by less than 1e-5.
    expect(swarm.first - swarm.second).toBeCloseTo(plain.first - plain.second, 4);
    expect(plain.first - plain.second).toBeGreaterThan(1);
    expect(gains("brutal")).toEqual(plain);
  });
});
