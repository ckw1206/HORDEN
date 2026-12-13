/**
 * `sim/systems/stage-system` — the registered `StageSystem` (`02` §5.3 row 15,
 * §5.4; `10-modules.md` §3.1's `sim/systems`; spec `07` §8).
 *
 * One `SystemDef` whose body is the **per-tick driver** of the `sim/stage`
 * subtree. Every rule it enforces lives in `sim/stage/**` — the state machine, the
 * portal, the transition and the final gate — and this file only decides *when* to
 * call them and what to do with what they return. That is the same split
 * `SpawnSystem` uses for `sim/spawn` and `TargetingSystem` uses for the targeting
 * service, and it is `AGENTS.md` §3's one-file-one-job rule: tuning the region
 * graph never edits a system.
 *
 * ## Why this file exists
 *
 * `src/sim/stage/**` is pure machinery; something must hold a `StageFsm` on the
 * `World`, call `stepStageClock` and give `transitionRegion` a production caller,
 * or a Classic run could not advance a region. This system is that caller: it is the integration the
 * subtree's own header defers to (`sim/systems/stage-system` owns
 * the `SystemDef` that drives this subtree).
 *
 * ## The four things the body composes
 *
 * | `StageFsm.state` | This system does | Rule |
 * |---|---|---|
 * | `REGION_ENTER`, `WAVE_ACTIVE`, `WAVE_COMPLETE` | `stepStageClock` — the wave clock | `R-1.6`, `R-11.17` |
 * | `REGION_COMPLETE` | `regionCompleteExit` → portal or gate | `07` §8.1, `R-1.9` |
 * | `GATE_ENCOUNTER` | watch the boss store for the gate boss's death | `R-1.8` |
 * | `PORTAL_SPAWNED`, `PORTAL_CHARGING` | `tickPortal` against the player position | `R-1.9`, `R-13.4` |
 * | `FINAL_REGION` | `tickFinalGate` against the `R-13.6` radius | `R-13.6` |
 *
 * `stepStageClock` **deliberately** stops at the wave clock — its own docstring
 * says `GATE_ENCOUNTER`, `PORTAL_*`, `REGION_TRANSITION` and `FINAL_REGION` are
 * excluded because *"those depend on the portal, the boss and the arena teardown,
 * which are the sibling modules' jobs"*. Composing them is this file's job, and
 * the composition is exactly the list above.
 *
 * ## Where the player's position comes from
 *
 * `R-1.9`'s portal activation and `R-13.6`'s final gate are both **distance tests
 * from a player position**, and the portal's `tickPortal` and the gate's
 * `tickFinalGate` both take that position as an argument. This system therefore
 * needs one: {@link playerPositionFor}.
 *
 * **It reads `world.progression`'s player mirror**, which is the only player
 * position the sim carries today (`RunProgression.playerX/playerY/playerZ` — the
 * mirror `R-9.2`'s orb collection already reads as its magnet origin, and which
 * `WORLD_FIELD_PLACEMENT` folds). It is the honest source: the `Player`/`Transform`
 * stores `02` §4.4 declares are **not built** (`sim/hash/store-construction.ts`
 * classifies them `"owed"`), so a `Transform` read would be a read of a store that
 * does not exist. The mirror is a real, hashed, per-tick value rather than an
 * invented one, and when the player store lands this function is the single place
 * that changes.
 *
 * ## Survival (`R-1.12`)
 *
 * Survival has no regions and no portals, so this system's region machine is a
 * no-op for it: `createStageFsm("survival", …)` starts in `WAVE_ACTIVE` and
 * `stepStageClock` returns immediately. The **one** Survival rule this system
 * owns is the periodic boss cadence (`R-1.12`: *"a periodic boss spawns every
 * `SURVIVAL_BOSS_PERIOD_S`"*), wired at {@link stepSurvivalCadence} — the boss
 * **only**, never the elite window.
 *
 * ## The write discipline this system obeys
 *
 * - **It never writes `world.run.phase` directly.** `R-1.14` says transitions are
 *   the only way session state changes, so the phase change a transition implies
 *   goes through the `WorldSessionFsm` seam that owns that write
 *   (`level-up-system`'s writer was routed the same way in this change).
 * - **It writes `world.stage` (the machine) in place** through `sim/stage`'s own
 *   functions, never by assigning fields itself — so `transitionRegion`'s
 *   preserved/reset contract (`R-13.5`, `07` §10.2) stays the one implementation.
 * - **It allocates nothing per tick** (`AGENTS.md` §4): the portal result and the
 *   final-gate result are caller-owned records held on {@link scratchFor}.
 *
 * ## Determinism (`AGENTS.md` §4)
 *
 * No `Math.random` (the portal's placement consumes none — `07` §9.2 — and the
 * region sequence is an authored array), no wall clock, no `Array.sort`, no
 * iteration-order dependence for a gameplay result. Time enters as whole ticks and
 * every distance test compares squared values, so no `sqrt` and no transcendental
 * reaches a gameplay-affecting result.
 */

import { requireRegion } from "@/content/maps";
import { type RegionDef, type RegionKind, type Vec3 } from "@/content/maps/verdant_wilds";
import { BOSS_DEFS, type BossDef } from "@/content/bosses";
import type { SessionPhase } from "@/core/content-enums";
import type { Sim } from "../bootstrap";
import {
  createFinalGateResult,
  createPortalTickResult,
  isRunComplete,
  regionCompleteExit,
  regionIdAt,
  shouldSpawnPortal,
  spawnPortal,
  stepStageClock,
  tickFinalGate,
  tickPortal,
  transitionRegion,
  PORTAL_CHARGE_TICKS_REQUIRED,
  PORTAL_TOTAL_TICKS,
  TRANSITION_SESSION_PHASE,
  type FinalGateResult,
  type PortalState,
  type PortalTickResult,
  type StageFsm,
} from "../stage";
import { bossEncountersFor, bossStoreFor, type BossEncounter, type BossStoreHost } from "../boss";
// `sim/session` imports no sim sibling, so this is not an `IR-8` cycle — the same
// downward shape `bootstrap.ts` uses to build the seam.
import type { WorldSessionFsm } from "../session";
import {
  createSurvivalBossAdvance,
  createSurvivalCadenceState,
  resetWaveClockForRegion,
  stepSurvivalBossCadence,
  type SurvivalBossAdvance,
  type SurvivalCadenceState,
} from "../spawn";
import { collectAllLoot, markVacuumed } from "../loot";
import { bankEssence, forceLevelUp, progressionFor } from "../progression";
import { idx as idxOf, type EntityHandle } from "@/core/ecs";
import type { PlayerRow, PlayerStore } from "../combat";
import { releaseEntity } from "./cleanup-system";
import { healthStoreFor } from "./health-system";
import { statusStoreFor } from "./status-effect-system";
import { placeCoPlayers, playerHandleOf } from "../player";
import { projectileStoreFor } from "./projectile-system";
import { settleDeaths } from "./reward-system";
import { endRunAsVictory } from "./run-termination-system";
import { phaseMask, type SystemDef } from "./system-def";

/**
 * The per-world scratch this system needs but which is **not** gameplay state.
 *
 * Three of these are the caller-owned result records `sim/stage`'s functions
 * refill in place (`AGENTS.md` §4: no allocation on the tick path), the fourth is
 * the live `PortalState` the stage machine spawned, and the fifth is the player
 * position `R-1.9`/`R-13.6` measure against.
 *
 * **On a side table, not on `World`.** Each of these is either fully re-derived
 * every tick (`PortalTickResult`, `FinalGateResult`, `SurvivalBossAdvance` — every
 * field is overwritten before any reader) or a non-gameplay mirror of a fact the
 * machine already holds (`world.stage.portalLive` is the hashed bit; the position
 * and fx id are presentation, and `07` §9.2's placement consumes no RNG, so
 * re-deriving them is free). Putting them on `World` would force `R-16.5` to
 * classify them and would make the digest depend on scratch padding — the same
 * argument `Sim.spawnScratch` and `Sim.targetRequests` already record.
 *
 * **A `WeakMap` keyed by the world, not a module-level singleton.** Two sims in
 * one Vitest process must not share scratch (`02` §2.3), and a world's entry is
 * collected with the world. `sim/abilities` uses the same shape for its target
 * oracle.
 */
interface StageScratch {
  /** `R-1.9`'s charge result, refilled by `tickPortal` every charging tick. */
  readonly portalTick: PortalTickResult;
  /** `R-13.6`'s gate result, refilled by `tickFinalGate` every `FINAL_REGION` tick. */
  readonly finalGate: FinalGateResult;
  /** `R-1.12`'s boss-cadence result, refilled by `stepSurvivalBossCadence`. */
  readonly survivalBoss: SurvivalBossAdvance;
  /** `R-1.12`'s cadence state — the two boss fields of `06` §7.8. */
  readonly survival: SurvivalCadenceState;
  /**
   * The live portal entity's state (`R-13.4`), or `null` when none is live.
   *
   * Held here rather than re-derived per tick because `spawnPortal` allocates a
   * record; the position is a fixed authored anchor and consumes no RNG
   * (`07` §9.2), so caching it across the portal's life changes nothing
   * observable. It is cleared in the same tick the portal is consumed.
   */
  portal: PortalState | null;
  /**
   * The player's position, refilled in place by {@link playerPositionFor} and
   * handed to `tickPortal`/`tickFinalGate` (`R-1.9`, `R-13.6`).
   *
   * **Why this is scratch and not a fresh literal per call.** A fresh
   * object literal per call would violate `AGENTS.md` §4 on the fixed-timestep
   * path: the portal and gate steps run every
   * tick of `PORTAL_SPAWNED`/`PORTAL_CHARGING`/`FINAL_REGION`, so "one literal per
   * call" is one allocation per tick. The old docstring defended it as *"at most
   * twice per tick"*; that is the wrong test, because per-tick is per-tick.
   *
   * **The path runs on live ticks** once `PlayerMovementSystem` writes
   * `playerX/playerZ`: the portal charges, so `stepPortal` and `stepFinalRegion`
   * run every tick of those phases, and the hoist belongs in
   * the same change rather than after it.
   *
   * Every field is overwritten before any reader, so the record is never gameplay
   * state and is deliberately not on `World` — the same argument the three result
   * records above carry.
   */
  readonly playerPos: { x: number; y: number; z: number };
  /** Handles collected by the region-entry teardown, reused across entries. */
  readonly teardownHandles: EntityHandle[];
}

/** The per-world scratch table (see {@link StageScratch}). */
const scratchByWorld = new WeakMap<object, StageScratch>();

/**
 * `07` §10.1 step 2's session phase, narrowed to the `SessionPhase` union at its
 * single use site.
 *
 * `sim/stage/transition` declares `TRANSITION_SESSION_PHASE` as a plain string —
 * its `TransitionOutcome.sessionPhase` is typed `string` because the module
 * deliberately does not import `sim/session` (the FSM is a sibling's, and the
 * transition owns the *sequence*, not the session). This system is where the two
 * meet, so the narrowing belongs here: the constant is *asserted* to be the
 * `REGION_TRANSITION` phase, and if it ever stopped being one the assignment
 * below would fail to compile rather than moving the run to a phase that does
 * not exist.
 */
const TRANSITION_PHASE: SessionPhase = TRANSITION_SESSION_PHASE;

/**
 * The world's session seam, or a `TypeError` naming what could not be done.
 *
 * **Why this throws instead of returning early.** The seam is the phase's single
 * writer (`R-1.14`), and every call site below exists to move the phase. An
 * earlier draft returned silently when the seam was absent — which would leave
 * the stage machine advanced and the session not, the two disagreeing about
 * whether a region transition or a run completion had happened, with no error.
 * A silent skip in a state machine is worse than a crash: the machine looks
 * correct and the run is wrong.
 *
 * `Sim.session` is a required member (`bootstrap.ts`), so the absence can only
 * come from a hand-built fixture cast to `Sim`. That is a fixture bug to fix at
 * the fixture; `createSim`/`makeSim` always supply the seam.
 */
function requireSession(sim: Sim, action: string): WorldSessionFsm {
  const session = sim.session;
  if (session === undefined) {
    throw new TypeError(
      `sim/systems/stage-system: cannot ${action} — this Sim has no \`session\` seam. ` +
        "`Sim.session` is required and is the R-1.14 phase's single writer; a world built " +
        "without it is a malformed Sim. Build the world with `createSim`/`makeSim` rather " +
        "than casting a literal to `Sim`.",
    );
  }
  return session;
}

/** The scratch for `world`, created on first use and reused thereafter. */
function scratchFor(sim: Sim): StageScratch {
  let scratch = scratchByWorld.get(sim.world);
  if (scratch === undefined) {
    scratch = {
      portalTick: createPortalTickResult(),
      finalGate: createFinalGateResult(),
      survivalBoss: createSurvivalBossAdvance(),
      // `createSurvivalCadenceState(director)` **adopts** `bossCycleIndex` from the
      // director state (`06` §7.8's shape owner), so the cadence and the director
      // cannot start from two different cycle positions.
      survival: createSurvivalCadenceState(sim.world.budget),
      portal: null,
      // Refilled in place every tick `playerPositionFor` is called, so the gate
      // and portal steps allocate nothing (`AGENTS.md` §4).
      playerPos: { x: 0, y: 0, z: 0 },
      teardownHandles: [],
    };
    scratchByWorld.set(sim.world, scratch);
  }
  return scratch;
}

/**
 * The player's current position, in world metres (`R-1.9`, `R-13.6`).
 *
 * Read from the progression row's player mirror — see the file header for why
 * that is the only player position the sim carries, and why reading a `Transform`
 * store would be reading a store that does not exist.
 *
 * **It writes into the caller's scratch and returns it, allocating nothing**
 * (`AGENTS.md` §4). A fresh `{ x, y, z }` literal would cost one allocation
 * per tick on the fixed-timestep path, because the portal and gate steps run
 * every tick of their states. The three scalars are still copied out of the world, so the callee cannot reach the world
 * through the vector; only the record's *storage* is reused.
 *
 * The same three writes are what `PlayerMovementSystem` produces — this
 * function is the read side of that seam, and it stays the single place a caller
 * asks "where is the player".
 */
function playerPositionFor(sim: Sim): Vec3 {
  const run = sim.world.progression;
  // The scratch field is declared structurally mutable (`{ x, y, z }`) rather
  // than as `Vec3`, because `content/maps`'s `Vec3` marks all three members
  // `readonly` — correct for the authored records it types, and unusable for a
  // record this function refills in place. The return type stays `Vec3`, which a
  // mutable record satisfies structurally, so every call site is unchanged.
  const out: { x: number; y: number; z: number } = scratchFor(sim).playerPos;
  out.x = run.playerX;
  out.y = run.playerY;
  out.z = run.playerZ;
  return out;
}

/**
 * The region record the machine is in, from its own `regionId`.
 *
 * **By id, not by rebuilding the index path.** `StageFsm.regionId` is the
 * machine's own field and `requireRegion` is the map barrel's loader seam, so the
 * lookup is keyed and a dangling id throws a diagnostic naming the id and the map
 * (`AGENTS.md` §4) rather than reading `undefined` into a geometry field.
 */
function currentRegion(fsm: StageFsm): RegionDef {
  return requireRegion(fsm.regionId);
}

/**
 * The `R-1.8` gate boss a region kind runs, resolved from the boss catalogue by
 * its own `isFinal` discriminator.
 *
 * **Why `isFinal` and not a new content key.** `R-1.8` fixes exactly two gates in
 * the MVP: region 2's is the **regional Guardian**, region 3's is the **final
 * boss**. `BossDef.isFinal` is the catalogue's own statement of that split
 * (`06` §9.1: *"the one behavioural difference between the two MVP bosses, and it
 * is a field rather than a branch on `id`"*), and `KIND_HAS_GATE` is
 * `sim/stage`'s statement of *which region kinds have a gate at all*. Composing
 * the two is a **keyed relation**, not a `kind`/`id` comparison on either
 * (`10` §9 NS-1): this function names no region id and no boss id.
 *
 * **No `content/keys` entry is needed.** A key would have to be a
 * second declaration of the region→gate relation that `isFinal` and
 * `KIND_HAS_GATE` already carry between them, and `AGENTS.md` §1 gives a shared
 * fact one owner; adding one would be the duplicate-declaration defect this
 * milestone has hit four times. The append-only file is therefore untouched.
 *
 * `undefined` means "this region kind runs no gate" — region 1's `wave` kind.
 * A region kind that runs a gate with no catalogue record for it is the same
 * answer, and the honest one: the encounter cannot exist, so the gate cannot
 * have been cleared.
 */
const GATE_BOSS_BY_KIND: Readonly<Record<RegionKind, BossDef | undefined>> = {
  wave: undefined,
  wave_gate: BOSS_DEFS.find((def) => !def.isFinal),
  final_boss: BOSS_DEFS.find((def) => def.isFinal),
};

/** Whether the region's gate boss is dead, read through the boss store
 * (`R-1.8`: *"a gate is a single-entity encounter that must be defeated to open
 * the region portal"*).
 *
 * **`bossEncountersFor` throws when the world has no `Boss` store** — that is
 * deliberate (`AGENTS.md` §4: a world whose boss state cannot be reached must not
 * silently behave as "no boss died"), and `commit 5298562` makes the store
 * mandatory in any world the `R-16.5` hash covers, exactly as this system's
 * worlds are.
 *
 * **Which encounter is the gate's?** The one whose `def.id` is the region kind's
 * gate boss, per {@link GATE_BOSS_BY_KIND}. Matching on the **id** (not on object
 * identity) is what makes the read robust to `content` being rebuilt.
 *
 * **Death is `fsm.state === "DEAD"` or `health <= 0`** — the same pair
 * `stepBossEncounters` uses for its own `R-5.14` reward step, so this system and
 * the boss system cannot disagree about what "dead" means.
 */
function gateBossDefeated(world: BossStoreHost, gateBoss: BossDef | undefined): boolean {
  if (gateBoss === undefined) return false;
  const encounters: BossEncounter[] = bossEncountersFor(world);
  for (const encounter of encounters) {
    if (encounter.def.id !== gateBoss.id) continue;
    if (encounter.fsm.state === "DEAD" || encounter.fsm.health <= 0) return true;
  }
  return false;
}

/** The `R-1.8` gate boss id a region runs, by its kind (see {@link GATE_BOSS_BY_KIND}). */
function gateBossIdFor(region: RegionDef): BossDef | undefined {
  return GATE_BOSS_BY_KIND[region.kind];
}

/**
 * `R-1.9`/`R-13.4` — bring the region's portal online, once, at the `REGION_COMPLETE`
 * exit that produces one (`07` §8.1: a `wave` region spawns it on wave
 * completion; a `wave_gate` region spawns it on the gate boss's death).
 *
 * Sets `portalLive` and the cached {@link StageScratch.portal}, and starts the
 * `PORTAL_SPAWNED` state. Idempotent: a second call while a portal is already live
 * does nothing, so a state that persists across ticks cannot spawn a second one
 * (`R-13.4`: *"Only one portal is active per region"*).
 */
function openPortal(fsm: StageFsm, scratch: StageScratch, region: RegionDef): void {
  if (fsm.portalLive) return;
  scratch.portal = spawnPortal(region);
  fsm.portalLive = true;
  fsm.portalChargeTicks = 0;
  fsm.state = "PORTAL_SPAWNED";
}

/**
 * `R-13.5` steps 3 and 4 applied to the world: tear down the old region's
 * region-scoped entities and place the player at the new region's `playerStart`.
 *
 * - **Placement.** The position mirror `world.progression.playerX/Y/Z` (the one
 *   player position, `PlayerMovementSystem`'s) is set to `playerStart`; the carried
 *   velocity, the vertical velocity and the grounded flag are reset, and the
 *   `Player` row's dash in progress, dash direction, coyote window and jump buffer
 *   are cleared. Dash charges and their recharge carry over (`07` §10.2 keeps
 *   cooldowns). The player's status effects are cleared (`07` §10.2).
 * - **Teardown.** Live projectiles are returned to their pool, uncollected orbs are
 *   released (`07` §10.2, `R-18.12`), and every enemy entity (anything with a
 *   `Health` row that is neither the player nor a bound boss encounter) is released
 *   through `releaseEntity`, the single slot-freeing path. A bound boss's own
 *   entity finishes its `DYING` window through `CleanupSystem`.
 *
 * Handles are collected first and freed after the walk, in ascending entity-index
 * order, so the result is order-independent of the release.
 */
function applyRegionEntry(
  sim: Sim,
  scratch: StageScratch,
  start: { readonly x: number; readonly y: number; readonly z: number },
): void {
  const { world } = sim;
  const run = world.progression;

  const projectiles = projectileStoreFor(world);
  projectiles.forEachLive((projectile) => projectiles.despawn(projectile));

  for (let i = 0; i < run.orbs.length; i += 1) run.orbPool.pool.release(run.orbs[i]!);
  run.orbs.length = 0;

  const players = world.stores.byName.get("Player") as PlayerStore | undefined;
  const bosses = bossStoreFor(world);
  const doomed = scratch.teardownHandles;
  doomed.length = 0;
  let playerSlot = -1;
  players?.forEachRow((slot) => {
    playerSlot = slot;
  });
  healthStoreFor(world).forEachAscending((handle) => {
    if (idxOf(handle) === playerSlot) return;
    if (bosses.peek(handle) !== undefined) return;
    doomed.push(handle);
  });
  for (let i = 0; i < doomed.length; i += 1) releaseEntity(sim, doomed[i]!);
  doomed.length = 0;

  run.playerX = start.x;
  run.playerY = start.y;
  run.playerZ = start.z;
  placeCoPlayers(run, start);
  run.playerVelX = 0;
  run.playerVelY = 0;
  run.playerVelZ = 0;
  run.playerGrounded = true;

  // `07` §10.2 (default): the player's live status effects come from the dead region's combat
  // and are cleared at the boundary.
  const playerHandle = playerHandleOf(world);
  if (playerHandle !== undefined) statusStoreFor(world).remove(playerHandle);

  if (players !== undefined && playerSlot >= 0) {
    const row = players.get(playerSlot) as PlayerRow;
    players.set(playerSlot, {
      ...row,
      dashTicksLeft: 0,
      dashDirX: 0,
      dashDirZ: 0,
      coyoteTicks: 0,
      jumpBufferTicks: 0,
    });
  }
}

/**
 * `R-1.9`/`R-13.5` — the charge completed: consume the portal and run the region
 * transition.
 *
 * The transition is `sim/stage/transition`'s `transitionRegion`, which mutates the
 * machine (region index, id, wave clock, reset half) and **returns** the outcome
 * for this system to apply. Applying it is this file's job and consists of two
 * things:
 *
 * 1. **the session phase**, written through the `WorldSessionFsm` seam
 *    (`R-1.14`: transitions are the only way state changes); and
 * 2. **the `R-1.14` session move itself**, `RUN_ACTIVE → REGION_TRANSITION`, which
 *    `R-13.5` requires and `transitionRegion` names in
 *    {@link TransitionOutcome.sessionPhase}.
 *
 * The forced level-up (`R-1.10`) is carried by the region-clear award counter
 * `transitionRegion` already incremented (`regionClearAwards`, folded); the
 * outcome's `essenceBanked` is banked into the run's ledger here (`R-1.10`).
 *
 * **Why the phase returns to `RUN_ACTIVE` on the same tick.** `R-13.5` says the
 * transition *"runs"* and *"the sim returns to `RUN_ACTIVE`"*. The intermediate
 * `REGION_TRANSITION` phase is entered so that the `R-14.3` mask freezes gameplay
 * for it — and `R-1.14` permits `REGION_TRANSITION → RUN_ACTIVE` — which is what
 * the two transitions here perform. Systems that must still run during the frozen
 * tick (`StageSystem` itself, `CleanupSystem`) have `REGION_TRANSITION` in their
 * masks.
 */
function completeRegionTransition(sim: Sim, scratch: StageScratch): void {
  const { world } = sim;
  const fsm = world.stage;
  const from = currentRegion(fsm);
  const to = requireRegion(regionIdAt(fsm.regionIndex + 1, from.mapId));

  // `transitionRegion` mutates the machine in place and returns the steps this
  // system applies (07 §10.1's sequence). It throws if `to` is not the next
  // region in R-13.1's order, which is the check that keeps R-1.10's
  // exactly-twice arithmetic provable.
  const outcome = transitionRegion(fsm, from, to);

  // `R-23.12`: entering the portal collects every live loot pickup; a Lodestone among them
  // marks the orbs still on the ground (`R-23.30`).
  collectAllLoot(world.loot, world.progression.orbs, world.tick, sim.events);

  // `R-13.5` steps 3 and 4: the old region's entities go and the player is placed.
  applyRegionEntry(sim, scratch, outcome.playerStart);

  // `R-11.5`/`R-11.16`: the director's region factor and weight column follow the
  // stage machine's region index, written once here on the transition. `R-13.5`:
  // the director's wave clock is region-scoped and restarts with the region.
  world.budget.regionIndex = fsm.regionIndex;
  resetWaveClockForRegion(world.budget);

  // `07` §10.1 steps 1 and 7 are the bracket events; step 2 is the session phase
  // the caller must enter; step 5 is the `R-1.10` forced level-up and its Essence.
  // `transitionRegion` already incremented `regionClearAwards` (folded) and
  // returns `essenceBanked`, which is banked here into the run's ledger. Survival
  // has no region Essence (`R-15.12`), so the bank is Classic-only.
  if (world.stage.mode === "classic") {
    bankEssence(progressionFor(world), "regionClear", outcome.essenceBanked, {
      emit: (event) => sim.events.emit(event),
      tick: world.tick,
      x: world.progression.playerX,
      z: world.progression.playerZ,
    });
  }
  // R-1.10 / R-13.5: the forced level-up is queued here and opens through the
  // R-9.8 machine once the region's RUN_ACTIVE resumes (05 §3.2's entry).
  if (outcome.forcedLevelUp) forceLevelUp(progressionFor(world));

  // The portal is consumed by the activation (R-13.4/R-1.9); the machine's own
  // `portalLive`/`portalChargeTicks` are reset by `transitionRegion`.
  scratch.portal = null;

  // R-1.14/R-13.5: the transition freezes gameplay into REGION_TRANSITION and the
  // region's `RUN_ACTIVE` resumes. Both moves go through the WorldSessionFsm seam,
  // which owns the write and refuses an edge R-1.14's table does not list.
  //
  // The phase entered is `TRANSITION_PHASE`, narrowed from
  // `outcome.sessionPhase` — and asserted equal to it, so the two cannot drift:
  // if `sim/stage` ever named a different phase, the assignment above would stop
  // matching the outcome and this check would fail loudly rather than freezing
  // gameplay into a phase the transition did not intend.
  if (outcome.sessionPhase !== TRANSITION_PHASE) {
    throw new Error(
      `sim/systems/stage-system: transitionRegion reported sessionPhase "${outcome.sessionPhase}" ` +
        `but 07 §10.1 step 2's phase is "${TRANSITION_PHASE}" (violates R-13.5) — the stage system ` +
        `freezes gameplay into the phase the transition names, so the two must agree.`,
    );
  }

  const session = requireSession(sim, "complete the R-13.5 region transition");
  if (session.phase === "RUN_ACTIVE") {
    session.transition(TRANSITION_PHASE);
  }
  if (session.phase === TRANSITION_PHASE) {
    session.transition("RUN_ACTIVE");
  }
}

/**
 * `R-1.8`/`R-1.9` — the `GATE_ENCOUNTER` beat: watch for the gate boss's death,
 * then open the region's portal.
 *
 * Region 2's gate is the Guardian (`R-1.8`); when it dies, `07` §8.1 sends the
 * machine to `PORTAL_SPAWNED`. Region 3's gate is the final boss, but region 3
 * never reaches `REGION_COMPLETE`/`GATE_ENCOUNTER` — it enters `FINAL_REGION` and
 * its victory is read from the boss store's `DEAD` state by the run-outcome path.
 */
function stepGateEncounter(sim: Sim, scratch: StageScratch, region: RegionDef): void {
  if (!gateBossDefeated(sim.world, gateBossIdFor(region))) return;
  openPortal(sim.world.stage, scratch, region);
}

/**
 * `R-1.9` — the `PORTAL_*` beat: tick the charge and transition on completion.
 *
 * `tickPortal` owns the rule (*"within `PORTAL_ACTIVATION_RADIUS_M` for
 * `PORTAL_CHARGE_TIME_S` continuously; charge resets to zero if the player leaves
 * the radius"*) and mutates `fsm.portalChargeTicks`; this function only reacts to
 * `activated`, which is true on exactly one tick per portal.
 *
 * **The cancel path is the mask, and it is observable.** `07` §9.5 says charging
 * cancels when the session leaves `RUN_ACTIVE` for any reason, and `sim/stage`'s
 * `tickPortal` docstring records that the *caller* not calling it **is** the
 * cancel. This system's `R-14.3` mask freezes it in `LEVEL_UP`, `PAUSED` and
 * `RUN_RESULTS` — so a pause mid-charge freezes rather than resets, and the reset
 * for a *portal* happens through `tickPortal`'s own out-of-radius branch when the
 * player steps away. `REGION_TRANSITION` is in the mask (`R-14.3`), but a portal
 * is consumed on activation, so no charge survives into it.
 */
function stepPortal(sim: Sim, scratch: StageScratch, region: RegionDef): void {
  const fsm = sim.world.stage;
  const portal = scratch.portal ?? (scratch.portal = spawnPortal(region));

  const result = tickPortal(fsm, portal, playerPositionFor(sim), scratch.portalTick);

  if (fsm.state === "PORTAL_SPAWNED") {
    // `07` §8.1's `PORTAL_SPAWNED → PORTAL_CHARGING` on the first charged tick.
    if (result.chargeFraction > 0) {
      fsm.state = "PORTAL_CHARGING";
      // R-23.30: the portal's charge begins by vacuuming everything left on the ground, so it
      // flies to the player during the charge instead of being lost to the region teardown.
      markVacuumed(sim.world.loot, sim.world.progression.orbs);
    }
  }

  if (result.activated && fsm.portalChargeTicks >= PORTAL_TOTAL_TICKS) {
    completeRegionTransition(sim, scratch);
  }
}

/**
 * `R-13.6` — the `FINAL_REGION` beat: the trigger radius, then victory.
 *
 * Two conditions, both required (`tickFinalGate` owns the conjunction): the arena
 * is loaded — which `FINAL_REGION` *is* — and the player has passed
 * `BOSS_TRIGGER_RADIUS_M` from `playerStart`. When the gate fires, the machine
 * moves to `GATE_ENCOUNTER` so the session's `BOSS_INTRO` framing has a stage
 * state to sit in (`07` §8.1, `R-12.9`).
 *
 * **Victory (`R-1.11(a)`) is read from the boss store**, not from the stage
 * machine: *"the final boss dies → victory"*. The final boss's encounter is the
 * region's authored gate boss, and this is the same `gateBossDefeated` read
 * region 2's guardian uses. The outcome and the `RUN_RESULTS` move go through the
 * session FSM, so `R-1.16`'s `MIN_RUN_TICKS` guard applies to the end of the run
 * exactly as it does to a death.
 */
function stepFinalRegion(sim: Sim, scratch: StageScratch, region: RegionDef): void {
  const fsm = sim.world.stage;
  const result = tickFinalGate(fsm, region, playerPositionFor(sim), scratch.finalGate);

  if (result.triggered && fsm.state === "FINAL_REGION") {
    fsm.state = "GATE_ENCOUNTER";
  }

  if (!gateBossDefeated(sim.world, gateBossIdFor(region))) return;

  // R-1.11(a): the final boss is dead, so the run is won. `RUN_COMPLETE` is the
  // stage machine's own terminal state (07 §8.1) and `RUN_RESULTS` is the
  // session's (R-1.14); the session accepts `RUN_RESULTS` first, and the
  // machine's `RUN_COMPLETE` plus the outcome land only on an accepted tick.
  const session = requireSession(sim, "record the R-1.11 run outcome");
  // `R-1.16` + `R-1.14` mirror the death path (`sim/session/run-termination.ts`
  // `stepRunTermination`): the session FSM **asks first**, and nothing is written
  // until it accepts. `transition()` throws on an `R-1.16` refusal, and the old
  // order wrote `outcome = "won"` before asking — inside the `MIN_RUN_TICKS`
  // window that left the world reporting a won run while the session was still
  // `RUN_ACTIVE` (see `R-1.14`). Refused here is deferred, exactly as a
  // death inside the window is: the victory is re-offered on the next tick.
  if (session.phase !== "RUN_RESULTS" && session.tryTransition("RUN_RESULTS") !== null) {
    return;
  }
  // `RUN_COMPLETE` and the outcome land only on a tick where the session accepted
  // `RUN_RESULTS`, so the machine and the session never disagree about whether
  // the run is over.
  fsm.state = "RUN_COMPLETE";
  // `RunState.outcome`'s own vocabulary is `"won" | "lost" | null`, which is what
  // `R-1.11`'s *victory* is called on this field (the event catalogue's
  // `RunEnded.outcome` spells it `"victory"`; the two vocabularies are the
  // existing tree's and reconciling them is not this change's scope). Declared
  // rather than silently translated.
  sim.world.run.outcome = "won";
  // R-15.4, R-14.10: an enemy that died on this tick alongside the final boss is settled now, so its
  // Essence and loot are in the result. `RewardSystem` still runs later this tick on the latched
  // phase and finds every death already latched (R-5.14), so nothing is granted twice.
  settleDeaths(sim);
  // R-23.12, R-23.14: the final boss's own drops lie where it fell and the run ends this tick, so
  // everything still on the ground is collected into the ledger before the result is built.
  collectAllLoot(sim.world.loot, sim.world.progression.orbs, sim.world.tick, sim.events);
  // R-1.21: a challenge's victory Mending Sigils join the ledger after the last collection and
  // before the result is built, so the result and the settle both carry them.
  sim.world.loot.ledger.mendingSigils += sim.world.progression.challenge.victorySigils;
  // `R-1.11(a)`/`02` §8.2: the run ends here, so `RunEnded` and the payload are
  // produced on this tick, with the completion bonus settled into the ledger.
  endRunAsVictory(sim);
}

/**
 * `R-1.12` — advance Survival's periodic boss cadence, **boss only**.
 *
 * `15` §6's serialization note narrows M5's claim on `src/sim/spawn/**` to *"the
 * Survival cadence only"*, and the **elite** half is already advanced, exactly once, by
 * `stepSpawnDirector` → `stepSurvivalEliteWindow`
 * (`spawn-director.ts`). Wiring `stepSurvivalEliteCadence` here as well
 * would advance the same window twice per tick and double-count it. So this
 * function steps the **boss** cadence and nothing else, and
 * `stepSurvivalEliteCadence` has no caller in `src/`.
 *
 * `stepSurvivalBossCadence` is a no-op for Classic (`R-1.12` scopes the cadence
 * to Survival) and for a zero tick count; the guard here makes the *intent*
 * explicit rather than relying on the callee's own branch, and keeps the call out
 * of the Classic path entirely.
 *
 * The advance happens in `RUN_ACTIVE` — the mode's normal gameplay phase — so the
 * cadence is frozen with the rest of gameplay during `LEVEL_UP`/`PAUSED`, which is
 * what `R-14.3` prescribes for a gameplay system.
 *
 * **The cadence records the advance; `BossStartSystem` realises the encounter.**
 * This function writes the due boss into the hashed cadence state
 * (`bossesSpawned`, `nextSurvivalBossAtS`, `bossCycleIndex` — all folded through
 * `world.budget`) and nothing else. `startDueSurvivalBoss` watches the mirror,
 * and when it moves past the value it last acted on it launches the cycle entry
 * (`R-1.12`, `R-12.11`) through `launchEncounter`; the spawn drain
 * (`sim/spawn/spawn-drain`) then turns the request into a live boss entity, so
 * the encounter is on the world the tick after the cadence records it.
 */
function stepSurvivalCadence(sim: Sim, scratch: StageScratch): void {
  const { world } = sim;
  if (world.stage.mode !== "survival") return;
  // D-682: a defense run has its own boss rounds; the Survival cadence stays silent.
  if (sim.defense !== undefined) return;

  stepSurvivalBossCadence(
    scratch.survival,
    world.stage.mode,
    1, // one fixed timestep (02 §3.1, R-1.1)
    world.run.runTimeS,
    scratch.survivalBoss,
  );

  // `06` §7.8's two boss fields are mirrored onto the director state **every**
  // tick, not only on the tick a boss spawns.
  //
  // The mirror is written unconditionally, not only after the first boss fires:
  // otherwise the world would disagree with the cadence for the whole first period, because `createSurvivalCadenceState` seeds
  // `nextSurvivalBossAtS` at one full period (`R-1.12`'s 180 s) while
  // `world.budget` would keep the director's initial `0`. Both are hashed, so the
  // run's `R-16.5` digest would carry the stale value.
  //
  // `bossesSpawned` has no director counterpart (`SpawnDirectorState` lives in
  // `src/sim/spawn/**`) and stays on the cadence; it is not claimed to be a `world.budget` field.
  world.budget.nextSurvivalBossAtS = scratch.survival.nextSurvivalBossAtS;
  world.budget.bossCycleIndex = scratch.survival.bossCycleIndex;
}

/** The `StageSystem` descriptor (`02` §5.1/§5.3 row 15, `R-14.3`). */
export const StageSystem: SystemDef = {
  id: "StageSystem",
  // `02` §5.3 rank 15 — after `BossSystem` (1300) and before `RewardSystem`
  // (1400): the stage machine reads this tick's boss death, and the reward row
  // then reads the stage state the machine just moved. 1350 is `ORDER_GAP / 2`
  // and collides with none of the fourteen occupied keys.
  order: 1350,
  // `R-14.3`: tick in RUN_ACTIVE, BOSS_INTRO and REGION_TRANSITION; frozen in
  // LEVEL_UP, PAUSED and RUN_RESULTS. BOOTSTRAP has no column, so no bit.
  phaseMask: phaseMask("RUN_ACTIVE", "BOSS_INTRO", "REGION_TRANSITION"),
  needsRender: false,
  run(sim: Sim): void {
    const { world } = sim;
    const fsm = world.stage;
    const scratch = scratchFor(sim);

    // `R-1.12`: Survival's cadence runs on run time in the mode's live phase.
    // Classic skips this entirely and uses the region machine below.
    if (fsm.mode === "survival") {
      stepSurvivalCadence(sim, scratch);
      return;
    }

    if (isRunComplete(fsm)) return;

    const region = currentRegion(fsm);

    switch (fsm.state) {
      case "REGION_ENTER":
      case "WAVE_ACTIVE":
      case "WAVE_COMPLETE": {
        // `R-1.6`/`R-11.17`: the wave clock. It owns the
        // `WAVE_COMPLETE → REGION_COMPLETE` beat when the last wave's pause
        // elapses, so the `REGION_COMPLETE` exit is handled on the *next* tick —
        // which is honest rather than a same-tick special case: the region is
        // complete, and "what completes it" is decided from that state.
        stepStageClock(fsm, 1);
        break;
      }
      case "REGION_COMPLETE": {
        // `07` §8.1's exit, resolved through the keyed lookup (NS-1: never a
        // `kind` comparison). A `wave` region goes straight to a portal; a
        // `wave_gate` region must kill its Guardian first.
        const exit = regionCompleteExit(region.kind);
        if (exit === "PORTAL_SPAWNED") {
          openPortal(fsm, scratch, region);
        } else if (exit === "GATE_ENCOUNTER") {
          fsm.state = "GATE_ENCOUNTER";
        } else {
          // `final_boss`: a region with no waves and no portal never reaches
          // `REGION_COMPLETE` in `07` §8.2's flow, so this is unreachable in a
          // legal run. The honest response is the state the table names rather
          // than a silent no-op that would strand the run.
          fsm.state = exit;
        }
        break;
      }
      case "GATE_ENCOUNTER": {
        // A gate that bears a portal (the Guardian's) opens it on the boss's death. The
        // final gate bears none: its boss's death is the run's victory (`R-1.11(a)`),
        // resolved by the same step that fired the gate.
        if (shouldSpawnPortal(region.kind)) {
          stepGateEncounter(sim, scratch, region);
        } else {
          stepFinalRegion(sim, scratch, region);
        }
        break;
      }
      case "PORTAL_SPAWNED":
      case "PORTAL_CHARGING": {
        stepPortal(sim, scratch, region);
        break;
      }
      case "FINAL_REGION": {
        stepFinalRegion(sim, scratch, region);
        break;
      }
      case "REGION_TRANSITION": {
        // The transition is performed `completeRegionTransition`, in the tick the
        // charge completes; the state is not held across ticks because the
        // session's own `REGION_TRANSITION` is the freeze (R-13.5), not this
        // state. Reaching here means a transition was interrupted, which is a
        // defect worth naming rather than silently recovering from.
        throw new Error(
          "sim/systems/stage-system: StageFsm entered REGION_TRANSITION (violates R-13.5) — the " +
            "region swap completes within the tick the portal activates, so this state is " +
            "transient and must never be observed at the top of a tick.",
        );
      }
      case "RUN_COMPLETE": {
        // Handled by the `isRunComplete` early return above; listed so the switch
        // is exhaustive over `StageState` and a new state is a compile error.
        break;
      }
    }
  },
};

/**
 * The `Boss` store the world must carry for this system to read a gate death.
 *
 * Exported so a test can assert the two facts that make this integration real
 * rather than nominal: the world has the store (so `bossEncountersFor` does not
 * throw) and `gateBossDefeated` is reading it rather than returning a constant.
 */
export { bossStoreFor };

/** `R-1.9` — re-exported so a caller needs one import for the portal's charge. */
export { PORTAL_CHARGE_TICKS_REQUIRED, PORTAL_TOTAL_TICKS };
