/**
 * `app/run/stress-scene` — the `13` §10 stress scene's definition, shared by the headless
 * fixture (`tests/fixtures/replays/stress.scene`) and the page's `?scene=stress` entry (D-557).
 *
 * What it defines: Survival on the verdant arena with `STRESS_SEED`, the player's loadout chosen
 * by role (`stress.json` records the mapping; the content has no `fireball`, D-308), the player
 * held at a huge health pool so the scene outlives its window, a synthetic input that walks and
 * presses the ultimate on a fixed schedule, and two load drivers that hold the enemy and
 * projectile populations at their caps through the production spawn drain and projectile store.
 *
 * Determinism: no clock and no unseeded randomness; the input is a pure function of the tick and
 * the drivers are pure functions of the world.
 */

import { ABILITY_DEFS, abilityDefsById } from "@/content/abilities";
import {
  MAX_ENEMIES_ALIVE,
  MAX_PROJECTILES_ALIVE,
  SPAWN_WEIGHT_ARCHETYPE_IDS,
  spawnWeightFor,
} from "@/content/balance";
import type { EventSink, RunSetup } from "@/core/contracts";
import { INPUT_BUTTON, type InputFrame } from "@/core/input";
import type { Sim } from "@/sim";
import { casterHandleFor, createAbilityInstance, setAbilitySlots } from "@/sim/abilities";
import { createSpawnTemplate, type HealthStore, type ProjectileStore } from "@/sim/combat";
import { deliverLevelUpSelection } from "@/sim/progression";
import { playerHandleOf } from "@/sim/player";
import { enemiesAlive, Promotion, SPAWN_MAX_SPAWNS_PER_TICK } from "@/sim/spawn";
import { createRunSim } from "./create-run-sim";
import type { RunScenario } from "./run-driver";

/** `13` §10 Seed. */
export const STRESS_SEED = 1;

/** The creature whose ultimate is the build's summon role. */
export const STRESS_CREATURE_ID = "thornback";

/** The hub setup the scene runs as: Survival, as `13` §10 names it. */
export const STRESS_SETUP: RunSetup = {
  mode: "survival",
  creatureId: STRESS_CREATURE_ID,
  difficulty: "Normal",
};

/** The role-to-ability mapping of `13` §10 (D-308), written to and checked against the sidecar. */
export const STRESS_ROLE_MAPPING = {
  singleProjectileStarter: { abilityId: "cinder_bolt", level: 5, slot: "active0" },
  fan: { abilityId: "umbral_darts", level: 5, slot: "active1" },
  zone: { abilityId: "stone_eruption", level: 5, slot: "active2" },
  summonAndCreatureUltimate: { abilityId: "verdant_maw", level: 1, slot: "ultimate" },
} as const;

/** Compass moves the synthetic input cycles through, one per leg. */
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
/** Ticks per walking leg (`13` §10 rule SS-10.1). */
const LEG_TICKS = 150;
/** The ultimate is pressed on every multiple of this tick (SS-10.2). */
const ULTIMATE_PERIOD_TICKS = 600;

/** The one frame {@link syntheticFrame} fills in place: no allocation on the tick path. */
const FRAME = {
  move: { x: 0, y: 0 },
  aimYaw: 0,
  aimPitch: 0,
  buttons: 0,
  pressed: 0,
  seq: 0,
};

/**
 * The synthetic input frame for `seq`: a pure function of the tick. The returned object is
 * reused and valid until the next call; the sim reads it within the tick it is given.
 */
export function syntheticFrame(seq: number): InputFrame {
  const leg = Math.floor(seq / LEG_TICKS);
  const move = MOVES[(leg * 3) % MOVES.length]!;
  FRAME.move.x = move[0];
  FRAME.move.y = move[1];
  FRAME.pressed = seq > 0 && seq % ULTIMATE_PERIOD_TICKS === 0 ? INPUT_BUTTON.ULTIMATE : 0;
  FRAME.seq = seq;
  return FRAME;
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

/** Enemy spawns the driver may append in one tick (SS-10.3). */
const ENEMY_TOPUP_PER_TICK = 4;
/** Projectile spawns the driver may attempt in one tick (SS-10.4). */
const PROJECTILE_TOPUP_PER_TICK = 24;
/** Projectile lifetime in ticks (SS-10.5), speed in m/s (SS-10.6) and base damage (SS-10.7). */
const PROJECTILE_LIFETIME_TICKS = 90;
const PROJECTILE_SPEED_MPS = 18;
const PROJECTILE_DAMAGE = 4;
/** Arena half-extent the driver keeps enemy spawns inside (SS-10.8; `R-2.3` with a margin). */
const SPAWN_LIMIT_M = 66;
/** Spawn ring: the nearest radius (SS-10.9), the step between radii (SS-10.10), how many (SS-10.11). */
const SPAWN_RING_BASE_M = 22;
const SPAWN_RING_STEP_M = 4;
const SPAWN_RING_STEPS = 5;
/** The player's health pool, held so the scene outlives its window (SS-10.12). */
export const STRESS_PLAYER_HEALTH = 1e12;

/** What the load drivers carry between ticks: the spawn counter and the reused projectile record. */
export interface StressDriverState {
  readonly serial: { n: number };
  readonly template: ReturnType<typeof createSpawnTemplate>;
}

/** Fresh driver state for one scene. */
export function createStressDriverState(): StressDriverState {
  return { serial: { n: 0 }, template: createSpawnTemplate() };
}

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
    const radius = SPAWN_RING_BASE_M + (n % SPAWN_RING_STEPS) * SPAWN_RING_STEP_M;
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
  t.damage.baseDamage = PROJECTILE_DAMAGE;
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

/** Run the load drivers for the coming tick (outside the sim's own step). */
export function driveStressLoad(sim: Sim, state: StressDriverState, load: StressLoad): void {
  if (load.enemies) topUpEnemies(sim, state.serial);
  if (load.projectiles) topUpProjectiles(sim, state.template);
}

/**
 * Build the scene's sim: the run for {@link STRESS_SEED}, the role-mapped loadout, and the player
 * held at a huge health pool so the scene outlives its window (the sim's own state, not an
 * overlay).
 */
export function createStressSim(events?: EventSink): Sim {
  const sim = createRunSim({ ...STRESS_SETUP, runSeed: STRESS_SEED }, undefined, events);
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
  const caster = casterHandleFor(sim);
  if (caster === null) throw new Error("stress scene: no player entity");
  const health = sim.world.stores.byName.get("Health") as unknown as HealthStore;
  const record = health.recordFor(caster);
  record.maxHealth = STRESS_PLAYER_HEALTH;
  record.health = STRESS_PLAYER_HEALTH;
  return sim;
}

/**
 * Answer the level-up screen the last tick opened with `R-9.10`'s skip, standing in for the
 * level-up UI: one fixed choice, no upgrade applied, so the scene's combat stays the loadout's.
 */
export function skipOpenLevelUp(sim: Sim): void {
  const run = sim.world.progression;
  if (run.levelUpState === "LU_PRESENT") deliverLevelUpSelection(run, { kind: "skip" });
}

/** Whether the page asks for the stress scene: `?scene=stress`. */
export function stressSceneRequested(search: string): boolean {
  return new URLSearchParams(search).get("scene") === "stress";
}

/** The run driver's scenario for the stress scene: its sim, its input and its per-tick work. */
export function createStressScenario(): RunScenario {
  let state = createStressDriverState();
  return {
    // Every build starts the drivers afresh, so a Retry replays the same scene.
    buildSim: (events) => {
      state = createStressDriverState();
      return createStressSim(events);
    },
    beforeTick: (sim) => driveStressLoad(sim, state, STRESS_LOAD_ON),
    inputAt: syntheticFrame,
    afterTick: skipOpenLevelUp,
  };
}
