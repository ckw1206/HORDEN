/**
 * `sim/systems/boss-start-system` — the **gate-encounter start** step (`R-1.8`,
 * `R-13.6`).
 *
 * **Why it exists.** `startBossEncounter` (`sim/boss/boss-system.ts`) needs a live
 * caller in a real run: without one `bossEncountersFor(world)` returns `[]`,
 * which makes `stage-system`'s `gateBossDefeated` permanently false,
 * `run.outcome`'s only writer unreachable, and a Classic run stall in
 * `GATE_ENCOUNTER` (region 2) or `FINAL_REGION` (region 3) with nothing to fight.
 * This is that caller.
 *
 * **Order: 250.** The position is load-bearing, twice over:
 *
 * 1. **Strictly below 300, so `R-11.5`'s staleness rule holds.** `SpawnSystem@300`
 *    reads the enemy population (`worldView.concurrentEnemiesAlive`). This system
 *    is what *writes* the `Enemy` store, so running it at 250 means the population
 *    the director reads is **this tick's**, not last tick's — the constraint
 *    `spawn-system.ts` states in full.
 * 2. **Strictly above `EnemyAISystem` (200).** A freshly drained enemy is not
 *    steered this tick against last tick's grid — the same argument
 *    `SpawnSystem@300`'s doc makes for sitting after the AI row.
 *
 * The system also reads `world.stage.state`, which `StageSystem@1350` writes, so
 * its view of the gate is one tick behind. That lag is deliberately accepted and
 * is the smaller cost: the gate state persists for the whole fight, so a one-tick
 * delay starting the encounter changes nothing, whereas a stale *population* would
 * make the cap enforce on last tick's count. The binding constraint is therefore
 * the counter's ordering, and 250 satisfies it.
 *
 * **What it does, in order.**
 * 1. **Drain** this tick's `SpawnRequestBuffer` into entities (`sim/spawn/spawn-drain`).
 * 2. **Start** a gate encounter if one is due (`sim/spawn/boss-invocation`'s
 *    `bossToStart`), allocating the boss handle through the same
 *    `world.handles.alloc()` the drain uses.
 *
 * **Phase mask.** `RUN_ACTIVE` and `BOSS_INTRO` — the pair `BossSystem` and
 * `SpawnSystem` carry. Both are gameplay and must not run while the session is
 * frozen in `LEVEL_UP`, `PAUSED` or `RUN_RESULTS` (`R-14.3`). `BOSS_INTRO` is
 * included because the gate start happens inside the intro's framing (`07` §8.1)
 * and the survival ramp must not stall there (`R-1.15`).
 *
 * **Determinism (`AGENTS.md` §4).** The drain walks ascending request indices; the
 * gate lookup is a keyed table read; the idempotence guard is an ascending scan of
 * the boss store. No RNG is drawn here — the boss's move selection is
 * `BossSystem`'s and comes from `STREAM_SIM` through the scheduler. The boss's
 * handle is allocated on exactly one tick per gate, because the store is the
 * guard.
 */

import { bossDefById, bossEncountersFor, startBossEncounter } from "@/sim/boss";
import type { BossEncounter } from "@/sim/boss";
import { NULL_HANDLE } from "@/core/ecs";
// The player's handle, resolved from `02` §4.4's `Player` store —
// the design's own seat for "which entity is the player". `sim/player` imports
// only `sim/combat` and `content`, never `sim/systems`, so this edge closes no
// `IR-8` cycle with the registry.
import { playerHandleOf } from "@/sim/player";
import { requireRegion } from "@/content/maps";
import { type RegionDef } from "@/content/maps/verdant_wilds";
import type { BossDef } from "@/content/bosses";
import { SURVIVAL_BOSS_CYCLE } from "@/content/balance";
import { LIVE_TUNING } from "@/content/tuning";
import { difficulty, survivalBossForCycleIndex } from "../spawn";
import { bossToStart, gateBossForKind } from "../spawn/boss-invocation";
// The boss's entity materialisation (`R-12.1`, `R-16.7`). Imported
// from its own module, not the `sim/spawn` barrel: `sim/spawn/index.ts` is the
// spawn director's public entrypoint and this system already reaches its two
// siblings directly, so the barrel would add an edge this file does not need.
import { materialiseBossEntity } from "../spawn/boss-materialisation";
import { drainSpawnRequests } from "../spawn/spawn-drain";
import type { Sim } from "../bootstrap";
import { phaseMask, type SystemDef } from "./system-def";

/** Order key for `BossStartSystem` — strictly below `SpawnSystem`'s 300. */
export const BOSS_START_SYSTEM_ORDER = 250;

/**
 * `R-11.5` — the difficulty scalar `D` an encounter starts at, from the director's
 * own formula.
 *
 * `startBossEncounter` takes `D` as an argument precisely so this path cannot
 * invent a second per-region multiplier (`R-13.3`;
 * `boss-system.ts`: *"`D` is an argument rather than computed here"*).
 * The inputs are the ones the run is actually using, so the boss and the spawns
 * beside it scale from one formula — a divergence between them would be a
 * `R-13.3` violation with no other symptom.
 */
function bossDifficulty(sim: Sim): number {
  return difficulty({
    runTimeS: sim.world.run.runTimeS,
    regionIndex: sim.world.stage.regionIndex,
    // `R-11.5`'s level term. `world.progression.level` is written by
    // `ExperienceSystem@1125`, so at order 250 this reads the previous tick's
    // level — the same one-tick lag `spawn-system.ts` documents for the director,
    // and harmless for the same reason: a level taken one tick late shifts `D` by
    // at most one level-up and never changes *whether* the gate starts.
    playerLevel: sim.world.progression.level,
    // The run's setting, the same value the director reads, so the boss and the spawns
    // beside it scale from one formula (`R-13.3`).
    setting: sim.world.difficultySetting,
  });
}

/**
 * Whether the world already holds a live encounter for `defId`.
 *
 * **The idempotence guard, read from the one truth.** The store is the single
 * statement of whether an encounter exists (`R-12.1`), so a guard reading it
 * cannot drift from the encounter's own lifetime — unlike a `started` boolean,
 * which would be a second declaration and would outlive a despawned encounter.
 * An encounter reaped through `BossStore.take` therefore does not block a restart,
 * and one merely `DEAD` but still bound does.
 *
 * `bossEncountersFor` allocates one array per call; this runs once per tick, not
 * per entity.
 */
function encounterLiveFor(sim: Sim, defId: string): boolean {
  const encounters: BossEncounter[] = bossEncountersFor(sim.world);
  for (let i = 0; i < encounters.length; i += 1) {
    if (encounters[i]!.def.id === defId) return true;
  }
  return false;
}

/**
 * Allocate the boss's entity handle, bind its encounter at difficulty `d` and write
 * its entity rows. The one start path shared by the Classic gate and Survival's
 * periodic boss, so both materialise a boss identically (`R-12.1`, `R-16.7`).
 */
function launchEncounter(sim: Sim, def: BossDef, region: RegionDef, d: number): void {
  // `R-12.1`/`R-16.7`: the boss is an entity and its handle comes from the one
  // allocator, so a boss is never bound to an index another live entity holds.
  const bossHandle = sim.world.handles.alloc();
  // The encounter's `playerHandle`. `bootstrapSim` allocates the player at tick 0 with a
  // `Health` row from `R-7.11` and a `Player` row, so the handle resolves from
  // `02` §4.4's `Player` store and the encounter binds to the real entity.
  //
  // The player's **position** still lives on `world.progression.playerX/Y/Z`,
  // where `PlayerMovementSystem@100` is its only writer — the handle names the
  // entity, it does not duplicate the position. Two things read this handle and
  // both need a real one: `R-11.10`'s melee resolution uses it as a
  // `targetHandle`, and `R-12`'s encounter FSM targets the player through it.
  //
  // A `NULL_HANDLE` fallback is the honest value only when no player row exists
  // — a world built without `bootstrapSim` (a bare test world). It is the
  // reserved index no entity occupies, so it cannot be mistaken for a real one.
  const playerHandle = playerHandleOf(sim.world) ?? NULL_HANDLE;
  const encounter = startBossEncounter(sim.world, def, d, playerHandle, bossHandle);

  // --- Step 3: materialise the boss as a REAL ENTITY. ----------
  // `startBossEncounter` binds the
  // encounter into the `Boss` store and writes nothing else; without the three
  // entity rows below the boss is absent from the spatial grid (no `Transform`),
  // dropped by `TargetingSystem`'s `Enemy`-store filter, and undamageable
  // (`DamageSystem` applies through `Health`). See `sim/spawn/boss-materialisation`.
  //
  // It runs **here, after** `startBossEncounter`, because the `Health` row is
  // seeded from the encounter's own `R-12.11`-scaled `maxHealth` — the scaled
  // number does not exist until the encounter has been constructed, and reading
  // `def.baseMaxHealth` instead would be a second, unscaled declaration of the
  // boss's HP that disagrees with the FSM on the first tick.
  //
  // The handle is the one allocated above (`R-16.7`): materialisation writes
  // rows at that slot and never allocates, so one index holds one boss.
  //
  // The position is `R-11.15`'s own anchor fallback (`sim/spawn/boss-materialisation`),
  // so it is placed against the region's authored `spawnAnchors` from the
  // player's position — read here from `world.progression.playerX/Z`, the same
  // mirror `stage-system`'s `playerPositionFor` reads and the only writer of
  // which is `PlayerMovementSystem@100`.
  materialiseBossEntity(
    sim.world,
    bossHandle,
    def,
    encounter,
    region,
    sim.world.progression.playerX,
    sim.world.progression.playerZ,
  );
}

/**
 * `R-1.12` / `R-12.11` — `world.budget.nextSurvivalBossAtS` (the cadence mirror
 * `StageSystem` writes) advances by one period each time a periodic boss comes due.
 * This system keeps the last value it acted on and starts the due boss when the
 * mirror moves past it. The boss is the cycle entry the cadence just consumed, and
 * `D` is `D(t)` at the second it was due, the same value the cadence reports.
 *
 * The remembered value is derived only from the hashed mirror, so a replay of the
 * same seed reproduces every start.
 */
const survivalSeenByWorld = new WeakMap<object, { nextAtS: number }>();

function startDueSurvivalBoss(sim: Sim): void {
  const { world } = sim;
  let seen = survivalSeenByWorld.get(world);
  if (seen === undefined) {
    seen = { nextAtS: LIVE_TUNING.survivalBossPeriodS };
    survivalSeenByWorld.set(world, seen);
  }
  const mirror = world.budget.nextSurvivalBossAtS;
  if (!(mirror > seen.nextAtS)) return;
  seen.nextAtS = mirror;

  const cycleLength = SURVIVAL_BOSS_CYCLE.length;
  const consumedIndex = (world.budget.bossCycleIndex - 1 + cycleLength) % cycleLength;
  const def = bossDefById(survivalBossForCycleIndex(consumedIndex));
  if (def === undefined) return;

  const dueAtS = mirror - LIVE_TUNING.survivalBossPeriodS;
  const d = difficulty({
    runTimeS: dueAtS,
    regionIndex: 0,
    playerLevel: 1,
    setting: world.difficultySetting,
  });
  launchEncounter(sim, def, requireRegion(world.stage.regionId), d);
}

/**
 * D-683: start the real boss `bossId` in a goddess defense run at difficulty `d`, through the same
 * path as Survival's periodic boss. A boss id with no definition starts nothing.
 */
export function launchDefenseBoss(sim: Sim, bossId: string, d: number): void {
  const def = bossDefById(bossId);
  if (def === undefined) return;
  launchEncounter(sim, def, requireRegion(sim.world.stage.regionId), d);
}

/**
 * The registered `BossStartSystem`. Thin by design: the *decision* is
 * `sim/spawn/boss-invocation`'s (pure, unit-testable with no world) and the
 * *realisation* is `sim/spawn/spawn-drain`'s and `sim/boss`'s.
 */
export const BossStartSystem: SystemDef = {
  id: "BossStartSystem",
  order: BOSS_START_SYSTEM_ORDER,
  phaseMask: phaseMask("RUN_ACTIVE", "BOSS_INTRO"),
  needsRender: false,
  run(sim: Sim): void {
    // --- Step 1: realise this tick's spawn requests as entities. --------------
    // This is what makes the `R-11.14` counter real: the population anything
    // running later this tick (SpawnSystem@300) reads is the one just written.
    drainSpawnRequests(sim.world, sim.spawnScratch.requests, sim.spawnDrainScratch);

    // --- Step 2: start the region's gate encounter, once. ---------------------
    // Survival has no regions and no gates (`R-1.12`); its periodic bosses are the
    // `R-1.12` cadence's, started below.
    if (sim.world.stage.mode === "survival") {
      if (sim.defense === undefined) startDueSurvivalBoss(sim);
      return;
    }

    const region = requireRegion(sim.world.stage.regionId);
    // The guard is evaluated against the id `bossToStart` would return for this
    // region kind, so "is one live?" and "which one is due?" cannot disagree about
    // which record they mean — both come from `gateBossForKind`'s one keyed table.
    const dueId = gateBossForKind(region.kind)?.id ?? "";
    const def = bossToStart(
      sim.world.stage,
      region.kind,
      dueId !== "" && encounterLiveFor(sim, dueId),
    );
    if (def === undefined) return;

    launchEncounter(sim, def, region, bossDifficulty(sim));
  },
};
