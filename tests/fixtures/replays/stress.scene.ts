/**
 * `tests/fixtures/replays/stress.scene` — the `13` §10 stress scene as a headless run, shared by
 * the 10 s smoke, the pool-cycle checks and `tools/perf-sim.mjs`.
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
import { createRunSim } from "@/app/run/create-run-sim";
import { ABILITY_DEFS, abilityDefsById } from "@/content/abilities";
import {
  MAX_ENEMIES_ALIVE,
  MAX_PROJECTILES_ALIVE,
  SPAWN_WEIGHT_ARCHETYPE_IDS,
  spawnWeightFor,
} from "@/content/balance";
import type { AbilityDefId } from "@/core/ids";
import {
  createDamageInstance,
  createSpawnTemplate,
  type HealthStore,
  type ProjectileStore,
} from "@/sim/combat";
import { playerHandleOf } from "@/sim/player";
import { Promotion, SPAWN_MAX_SPAWNS_PER_TICK } from "@/sim/spawn";
import { createPerfCounterChannel, type PerfCounters, type PerfCountersStore } from "@/core/perf";
import { INPUT_BUTTON, type InputFrame } from "@/core/input";
import { stepSimulation, type Sim } from "@/sim";
import { createAbilityInstance, setAbilitySlots } from "@/sim/abilities";
import { publishRenderSnapshot, renderSnapshotState } from "@/sim/snapshot";
import { enemiesAlive } from "@/sim/spawn";
import { abilityZonesFor } from "@/sim/systems/ability-zones";
import { answerOpenLevelUp } from "../../harness/level-up-responder";
import { decodeTape, encodeTape, type InputTape } from "../../harness/tape";
import { immortal } from "../../unit/abilities/ability-harness";

/** `13` §10 Seed. */
export const STRESS_SEED = 1;
/** `13` §10 Duration: the warmup, in ticks (10 s at 60 ticks/s). */
export const STRESS_WARMUP_TICKS = 10 * 60;
/** `13` §10 Duration: the measured window, in ticks (120 s). */
export const STRESS_WINDOW_TICKS = 120 * 60;
/** Frames the checked-in tape holds: warmup plus window. */
export const STRESS_TAPE_TICKS = STRESS_WARMUP_TICKS + STRESS_WINDOW_TICKS;

export const STRESS_TAPE_URL = new URL("./stress.bin", import.meta.url);
export const STRESS_SIDECAR_URL = new URL("./stress.json", import.meta.url);

/** The creature whose ultimate is the build's summon role. */
export const STRESS_CREATURE_ID = "thornback";

/** The role-to-ability mapping of `13` §10 (D-308), written to and checked against the sidecar. */
export const STRESS_ROLE_MAPPING = {
  singleProjectileStarter: { abilityId: "cinder_bolt", level: 5, slot: "active0" },
  fan: { abilityId: "umbral_darts", level: 5, slot: "active1" },
  zone: { abilityId: "stone_eruption", level: 5, slot: "active2" },
  summonAndCreatureUltimate: { abilityId: "verdant_maw", level: 1, slot: "ultimate" },
} as const;

/** Compass moves the synthetic tape cycles through, one per leg. */
const MOVES: readonly (readonly [number, number])[] = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
];
/** Ticks per walking leg. */
const LEG_TICKS = 150;
/** The ultimate is pressed on every multiple of this tick. */
const ULTIMATE_PERIOD_TICKS = 600;

/** The synthetic input frame for `seq`: a pure function of the tick. */
export function syntheticFrame(seq: number): InputFrame {
  const leg = Math.floor(seq / LEG_TICKS);
  const move = MOVES[(leg * 3) % MOVES.length]!;
  const press = seq > 0 && seq % ULTIMATE_PERIOD_TICKS === 0;
  return {
    move: { x: move[0], y: move[1] },
    aimYaw: 0,
    aimPitch: 0,
    buttons: 0,
    pressed: press ? INPUT_BUTTON.ULTIMATE : 0,
    seq,
  };
}

/** Record the synthetic tape and encode it, as the generator that wrote `stress.bin` does. */
export function encodeStressTape(contentVersion: string, expectedHash: bigint): Uint8Array {
  const frames: InputFrame[] = [];
  for (let seq = 0; seq < STRESS_TAPE_TICKS; seq += 1) frames.push(syntheticFrame(seq));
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

/** Which of the scene's load drivers run. Both off is the no-load control. */
export interface StressLoad {
  /** Hold the enemy population at `MAX_ENEMIES_ALIVE` through the production spawn drain. */
  readonly enemies: boolean;
  /** Hold the live projectile count at `MAX_PROJECTILES_ALIVE` through the production store. */
  readonly projectiles: boolean;
}

/** Both drivers on: the stress scene. */
export const STRESS_LOAD_ON: StressLoad = { enemies: true, projectiles: true };
/** Both drivers off: the control that must read near zero. */
export const STRESS_LOAD_OFF: StressLoad = { enemies: false, projectiles: false };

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

/**
 * The `R-11.16` Survival draw as a fixed deck: each archetype appears once per weight point,
 * interleaved by a stride coprime to the deck length, so any window follows the weights.
 */
const ARCHETYPE_DECK: readonly string[] = (() => {
  const ordered: string[] = [];
  for (const id of SPAWN_WEIGHT_ARCHETYPE_IDS) {
    for (let i = 0; i < spawnWeightFor("survival", id); i += 1) ordered.push(id);
  }
  const deck: string[] = new Array<string>(ordered.length);
  for (let i = 0; i < ordered.length; i += 1) deck[(i * 37) % ordered.length] = ordered[i]!;
  return deck;
})();

/** Ring directions the load drivers place spawns on (unit vectors, 32 steps). */
// Literal values, not Math.cos/Math.sin: V8's sin and cos return different bits on arm64 and x64,
// which made the stress scene's state hash differ between platforms from tick 7.
export const RING: readonly (readonly [number, number])[] = [
  [1, 0],
  [0.9807852804032304, 0.19509032201612825],
  [0.9238795325112867, 0.3826834323650898],
  [0.8314696123025452, 0.5555702330196022],
  [0.7071067811865476, 0.7071067811865475],
  [0.5555702330196023, 0.8314696123025452],
  [0.38268343236508984, 0.9238795325112867],
  [0.19509032201612833, 0.9807852804032304],
  [6.123233995736766e-17, 1],
  [-0.1950903220161282, 0.9807852804032304],
  [-0.3826834323650897, 0.9238795325112867],
  [-0.555570233019602, 0.8314696123025453],
  [-0.7071067811865475, 0.7071067811865476],
  [-0.8314696123025453, 0.5555702330196022],
  [-0.9238795325112867, 0.3826834323650899],
  [-0.9807852804032304, 0.1950903220161286],
  [-1, 1.2246467991473532e-16],
  [-0.9807852804032304, -0.19509032201612836],
  [-0.9238795325112868, -0.3826834323650896],
  [-0.8314696123025455, -0.555570233019602],
  [-0.7071067811865477, -0.7071067811865475],
  [-0.5555702330196022, -0.8314696123025452],
  [-0.38268343236509034, -0.9238795325112865],
  [-0.19509032201612866, -0.9807852804032303],
  [-1.8369701987210297e-16, -1],
  [0.1950903220161283, -0.9807852804032304],
  [0.38268343236509, -0.9238795325112866],
  [0.5555702330196018, -0.8314696123025455],
  [0.7071067811865474, -0.7071067811865477],
  [0.8314696123025452, -0.5555702330196022],
  [0.9238795325112865, -0.3826834323650904],
  [0.9807852804032303, -0.19509032201612872],
];

/** Enemy spawns the driver may append in one tick. */
const ENEMY_TOPUP_PER_TICK = 4;
/** Projectile spawns the driver may attempt in one tick. */
const PROJECTILE_TOPUP_PER_TICK = 24;
/** Projectile lifetime (ticks) and speed (m/s) the driver uses. */
const PROJECTILE_LIFETIME_TICKS = 90;
const PROJECTILE_SPEED_MPS = 18;
/** Arena half-extent the driver keeps enemy spawns inside (`R-2.3`, with a margin). */
const SPAWN_LIMIT_M = 66;

/**
 * Append enemy requests to the spawn buffer the production drain realises next tick, up to the
 * cap. The Survival director alone holds a few enemies alive against an auto-firing player, so
 * the scene's population comes from this driver; the drain, the stores and the cap are
 * production's. `serial` is the scene's own spawn counter.
 */
function topUpEnemies(sim: Sim, serial: { n: number }): void {
  const requests = sim.world.spawnRequests;
  const px = sim.world.progression.playerX;
  const pz = sim.world.progression.playerZ;
  const alive = enemiesAlive(sim.world as never);
  for (let added = 0; added < ENEMY_TOPUP_PER_TICK; added += 1) {
    if (alive + requests.count >= MAX_ENEMIES_ALIVE) return;
    if (requests.count >= SPAWN_MAX_SPAWNS_PER_TICK) return;
    const n = serial.n;
    serial.n += 1;
    const dir = RING[(n * 7) % RING.length]!;
    const radius = 22 + (n % 5) * 4;
    const i = requests.count;
    requests.archetypeIds[i] = ARCHETYPE_DECK[n % ARCHETYPE_DECK.length] as never;
    requests.xs[i] = Math.max(-SPAWN_LIMIT_M, Math.min(SPAWN_LIMIT_M, px + dir[0] * radius));
    requests.ys[i] = 0;
    requests.zs[i] = Math.max(-SPAWN_LIMIT_M, Math.min(SPAWN_LIMIT_M, pz + dir[1] * radius));
    requests.costs[i] = 1;
    requests.promotions[i] = Promotion.None;
    requests.usedAnchor[i] = false;
    requests.ds[i] = 1;
    requests.count = i + 1;
  }
}

/** Spawn player projectiles outward from the player until the store holds its cap. */
function topUpProjectiles(sim: Sim, template: ReturnType<typeof createSpawnTemplate>): void {
  const store = sim.world.stores.byName.get("Projectile") as unknown as ProjectileStore;
  const owner = playerHandleOf(sim.world);
  if (owner === undefined) return;
  const t = template;
  t.ownerHandle = owner;
  t.ownerFaction = "player";
  t.behaviorKind = "straight";
  t.lifetimeTicks = PROJECTILE_LIFETIME_TICKS;
  t.damage.baseDamage = 4;
  t.position.x = sim.world.progression.playerX;
  t.position.y = 1;
  t.position.z = sim.world.progression.playerZ;
  for (let k = 0; k < PROJECTILE_TOPUP_PER_TICK; k += 1) {
    if (store.liveCount >= MAX_PROJECTILES_ALIVE) return;
    const dir = RING[(sim.world.tick + k * 5) % RING.length]!;
    t.velocity.x = dir[0] * PROJECTILE_SPEED_MPS;
    t.velocity.z = dir[1] * PROJECTILE_SPEED_MPS;
    store.spawn(t);
  }
}

/** Build the stress scene's sim: the run, the role-mapped loadout, the profiler channel. */
export function buildStressScene(load: StressLoad = STRESS_LOAD_ON): StressScene {
  const sim = createRunSim({
    runSeed: STRESS_SEED,
    mode: "survival",
    creatureId: STRESS_CREATURE_ID,
    difficulty: "Normal",
  });
  const byId = abilityDefsById(ABILITY_DEFS);
  const def = (id: string) => {
    const found = byId.get(id as never);
    if (found === undefined) throw new Error(`stress scene: no ability "${id}"`);
    return found;
  };
  const m = STRESS_ROLE_MAPPING;
  setAbilitySlots(sim.world, {
    active: [
      createAbilityInstance(
        def(m.singleProjectileStarter.abilityId),
        0,
        m.singleProjectileStarter.level,
      ),
      createAbilityInstance(def(m.fan.abilityId), 1, m.fan.level),
      createAbilityInstance(def(m.zone.abilityId), 2, m.zone.level),
      null,
    ],
    passive: [],
    ultimate: createAbilityInstance(def(m.summonAndCreatureUltimate.abilityId), -2, 1),
  });
  immortal(sim);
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
  return {
    sim,
    store: channel.store,
    load,
    serial: { n: 0 },
    template: createSpawnTemplate(),
    damage,
  };
}

/** Run the scene's load drivers for the coming tick (outside the sim's own step). */
export function driveLoad(scene: StressScene): void {
  if (scene.load.enemies) topUpEnemies(scene.sim, scene.serial);
  if (scene.load.projectiles) topUpProjectiles(scene.sim, scene.template);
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
  answerOpenLevelUp(scene.sim);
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
