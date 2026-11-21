/**
 * The 10 s stress smoke (`13` §10, §12 A9-A11; `14` §9; D-308): the checked-in stress tape drives
 * the headless scene to the enemy cap and a projectile load, and the sim's counters are read in
 * the same sample as that load.
 *
 * What it proves:
 * - the tape and its sidecar match the generator and the role mapping (D-308);
 * - in one sample, the enemy count is at `MAX_ENEMIES_ALIVE` (`R-11.14`), the projectile count is
 *   at the `13` §10 load, the profiler channel agrees with the stores, `poolGrowthEvents` is zero
 *   (A10), the overflow counters are non-negative (A11) and the damage queue stays inside the
 *   damage-instance pool capacity so no instance would be dropped or grown (A10, A11);
 * - the render-snapshot buffers do not grow after the warmup (an allocation indicator; A9 itself is
 *   asserted at the primitive by the allocation-guard tests, `13` §6.3, not here);
 * - vacuity: with a load driver off, the load predicate fails; the counter read path shows a
 *   non-zero value when one is written and when the projectile cap is overrun.
 *
 * The 120 s window and its timing are `tools/perf-sim.mjs`.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAX_ENEMIES_ALIVE, MAX_PROJECTILES_ALIVE } from "@/content/balance";
import { createPerfCounterChannel } from "@/core/perf";
import { stateHash } from "@/sim/hash/state-hash";
import { POOL_CAPACITIES } from "@/sim/ecs/pools";
import type { ProjectileStore } from "@/sim/combat";
import { playerHandleOf } from "@/sim/player";
import { createSpawnTemplate } from "@/sim/combat";
import {
  STRESS_LOAD_OFF,
  STRESS_LOAD_ON,
  STRESS_ROLE_MAPPING,
  STRESS_SEED,
  STRESS_SIDECAR_URL,
  STRESS_TAPE_TICKS,
  STRESS_TAPE_URL,
  buildStressScene,
  encodeStressTape,
  loadStressTape,
  sampleLoad,
  stepStress,
  type LoadSample,
  type StressLoad,
} from "../fixtures/replays/stress.scene";

/** The 10 s smoke, in ticks. */
const SMOKE_TICKS = 10 * 60;
/** Ticks between samples. */
const SAMPLE_EVERY = 30;
/** `13` §10 Projectile load: at least this many live on average (the scene holds the cap). */
const PROJECTILE_LOAD_MIN = 600;

interface SmokeRun {
  readonly samples: readonly LoadSample[];
  readonly peakDamageQueued: number;
  readonly damageEnqueued: number;
}

/** Run the smoke tape with `load`, sampling every {@link SAMPLE_EVERY} ticks from tick 300. */
function runSmoke(load: StressLoad): SmokeRun {
  const { tape } = loadStressTape();
  const scene = buildStressScene(load);
  const samples: LoadSample[] = [];
  for (let i = 1; i <= SMOKE_TICKS; i += 1) {
    stepStress(scene, tape);
    if (i >= 300 && i % SAMPLE_EVERY === 0) samples.push(sampleLoad(scene));
  }
  return {
    samples,
    peakDamageQueued: scene.damage.peakQueued,
    damageEnqueued: scene.damage.enqueued,
  };
}

/** Whether one sample is under stress load: the enemy cap reached and the projectile load held. */
function underLoad(s: LoadSample): boolean {
  return s.enemies >= MAX_ENEMIES_ALIVE && s.projectiles >= PROJECTILE_LOAD_MIN;
}

describe("stress tape fixture (13 §10, D-308)", () => {
  it("is the generator's output for the recorded seed, tick count and content version", () => {
    const bytes = new Uint8Array(readFileSync(STRESS_TAPE_URL));
    const { header, tape } = loadStressTape();
    expect(header.runSeed).toBe(STRESS_SEED);
    expect(tape.frames.length).toBe(STRESS_TAPE_TICKS);
    expect(encodeStressTape(header.contentVersion, header.expectedHash)).toEqual(bytes);
  });

  it("records the ability-by-role mapping in its sidecar and every ability exists", () => {
    const sidecar = JSON.parse(readFileSync(STRESS_SIDECAR_URL, "utf8")) as {
      roleMapping: unknown;
      runSeed: number;
    };
    expect(sidecar.runSeed).toBe(STRESS_SEED);
    expect(sidecar.roleMapping).toEqual(STRESS_ROLE_MAPPING);
    const scene = buildStressScene(STRESS_LOAD_OFF);
    const slots = scene.sim.world.slots!;
    expect(slots.active[0]!.defId).toBe(STRESS_ROLE_MAPPING.singleProjectileStarter.abilityId);
    expect(slots.active[0]!.level).toBe(STRESS_ROLE_MAPPING.singleProjectileStarter.level);
    expect(slots.active[1]!.defId).toBe(STRESS_ROLE_MAPPING.fan.abilityId);
    expect(slots.active[2]!.defId).toBe(STRESS_ROLE_MAPPING.zone.abilityId);
    expect(slots.ultimate!.defId).toBe(STRESS_ROLE_MAPPING.summonAndCreatureUltimate.abilityId);
  });
});

/**
 * The scene's state hash after {@link SMOKE_TICKS} ticks and its enemy and projectile counts at
 * that tick. Any change to the scene's parameters (`13` §10 SS-10.1 to SS-10.12) or to the sim
 * moves them. A deliberate change re-records them here.
 */
const PINNED = { hash: 10996216974116908212n, enemies: 250, projectiles: 882 };

describe("the stress scene is pinned (13 §10 SS-10.*, R-16.5)", () => {
  it("reaches a recorded state hash and population at tick 600", () => {
    const { tape } = loadStressTape();
    const scene = buildStressScene(STRESS_LOAD_ON);
    for (let i = 0; i < SMOKE_TICKS; i += 1) stepStress(scene, tape);
    const at = sampleLoad(scene);
    expect({
      hash: stateHash(scene.sim.world),
      enemies: at.enemies,
      projectiles: at.projectiles,
    }).toEqual(PINNED);
  });
});

describe("10 s stress smoke (13 §12 A10, A11)", { timeout: 120_000 }, () => {
  const stress = runSmoke(STRESS_LOAD_ON);

  it("reaches the enemy cap and the projectile load, and holds them (R-11.14)", () => {
    const loaded = stress.samples.filter(underLoad);
    expect(loaded.length).toBeGreaterThan(0);
    expect(Math.max(...stress.samples.map((s) => s.enemies))).toBe(MAX_ENEMIES_ALIVE);
    // Held: every sample in the second half is near the cap, not a single spike.
    const late = stress.samples.slice(Math.floor(stress.samples.length / 2));
    for (const s of late) expect(s.enemies).toBeGreaterThanOrEqual(MAX_ENEMIES_ALIVE * 0.9);
    for (const s of late) expect(s.projectiles).toBeGreaterThanOrEqual(PROJECTILE_LOAD_MIN);
  });

  it("reads the counters in the same sample as the load (A10, A11)", () => {
    const loaded = stress.samples.filter(underLoad);
    expect(loaded.length).toBeGreaterThan(0);
    for (const s of loaded) {
      // The profiler channel was refreshed in this sample and agrees with the stores.
      expect(s.counters.activeProjectiles).toBe(s.projectiles);
      expect(s.counters.activeEntities).toBeGreaterThanOrEqual(s.enemies);
      expect(s.counters.projectileDroppedSpawns).toBe(s.projectileDropped);
      // A10: no pool grew.
      expect(s.counters.poolGrowthEvents).toBe(0);
      // A11: overflow counters are reported and non-negative.
      expect(s.projectileDropped).toBeGreaterThanOrEqual(0);
      expect(s.zoneDropped).toBeGreaterThanOrEqual(0);
      expect(s.counters.projectileDroppedSpawns).toBeGreaterThanOrEqual(0);
      // The projectile pool is held at its cap, not past it.
      expect(s.projectiles).toBeLessThanOrEqual(MAX_PROJECTILES_ALIVE);
    }
  });

  it("keeps the damage queue inside the damage-instance pool, so none is dropped or grown (A10, A11)", () => {
    expect(stress.damageEnqueued).toBeGreaterThan(0);
    expect(stress.peakDamageQueued).toBeGreaterThan(0);
    expect(stress.peakDamageQueued).toBeLessThanOrEqual(POOL_CAPACITIES.damageInstance);
  });

  it("does not grow the render-snapshot buffers after the warmup (allocation indicator)", () => {
    const first = stress.samples[0]!.snapshotGrowthEvents;
    for (const s of stress.samples) expect(s.snapshotGrowthEvents).toBe(first);
  });
});

describe("stress smoke vacuity controls", { timeout: 120_000 }, () => {
  it("a run with the enemy driver off does not reach the cap and fails the load predicate", () => {
    const run = runSmoke({ enemies: false, projectiles: true });
    expect(Math.max(...run.samples.map((s) => s.enemies))).toBeLessThan(MAX_ENEMIES_ALIVE / 2);
    expect(run.samples.some(underLoad)).toBe(false);
  });

  it("a run with the projectile driver off does not hold the projectile load", () => {
    const run = runSmoke({ enemies: true, projectiles: false });
    expect(Math.max(...run.samples.map((s) => s.projectiles))).toBeLessThan(PROJECTILE_LOAD_MIN);
    expect(run.samples.some(underLoad)).toBe(false);
  });

  it("a no-load run reads near zero in every counter", () => {
    const run = runSmoke(STRESS_LOAD_OFF);
    for (const s of run.samples) {
      expect(s.enemies).toBeLessThan(MAX_ENEMIES_ALIVE / 10);
      expect(s.projectiles).toBeLessThan(MAX_PROJECTILES_ALIVE / 10);
      expect(s.counters.activeProjectiles).toBe(s.projectiles);
      expect(s.counters.poolGrowthEvents).toBe(0);
      expect(s.projectileDropped).toBe(0);
    }
    expect(run.samples.some(underLoad)).toBe(false);
  });

  it("the counter read path shows a non-zero A10 value when one is written", () => {
    const channel = createPerfCounterChannel();
    channel.sink.setPoolGrowthEvents(1);
    expect(channel.store.snapshot().poolGrowthEvents).toBe(1);
  });

  it("the overflow counters read non-zero when the projectile cap is overrun", () => {
    const scene = buildStressScene(STRESS_LOAD_OFF);
    const store = scene.sim.world.stores.byName.get("Projectile") as unknown as ProjectileStore;
    const owner = playerHandleOf(scene.sim.world)!;
    const spec = createSpawnTemplate();
    spec.ownerHandle = owner;
    spec.lifetimeTicks = 600;
    for (let i = 0; i < MAX_PROJECTILES_ALIVE + 5; i += 1) store.spawn(spec);
    const s = sampleLoad(scene);
    expect(s.projectiles).toBe(MAX_PROJECTILES_ALIVE);
    expect(s.projectileDropped).toBe(5);
    expect(s.counters.projectileDroppedSpawns).toBe(5);
  });
});
