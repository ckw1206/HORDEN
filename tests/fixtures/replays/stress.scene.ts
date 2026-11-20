/**
 * `tests/fixtures/replays/stress.scene` — the `13` §10 stress scene as a headless run, shared by
 * the 10 s smoke, the pool-cycle checks and `tools/perf-sim.mjs`. The scene's definition (the
 * loadout, the synthetic input and the load drivers) is `src/app/run/stress-scene`, which the
 * page's `?scene=stress` entry runs too (D-557); this file adds the tape, the counters and the
 * headless stepping.
 *
 * What it builds: Survival on the verdant arena, `runSeed = 1`, the player's loadout chosen by
 * role (`stress.json` records the mapping; the content has no `fireball`), the player held at
 * a huge health pool so the run outlives the 130 s scene, and a checked-in synthetic input tape
 * (`stress.bin`) that walks and presses the ultimate on a fixed schedule.
 *
 * Counters are read through a profiler channel installed on the sim: `publishRenderSnapshot`
 * refreshes it from live store state exactly as the app does, and the read side stays here
 * (`13` §11.4). {@link sampleLoad} takes every reading in one call so the load and the counters
 * belong to one sample.
 *
 * Determinism: no clock and no unseeded randomness; the tape is a pure function of the tick.
 */

import { readFileSync } from "node:fs";
import {
  createStressDriverState,
  createStressSim,
  driveStressLoad,
  skipOpenLevelUp,
  STRESS_CREATURE_ID,
  STRESS_LOAD_OFF,
  STRESS_LOAD_ON,
  STRESS_ROLE_MAPPING,
  STRESS_SEED,
  syntheticFrame,
  RING,
  type StressLoad,
} from "@/app/run/stress-scene";
import { createDamageInstance, type createSpawnTemplate, type HealthStore } from "@/sim/combat";
import { playerHandleOf } from "@/sim/player";
import type { AbilityDefId } from "@/core/ids";
import { createPerfCounterChannel, type PerfCounters, type PerfCountersStore } from "@/core/perf";
import { stepSimulation, type Sim } from "@/sim";
import { publishRenderSnapshot, renderSnapshotState } from "@/sim/snapshot";
import { enemiesAlive } from "@/sim/spawn";
import { abilityZonesFor } from "@/sim/systems/ability-zones";
import { decodeTape, encodeTape, type InputTape } from "../../harness/tape";
import type { InputFrame } from "@/core/input";

// The scene's definition is one module the page's `?scene=stress` entry also imports (D-557).
export {
  STRESS_CREATURE_ID,
  STRESS_LOAD_OFF,
  STRESS_LOAD_ON,
  STRESS_ROLE_MAPPING,
  STRESS_SEED,
  syntheticFrame,
  RING,
  type StressLoad,
};

/** `13` §10 Duration: the warmup, in ticks (10 s at 60 ticks/s). */
export const STRESS_WARMUP_TICKS = 10 * 60;
/** `13` §10 Duration: the measured window, in ticks (120 s). */
export const STRESS_WINDOW_TICKS = 120 * 60;
/** Frames the checked-in tape holds: warmup plus window. */
export const STRESS_TAPE_TICKS = STRESS_WARMUP_TICKS + STRESS_WINDOW_TICKS;

export const STRESS_TAPE_URL = new URL("./stress.bin", import.meta.url);
export const STRESS_SIDECAR_URL = new URL("./stress.json", import.meta.url);

/** Record the synthetic tape and encode it, as the generator that wrote `stress.bin` does. */
export function encodeStressTape(contentVersion: string, expectedHash: bigint): Uint8Array {
  const frames: InputFrame[] = [];
  // `syntheticFrame` reuses one object, so each recorded frame is a copy.
  for (let seq = 0; seq < STRESS_TAPE_TICKS; seq += 1) {
    frames.push(structuredClone(syntheticFrame(seq)));
  }
  return encodeTape(
    { runSeed: STRESS_SEED, contentVersion, expectedHash },
    { frames, at: (seq) => frames[Math.min(seq, frames.length - 1)]! },
  );
}

/** Load the checked-in tape. Frames index by tick directly. */
export function loadStressTape(): {
  tape: InputTape;
  header: { runSeed: number; contentVersion: string; expectedHash: bigint };
} {
  const decoded = decodeTape(new Uint8Array(readFileSync(STRESS_TAPE_URL)));
  const frames = decoded.tape.frames;
  return {
    header: decoded.header,
    tape: { frames, at: (seq) => frames[Math.min(seq, frames.length - 1)]! },
  };
}

/** The scene's sim, the read side of its profiler channel and its load drivers. */
export interface StressScene {
  readonly sim: Sim;
  readonly store: PerfCountersStore;
  load: StressLoad;
  readonly serial: { n: number };
  /** Damage instances queued so far, and the deepest the damage queue got. */
  readonly damage: { enqueued: number; peakQueued: number };
  readonly template: ReturnType<typeof createSpawnTemplate>;
}

/** Build the stress scene's sim: the run, the role-mapped loadout, the profiler channel. */
export function buildStressScene(load: StressLoad = STRESS_LOAD_ON): StressScene {
  const sim = createStressSim();
  // `Sim.perf` is the write-only sink; swapping in a channel whose read side this file holds
  // lets the scene read what `publishRenderSnapshot` writes.
  const channel = createPerfCounterChannel();
  (sim as { perf: unknown }).perf = channel.sink;
  // A counting wrapper on the damage queue's enqueue: how many instances were queued, and the
  // deepest the queue got inside a tick (the queue is drained empty before a sample).
  const damage = { enqueued: 0, peakQueued: 0 };
  const queue = sim.world.queues.damage;
  const enqueue = queue.enqueue.bind(queue);
  queue.enqueue = (instance) => {
    enqueue(instance);
    damage.enqueued += 1;
    if (queue.length > damage.peakQueued) damage.peakQueued = queue.length;
  };
  const driver = createStressDriverState();
  return {
    sim,
    store: channel.store,
    load,
    serial: driver.serial,
    template: driver.template,
    damage,
  };
}

/** Run the scene's load drivers for the coming tick (outside the sim's own step). */
export function driveLoad(scene: StressScene): void {
  driveStressLoad(scene.sim, scene, scene.load);
}

/**
 * Queue a lethal hit on every live non-player entity with a health row, through the damage queue
 * `DamageSystem` drains, so the wave ends by the production death and cleanup path. Returns how
 * many were hit.
 */
export function killAllEnemies(scene: StressScene): number {
  const { world } = scene.sim;
  const player = playerHandleOf(world);
  const health = world.stores.byName.get("Health") as unknown as HealthStore;
  let hit = 0;
  health.forEachAscending((handle) => {
    if (handle === player) return;
    const instance = createDamageInstance();
    instance.sourceHandle = player ?? null;
    instance.targetHandle = handle;
    instance.abilityId = "stress_wave_end" as AbilityDefId;
    instance.element = "Physical";
    instance.baseDamage = 1e9;
    instance.pctPool = 1;
    instance.tick = world.tick;
    instance.seq = world.queues.damage.length;
    world.queues.damage.enqueue(instance);
    hit += 1;
  });
  return hit;
}

/** The sim's own tick on the tape's frame; the only part `tools/perf-sim.mjs` times. */
export function stepSimOnly(scene: StressScene, tape: InputTape): void {
  stepSimulation(scene.sim, 1, tape.at(scene.sim.world.tick));
}

/** Answer any level-up the last tick opened, standing in for the level-up UI. */
export function settleLevelUp(scene: StressScene): void {
  skipOpenLevelUp(scene.sim);
}

/** One whole scene tick: the load drivers, the sim's tick, the level-up answer. */
export function stepStress(scene: StressScene, tape: InputTape): void {
  driveLoad(scene);
  stepSimOnly(scene, tape);
  settleLevelUp(scene);
}

/** One sample: the load and every counter, read in one call. */
export interface LoadSample {
  readonly tick: number;
  readonly enemies: number;
  readonly projectiles: number;
  readonly zones: number;
  readonly projectileDropped: number;
  readonly zoneDropped: number;
  readonly orbs: number;
  readonly orbDropped: number;
  readonly snapshotGrowthEvents: number;
  /** The profiler channel, refreshed by `publishRenderSnapshot` in this same call. */
  readonly counters: Readonly<PerfCounters>;
}

type ProjectileReader = { liveCount: number; droppedSpawnCount: number };

/** Take one {@link LoadSample}: refresh the channel, then read the stores and the channel together. */
export function sampleLoad(scene: StressScene): LoadSample {
  const { sim } = scene;
  publishRenderSnapshot(sim, 0);
  const projectiles = sim.world.stores.byName.get("Projectile") as unknown as ProjectileReader;
  const zones = abilityZonesFor(sim);
  return {
    tick: sim.world.tick,
    enemies: enemiesAlive(sim.world as never),
    projectiles: projectiles.liveCount,
    zones: zones.liveCount,
    projectileDropped: projectiles.droppedSpawnCount,
    zoneDropped: zones.droppedSpawnCount,
    orbs: sim.world.progression.orbPool.pool.liveCount,
    orbDropped: sim.world.progression.orbPool.droppedAtCapacity,
    snapshotGrowthEvents: renderSnapshotState(sim).growthEvents,
    counters: scene.store.snapshot(),
  };
}
