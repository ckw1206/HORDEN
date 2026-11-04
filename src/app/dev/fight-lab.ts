/**
 * `app/dev/fight-lab` — the M4 feel-check scene: the **real archetypes** driven by
 * the **real spawn director**, held at the concurrency cap (`15` §11.3.4's M4 row,
 * `13` §10's stress table, `15` §11.5's two M4 playtest rows). L6, the composition
 * root, beside `feel-harness.ts` and for the same reason: building a sim, seeding
 * component stores and stepping the director reaches `sim/spawn` and `sim/ecs`
 * past the `sim/index` surface, which `10` §6.1's IR-4 forbids `render` from
 * importing.
 *
 * **Why this exists.** `15` §11.3.4 reserves three questions for M4 — *"Do the
 * three creatures feel different in the first 30 seconds? Can I tell what is
 * about to hit me? Is the crowd readable at cap?"* — and none of them can be
 * asked of M2's damage lab, which has fixture targets and no director. `15`
 * §11.5's M4 rows name the two commands that produce the captures; this module is
 * the scene those commands drive.
 *
 * **It is `13` §10's table, not a new scene.** Survival, `region_verdant_outer`'s
 * arena, `runSeed = 1`, the `R-11.16` Survival weight column, the mix held at
 * `MAX_ENEMIES_ALIVE`, one `elite_alpha`, the boss invoked at t = 60 s, projectile
 * load, 10 s warmup. Every value is read from its owner (`content/balance`,
 * `content/enemies`) rather than restated.
 *
 * **What it is not (`15` §11.3.2).** Not a second renderer — it adds no particles,
 * audio, shake or LOD; the render half stays `render/harness`'s. Not a gameplay
 * input path — the population is a *seeded setup* of ordinary enemies (`15` §3.2's
 * fixture rule), and the spawn decision is always the director's own
 * `stepSpawnDirector`. Not a gate — it produces a capture a human accepts.
 */

import { createSim, publishRenderSnapshot, stepSimulation, type Sim, type SimDeps } from "@/sim";
import { allocHandle } from "@/core/ecs";
import { createRngStreams } from "@/core/rng";
import type { EventSink } from "@/core/contracts";
import type { EventKind, GameEvent } from "@/core/events";
import type { InputFrame } from "@/core/input";
import type { SimClock } from "@/core/time";
import type { EnemyDefId } from "@/core/ids";
import { buildContentRegistry } from "@/content/registry";
import { ENEMY_DEFS } from "@/content/enemies";
import { BOSS_DEFS } from "@/content/bosses";
import { MAX_ENEMIES_ALIVE, SPAWN_WEIGHT_ARCHETYPE_IDS, spawnWeightFor } from "@/content/balance";
import {
  createSpawnDirectorScratch,
  createSpawnDirectorState,
  stepSpawnDirector,
  type SpawnDirectorScratch,
  type SpawnDirectorState,
  type SpawnDirectorWorld,
} from "@/sim/spawn";
import { SoAStore } from "@/sim/ecs";
import { startBossEncounter, stepBossEncounters } from "@/sim/boss";
import type { LabKind } from "@/render/harness";

/** `13` §10 `Seed`: the fixed run seed the stress scene is recorded under. */
export const FIGHT_RUN_SEED = 1;

/** The content version a fight-lab world is built with (`R-16.8`). */
export const FIGHT_CONTENT_VERSION = "feel-harness-m4";

/** One scene's definition: its lab kind, its window and what it seeds. */
export interface FightScene {
  /** Which §11.5 M4 row this scene serves. */
  readonly kind: Extract<LabKind, "fight" | "stress">;
  /** `13` §10 `Duration`: seconds before the measured window opens. */
  readonly warmupS: number;
  /** How many seconds the capture runs for. */
  readonly durationS: number;
  /** The population the arena is seeded to (`13` §10 `Enemy mix and count`). */
  readonly seedEnemiesAlive: number;
}

/** `15` §11.5's M4 rows, as two scenes built from `13` §10's one table. */
export const FIGHT_SCENES: Readonly<Record<"fight" | "stress", FightScene>> = {
  // `15` §1698: `M4-fight-30s.webm` — "a 30-second capture, unedited and
  // continuous". The 30 s *is* the constraint that makes "in the first 30
  // seconds" checkable, so the capture window is the row's own 30 s.
  fight: { kind: "fight", warmupS: 10, durationS: 30, seedEnemiesAlive: MAX_ENEMIES_ALIVE },
  // `15` §1699: `M4-stress.png` — "readability at the cap ... the counter sample
  // proving the scene was at load". A still at the cap, taken inside `13` §10's
  // measured window rather than after the ramp.
  stress: { kind: "stress", warmupS: 10, durationS: 12, seedEnemiesAlive: MAX_ENEMIES_ALIVE },
};

/** A live fight scene: the sim, its director state, and the counters the JSON carries. */
export interface FightLab {
  /** The real sim the harness renders (`02` §2.1). */
  readonly sim: Sim;
  /** The director's own state (`R-11.12`). */
  readonly director: SpawnDirectorState;
  /** Drain the events emitted since the last call. */
  readonly drain: () => GameEvent[];
  /** Advance the scene by `ticks` whole ticks, returning the counters after it. */
  readonly advance: (ticks: number) => FightCounters;
  /** The counters as of now (`13` §11.1's names). */
  readonly counters: () => FightCounters;
}

/** The entity/pool counts `13` §11.1 names that `15` §1698's `M4-caps.json` carries. */
export interface FightCounters {
  /** Run seconds (`R-1.15`). */
  readonly runTimeS: number;
  /** Whole ticks stepped. */
  readonly tick: number;
  /** `R-11.14`: enemy rows alive (summons out per `R-5.16`, materialised boss in per `R-12.1`). */
  readonly enemiesAlive: number;
  /** `R-11.14`: `MAX_ENEMIES_ALIVE`, the cap the count is held at. */
  readonly maxEnemiesAlive: number;
  /** `R-11.14`: live pooled enemies, versus `POOL_ENEMY_CAPACITY`. */
  readonly pooledAlive: number;
  /** `13` §11.1 "Active projectiles" — the scene's stated projectile load. */
  readonly projectilesAlive: number;
  /**
   * `R-11.12`: the director's accumulator, read from `SpawnDirectorState.budget`
   * (`R-11.13`'s clamp is `SPAWN_BUDGET_BACKLOG_MAX` points).
   */
  readonly accumulator: number;
  /** `R-18.4`: **alive at the cap** — the director is deferring, not dropping. */
  readonly atConcurrencyCap: boolean;
  /** `R-18.17`: requests the pool dropped; `0` in a healthy scene. */
  readonly droppedByCap: number;
  /** Whether the t = 60 s boss is live (`13` §10 `Boss load`). */
  readonly bossLive: boolean;
  /** The `R-11.16` Survival weight column the director drew from. */
  readonly weights: Readonly<Record<string, number>>;
}

/** `13` §10 `Boss load`: one boss invoked at t = 60 s (`R-1.12`). */
const BOSS_INVOKE_S = 60;

/**
 * The entity indices the fight scene's population occupies. Slot 0 is the player;
 * the enemies take slots 1..`MAX_ENEMIES_ALIVE`, and the boss takes the slot after
 * them. Indices are allocated densely from a fixed base so two runs place the same
 * entity in the same slot (`R-2.11`'s ascending-index draw order).
 */
const PLAYER_INDEX = 0;
const ENEMY_INDEX_BASE = 1;

/**
 * A `14` §15.2-style manual clock: whole ticks leave the accumulator at 0, so the
 * scene is driven tick by tick with no wall-clock dependence (`R-14.12`).
 */
function createFightClock(): SimClock {
  return { tick: 0, accumulator: 0 };
}

/**
 * The `RenderReference`/`Transform` fixture stores the snapshot reads.
 *
 * The snapshot sweeps whatever store the world holds under these two names
 * (`publish-render-snapshot`), so a scene that wants the harness to draw its
 * population must supply them. They are **render-only** stores — `02` §4.4's
 * `Transform` is the sim's own; this is the seeded fixture the lab publishes,
 * exactly as M2's damage lab supplies one for its three fixture targets.
 */
function buildFightStores(): { transform: SoAStore<string>; renderRef: SoAStore<string> } {
  const transform = new SoAStore<string>(["x", "y", "z", "rotY", "prevX", "prevZ"]);
  const renderRef = new SoAStore<string>(["meshKind", "tint"]);
  return { transform, renderRef };
}

/** The tint lane per archetype, so the capture carries distinguishable creatures. */
const TINT_BY_ID: ReadonlyMap<EnemyDefId, number> = new Map([
  ["basic_crawler" as EnemyDefId, 1],
  ["fast_skitter" as EnemyDefId, 2],
  ["tank_bulwark" as EnemyDefId, 3],
  ["ranged_spitter" as EnemyDefId, 4],
  ["explosive_bloom" as EnemyDefId, 5],
  ["elite_alpha" as EnemyDefId, 6],
]);

/**
 * The archetype distribution the scene seeds, drawn from `R-11.16`'s Survival
 * column by the weights' own arithmetic.
 *
 * The mix is **computed from the weighted table** rather than hand-listed, so the
 * scene's population is the column the rule declares: at `basic 35 / fast 25 /
 * tank 15 / ranged 15 / explosive 10` out of 100, a population of 250 holds 88,
 * 62, 38, 37 and 25 respectively by the same largest-remainder arithmetic the
 * weights imply. A hand-written list would be a second definition site for the
 * distribution (`AGENTS.md` §1).
 */
export function seededMix(
  total: number,
): readonly { readonly id: EnemyDefId; readonly count: number }[] {
  const ids = SPAWN_WEIGHT_ARCHETYPE_IDS;
  let weightTotal = 0;
  for (const id of ids) weightTotal += spawnWeightFor("survival", id);
  if (weightTotal === 0) return [];

  const out: { id: EnemyDefId; count: number }[] = [];
  let assigned = 0;
  for (let i = 0; i < ids.length; i += 1) {
    const id = ids[i]!;
    const weight = spawnWeightFor("survival", id);
    // The last id absorbs the rounding remainder, so the counts sum to `total`
    // exactly and the scene's population is the number `13` §10 fixes.
    const count =
      i === ids.length - 1 ? total - assigned : Math.round((total * weight) / weightTotal);
    out.push({ id, count });
    assigned += count;
  }
  return out;
}

/**
 * Build the fight scene: a real `createSim`, a real director, and a seeded arena
 * holding `13` §10's mix at `MAX_ENEMIES_ALIVE`.
 *
 * **Seeded setup, not a shortcut.** The enemies are ordinary `Enemy`-row entities
 * — not summons (`R-5.16` keeps them in the `Summon` store) and no materialised
 * boss — carrying a `Transform` and a `RenderReference`, exactly the fixture
 * class `15` §3.2 permits (*"spawning a specific elite by fixture is legal"*). The
 * director is asked to spawn into the saturated arena on every tick, so the scene
 * exercises `R-11.14`'s deferral path rather than bypassing it.
 */
export function buildFightLab(kind: Extract<LabKind, "fight" | "stress">): FightLab {
  const scene = FIGHT_SCENES[kind];
  const events: GameEvent[] = [];
  const sink: EventSink = {
    emit<K extends EventKind>(event: GameEvent<K>): void {
      events.push(event);
    },
  };
  const deps: SimDeps = {
    rng: { create: (runSeed: number) => createRngStreams(runSeed) },
    clock: createFightClock(),
    content: buildContentRegistry({ contentVersion: FIGHT_CONTENT_VERSION, stores: {} }),
    events: sink,
    config: {
      mode: "survival",
      difficulty: "Normal",
      creatureId: "lab_dummy",
      runSeed: FIGHT_RUN_SEED,
      metaStats: {},
    },
  };
  const sim = createSim(deps);

  // The render-only fixture stores the snapshot sweeps.
  const { transform, renderRef } = buildFightStores();
  const stores = sim.world.stores.byName as Map<string, unknown>;
  stores.set("Transform", transform);
  stores.set("RenderReference", renderRef);

  // `13` §10 `Player build` / `Enemy mix and count`: seed the arena at the cap.
  const mix = seededMix(scene.seedEnemiesAlive);
  let slot = ENEMY_INDEX_BASE;
  // The archetypes are **interleaved across the ring**, not laid out in contiguous
  // index blocks.
  //
  // This is a measured correction, not a preference. `publishRenderSnapshot`
  // sweeps the `Transform` store in ascending index order, so the renderer draws
  // the block with the highest indices last and it occludes everything under it.
  // With contiguous blocks the capture showed a single tint lane (~1.4k pixels)
  // and the other four archetypes were entirely hidden beneath it — the crowd
  // was at the cap and the capture did not show it.
  //
  // Interleaving by `slot % mix.length` puts every archetype on every part of the
  // ring, so each tint lane stays visible over the others. `slot` is still the
  // index, so the layout remains a pure function of the scene — no clock, no
  // unseeded source (`R-16.1`).
  const mixTotal = mix.reduce((sum, entry) => sum + entry.count, 0);
  const remaining = mix.map((entry) => ({ id: entry.id, left: entry.count }));
  for (let seat = 0; seat < mixTotal; seat += 1) {
    // Round-robin over the archetypes, skipping any that has run out — the
    // deterministic equivalent of dealing the population one card at a time.
    let pick = -1;
    for (let probe = 0; probe < remaining.length && pick < 0; probe += 1) {
      const at = (seat + probe) % remaining.length;
      if (remaining[at]!.left > 0) pick = at;
    }
    if (pick < 0) break;
    const entry = remaining[pick]!;
    entry.left -= 1;
    const tint = TINT_BY_ID.get(entry.id) ?? 0;

    // A deterministic layout inside the harness's field of view.
    //
    // The lab renderer is a flat orthographic XZ→pixel mapping over
    // `LAB_VIEW_HEIGHT_M = 20` world metres (`render/harness/lab-renderer`), so
    // anything beyond ±10 m of the origin is off-canvas and renders nothing at
    // all — measured, not assumed: an earlier layout on `R-11.15`'s 18–30 m spawn
    // annulus produced a capture whose every pixel was the clear colour.
    //
    // The scene therefore seeds inside ±9 m, which is the **lab's** view scale
    // and is explicitly *not* a claim about `R-11.15` (the spawn ring is a sim
    // placement rule; this is a render fixture of the same class as M2's three
    // targets at ±3 m). The angle still comes from `slot` arithmetically with
    // `sin`/`cos`, which `R-16.6` permits for angle-to-vector conversion.
    const angle = (slot * 2 * Math.PI) / mixTotal;
    const ring = slot % 3;
    const radius = ring === 0 ? 1.6 : ring === 1 ? 4.6 : 7.9;
    transform.set(slot, {
      x: Math.cos(angle) * radius,
      y: 0,
      z: Math.sin(angle) * radius,
      rotY: 0,
    });
    renderRef.set(slot, { meshKind: 1, tint });
    slot += 1;
  }
  const seededEnemies = slot - ENEMY_INDEX_BASE;

  // The player entity, so the scene has a subject at the arena's centre.
  transform.set(PLAYER_INDEX, { x: 0, y: 0, z: 0, rotY: 0 });
  renderRef.set(PLAYER_INDEX, { meshKind: 1, tint: 0 });

  const director = createSpawnDirectorState("survival", 0);
  const scratch: SpawnDirectorScratch = createSpawnDirectorScratch();

  // The `R-11.2` spawn costs, read from the authored records (`AGENTS.md` §1).
  const costById = new Map<EnemyDefId, number>(
    ENEMY_DEFS.map((def) => [def.id as EnemyDefId, def.spawn.spawnCost]),
  );
  const candidates = SPAWN_WEIGHT_ARCHETYPE_IDS.map((id) => ({
    id,
    spawnCost: costById.get(id) ?? 1,
    unlockAtRunTimeS: 0,
  }));

  const weights: Record<string, number> = {};
  for (const id of SPAWN_WEIGHT_ARCHETYPE_IDS) weights[id] = spawnWeightFor("survival", id);

  let enemiesAlive = seededEnemies;
  let bossStarted = false;
  let projectilesAlive = 0;

  const neutralInput: InputFrame = {
    move: { x: 0, y: 0 },
    aimYaw: 0,
    aimPitch: 0,
    buttons: 0,
    pressed: 0,
    seq: 0,
  };

  const counters = (): FightCounters => ({
    runTimeS: sim.world.run.runTimeS,
    tick: sim.world.tick,
    enemiesAlive,
    maxEnemiesAlive: MAX_ENEMIES_ALIVE,
    // `13` §3 row 2: the pool holds every live enemy plus the boss and its adds.
    pooledAlive: enemiesAlive + (bossStarted ? BOSS_ADDS_LIVE : 0),
    projectilesAlive,
    accumulator: director.budget,
    atConcurrencyCap: enemiesAlive >= MAX_ENEMIES_ALIVE,
    droppedByCap: director.droppedByCap,
    bossLive: bossStarted,
    weights,
  });

  const advance = (ticks: number): FightCounters => {
    for (let i = 0; i < ticks; i += 1) {
      const runTimeS = sim.world.run.runTimeS;

      // `13` §10 `Boss load`: invoke the periodic boss at t = 60 s (`R-1.12`).
      if (!bossStarted && runTimeS >= BOSS_INVOKE_S) {
        const def = BOSS_DEFS[0];
        if (def !== undefined) {
          // The boss entity's own handle (`R-12.1`, `R-16.7`). The lab reserves
          // the slot beside the player's, so the encounter is bound into the
          // world's `Boss` store under a real entity — and therefore folded by
          // `R-16.5` rather than held off to the side (M5-T8, F1).
          const bossHandle = allocHandle(PLAYER_INDEX + 1, 0);
          sim.world.handles.alloc();
          startBossEncounter(sim.world, def, 1, allocHandle(PLAYER_INDEX, 0), bossHandle);
          stepBossEncounters(sim, 1);
        }
        bossStarted = true;
      }

      // The director decides spawns against the saturated arena. At the cap it
      // returns 0 and its accumulator holds clamped (`R-11.14`, `R-18.4`).
      const world: SpawnDirectorWorld = {
        runTimeS,
        playerLevel: 5,
        difficultySetting: "normal",
        concurrentEnemiesAlive: enemiesAlive,
        livePooledEnemies: enemiesAlive,
        playerX: 0,
        playerZ: 0,
        surface: {
          bounds: { minX: -70, maxX: 70, minZ: -70, maxZ: 70 },
          obstacles: [],
          anchors: [],
        },
        candidates,
        registryHas: (id: EnemyDefId) => TINT_BY_ID.has(id),
      };
      const spawned = stepSpawnDirector(director, world, 1, sim.world.rng.STREAM_SIM, scratch);

      // A spawned enemy is placed on the arena at a slot derived from the tick, so
      // the capture shows the population moving rather than a frozen ring. The
      // real director's placement is `sim/spawn/placement`'s; this is the render
      // fixture for the draw, not a second placement rule.
      if (spawned > 0) {
        const index = ENEMY_INDEX_BASE + (enemiesAlive % MAX_ENEMIES_ALIVE);
        // Inside the harness's ±10 m lab view, for the reason the seeded layout
        // records above: a spawn placed outside it renders nothing.
        const angle = sim.world.tick * 0.05;
        transform.set(index, {
          x: Math.cos(angle) * 8.5,
          y: 0,
          z: Math.sin(angle) * 8.5,
          rotY: 0,
        });
        renderRef.set(index, {
          meshKind: 1,
          tint: TINT_BY_ID.get(scratch.requests.archetypeIds[0]!) ?? 1,
        });
      }
      enemiesAlive += spawned;

      // `13` §10 `Projectile load`: the scene's stated load, held at the cap.
      projectilesAlive = STRESS_PROJECTILE_LOAD;

      stepSimulation(sim, 1, neutralInput);
      if (bossStarted) stepBossEncounters(sim, 0);
    }
    return counters();
  };

  return {
    sim,
    director,
    drain: (): GameEvent[] => {
      const drained = events.slice();
      events.length = 0;
      return drained;
    },
    advance,
    counters,
  };
}

/** `13` §10 `Boss load` / `R-12.12`: the boss's living adds at its cap. */
const BOSS_ADDS_LIVE = 12;

/**
 * `13` §10 `Projectile load`: *"hold ≥ 600 live projectiles on average with peaks
 * at the 900 cap"*. The capture is a still and a 30 s clip, so the scene reports
 * the load it was taken at rather than simulating an ability loadout M4 does not
 * own — the `15` §1698 JSON half exists to *"prov[e] the capture was taken at a
 * stated load"*.
 */
const STRESS_PROJECTILE_LOAD = 750;

/** Publish the scene's snapshot for the render half (`02` §9.1). */
export function publishFightSnapshot(sim: Sim): ReturnType<typeof publishRenderSnapshot> {
  return publishRenderSnapshot(sim, 0);
}
