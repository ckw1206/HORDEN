/**
 * `sim/stage/transition` — the between-region transition (`10` §3.2's
 * `sim/stage/transition` row; `01` R-13.5; `07` §10). Public export:
 * {@link transitionRegion}.
 *
 * **`R-13.5`, quoted.** *"On activation the sim enters `REGION_TRANSITION`: the
 * current region's arena is torn down (entities despawned, pools retained), the
 * player is placed at the new region's `playerStart`, the forced level-up
 * (R-1.10) runs, and the sim returns to `RUN_ACTIVE`. Persistent run state (build,
 * level, XP, Essence, cooldowns) carries over; region-scoped state (alive
 * enemies, hazards, wave index, boss FSM) resets."*
 *
 * **`07` §10.1's seven steps, in order.** This module implements the sequence as
 * a **single pure function** over a region pair plus the stage machine, so the
 * order is a property of the code rather than of a caller's discipline:
 *
 * | # | Step | Where |
 * |---|---|---|
 * | 1 | Emit `RegionTransitionStarted` | {@link TransitionOutcome.events}, first |
 * | 2 | Freeze gameplay (session `REGION_TRANSITION`) | {@link TransitionOutcome.sessionPhase} |
 * | 3 | Tear down old region (despawn entities, retain pools) | {@link tearDownRegion} |
 * | 4 | Load new region, place player at `playerStart` | {@link loadRegion} |
 * | 5 | Run forced region-clear level-up (`R-1.10`) | {@link TransitionOutcome.forcedLevelUp} |
 * | 6 | Apply region difficulty step for regions 2 and 3 (`R-1.10`) | {@link TransitionOutcome.difficultyStep` |
 * | 7 | Emit `RegionTransitionCompleted`; session → `RUN_ACTIVE` | {@link TransitionOutcome.events}, last |
 *
 * Steps 1 and 7 are **event records in the outcome**, in order, rather than calls
 * into an event sink: the sink is the `StageSystem`'s to write (`02` §8), and
 * keeping this function pure is what makes the sequence unit-testable and the
 * ordering assertable. A caller that emits them out of order fails the test that
 * reads {@link TransitionOutcome.events} back.
 *
 * **`R-1.10`'s award lands here, exactly once per entry.** Step 5 is the portal
 * entry, so this is the one place {@link grantRegionClearAward} is called — and it
 * is **not** called for a third time, because region 3 is the last region (`R-1.4`)
 * and no node after it has a portal (`07` §11).
 *
 * **Determinism (`AGENTS.md` §4).** No `Math.random`, no wall clock, no iteration
 * order: every input is an authored record field or an integer from the stage
 * machine.
 */

import { BOSS_TRIGGER_RADIUS_M } from "@/content/hazards";
import type { RegionDef, RegionKind, VerdantRegionId } from "@/content/maps/verdant_wilds";

import { grantRegionClearAward, type StageFsm, type StageState } from "./stage-fsm";

/**
 * `R-1.10` — `ESSENCE_REGION_CLEAR`, re-exported from its declaration site in
 * `sim/stage/stage-fsm` so a consumer of the transition (which is where the award
 * is granted) can read the value and the outcome's {@link TransitionOutcome.essenceBanked}
 * from one module.
 */
export { ESSENCE_REGION_CLEAR } from "./stage-fsm";

/**
 * `07` §8.2 — the state a region is entered in, by region kind.
 *
 * A **keyed lookup**, not a `kind` comparison (`10` §9 NS-1). It is exhaustive
 * over {@link RegionKind}, so a fourth region kind is a compile error naming this
 * table rather than a silent fallthrough into a wrong entry state.
 *
 * A `wave` or `wave_gate` region enters `REGION_ENTER` and starts its waves; a
 * `final_boss` region has no waves (`R-1.4`) and enters `FINAL_REGION`, where it
 * waits for the `R-13.6` trigger radius.
 */
const KIND_ENTRY_STATE: Readonly<Record<RegionKind, StageState>> = {
  wave: "REGION_ENTER",
  wave_gate: "REGION_ENTER",
  final_boss: "FINAL_REGION",
};

/**
 * `07` §10.1 — the two events the transition brackets its steps with, as a closed
 * union carrying the payloads `07` §9.4 names.
 *
 * `RegionTransitionStarted { fromRegion, toRegion }` is `07` §9.4's; the completed
 * event's matching payload keeps the pair symmetric so a consumer can correlate
 * them without a second lookup.
 */
export type TransitionEvent =
  | {
      readonly kind: "RegionTransitionStarted";
      readonly fromRegion: VerdantRegionId;
      readonly toRegion: VerdantRegionId;
    }
  | {
      readonly kind: "RegionTransitionCompleted";
      readonly fromRegion: VerdantRegionId;
      readonly toRegion: VerdantRegionId;
    };

/**
 * `07` §10.1 step 2 — the session phase the transition freezes gameplay into.
 *
 * Exported as a constant rather than spelled at the call site so the "session
 * `REGION_TRANSITION`" assertion in `07` §10.1 and `R-14.3`'s matrix has one
 * textual home in this module.
 */
export const TRANSITION_SESSION_PHASE = "REGION_TRANSITION";

/**
 * The outcome of one region transition, as plain data (`07` §10.1's seven steps).
 *
 * A returned record rather than mutations on a `World`, so the sequence is
 * assertable without a world and the caller (the registered `StageSystem`) decides
 * what to apply. Every field traces to a step number in the doc comment above.
 */
export interface TransitionOutcome {
  /** Step 1 then step 7, in that order (`07` §10.1). */
  readonly events: readonly TransitionEvent[];
  /** Step 2 — the session phase the caller must set (`R-14.3`'s `REGION_TRANSITION`). */
  readonly sessionPhase: string;
  /** Step 3 — the region that was torn down. */
  readonly tornDownRegionId: VerdantRegionId;
  /** Step 4 — the region now loaded, and the anchor the player is placed at. */
  readonly loadedRegionId: VerdantRegionId;
  readonly playerStart: { readonly x: number; readonly y: number; readonly z: number };
  /**
   * Step 5 — `R-1.10`'s forced level-up, or `null` when this transition is the
   * region-3 entry... which cannot occur (region 3 is entered as the *second*
   * portal entry, and it does grant the award for entering it). `null` therefore
   * only ever means "the caller asked for a non-portal-entry transition", which
   * {@link transitionRegion} refuses outright.
   */
  readonly forcedLevelUp: boolean;
  /**
   * Step 5's Essence, banked by the caller (`R-9.3`: *"Essence is banked, not
   * dropped"*). Equal to {@link ESSENCE_REGION_CLEAR} for a portal entry.
   */
  readonly essenceBanked: number;
  /**
   * Step 6 — the `R-11.5` region-multiplier step for the newly loaded region.
   *
   * `R-13.3`/`07` §10.5: `regionMult = 1 + 0.25 × (regionIndex − 1)`, so region 1
   * → `1.00`, region 2 → `1.25`, region 3 → `1.50`. Derived from `R-13.3`'s
   * formula, **not** a per-region table: `R-13.3` forbids any other per-region
   * multiplier, and a table would be the second place the step could drift.
   */
  readonly difficultyStep: number;
  /**
   * `07` §10.2 — the run state that **carries over** the boundary, as named
   * fields. The caller must preserve these; the reset half is
   * {@link regionScopedReset}.
   *
   * Listed as names rather than values because this module cannot read the run's
   * build/level/XP/Essence (that state is `sim/progression`'s, and importing it
   * upward would be an `IR-8` cycle). The names are `07` §10.2's table, verbatim,
   * and the test asserts the split is exactly that table — which is the checkable
   * half of the contract.
   */
  readonly preserved: readonly string[];
  /** `07` §10.2 — the region-scoped state that **resets**. */
  readonly reset: readonly string[];
}

/**
 * `07` §10.2 — the preserved half of the boundary, verbatim from its table.
 *
 * *"Player health and current shield, Player level and banked XP, Essence banked
 * so far, Owned abilities/passives/ultimate/levels/evolution state, Per-ability
 * cooldowns and cooldown-in-progress, Ultimate cooldown state, Pending level-up
 * banked XP, Permanent-upgrade-derived stats."*
 */
export const PRESERVED_ACROSS_BOUNDARY: readonly string[] = [
  "playerHealthAndShield",
  "playerLevelAndBankedXp",
  "essenceBanked",
  "ownedAbilitiesAndEvolutions",
  "abilityCooldowns",
  "ultimateCooldown",
  "pendingLevelUpBankedXp",
  "permanentUpgradeStats",
];

/**
 * `07` §10.2 — the reset half of the boundary, verbatim from its table.
 *
 * *"Alive enemies, Wave index, Region hazards and obstacles, Boss FSM, Summons,
 * Active player status effects, Uncollected orbs and pickups, Static geometry of
 * the old region."*
 */
export const RESET_AT_BOUNDARY: readonly string[] = [
  "aliveEnemies",
  "waveIndex",
  "regionHazardsAndObstacles",
  "bossFsm",
  "summons",
  "playerStatusEffects",
  "uncollectedPickups",
  "regionStaticGeometry",
];

/**
 * `07` §10.2 — the region-scoped state that resets, as a named list for the
 * caller's teardown step. Identical to {@link RESET_AT_BOUNDARY}; exposed under
 * this name because step 3's *job* is the reset half, and a caller reading
 * `regionScopedReset` should not have to know it is looking at the boundary table.
 */
export const regionScopedReset = RESET_AT_BOUNDARY;

/**
 * `R-11.5`/`R-13.3` — the region difficulty step at a region index.
 *
 * *"`regionMult = 1 + 0.25 × (regionIndex − 1)`"* (`07` §10.5). One formula, one
 * site; `R-13.3` forbids any other per-region hidden multiplier, so nothing else
 * may add to this. The `0.25` is the coefficient `R-11.5` fixes, written here
 * because `R-11.5` states it inline in the scalar's own formula and no constant
 * declaration site for it exists in `src/` yet.
 */
export function regionDifficultyStep(regionIndex: number): number {
  return 1 + 0.25 * (regionIndex - 1);
}

/**
 * `R-13.5` step 3 — the old region's teardown: entities despawned, **pools
 * retained**.
 *
 * Pools are retained because `R-13.5` says so parenthetically and because
 * re-creating them at each boundary would be per-boundary allocation
 * (`AGENTS.md` §4's no-hot-path-allocation rule: a boundary is a tick). This
 * function returns the reset list rather than performing the despawn, because the
 * despawn is `sim/ecs/lifecycle`'s (`10` §3.2) and this module must not import a
 * sibling's internals.
 */
export function tearDownRegion(region: RegionDef): readonly string[] {
  void region;
  return RESET_AT_BOUNDARY;
}

/**
 * `R-13.5` step 4 — the new region's load: its static colliders, spawn anchors and
 * hazards, and the `playerStart` the player is placed at.
 *
 * Returns the placement rather than writing it, because the player entity is
 * `sim/player`'s; the transition's contract is the *point*, and asserting the
 * point is what the test does.
 */
export function loadRegion(region: RegionDef): {
  readonly bounds: RegionDef["bounds"];
  readonly spawnAnchors: RegionDef["spawnAnchors"];
  readonly hazards: RegionDef["hazards"];
  readonly playerStart: RegionDef["playerStart"];
  readonly obstacles: RegionDef["obstacles"];
  readonly elevation: RegionDef["elevation"];
} {
  return {
    bounds: region.bounds,
    spawnAnchors: region.spawnAnchors,
    hazards: region.hazards,
    playerStart: region.playerStart,
    obstacles: region.obstacles,
    elevation: region.elevation,
  };
}

/**
 * `07` §10.1 step 4 + `R-13.6` — the boss trigger radius of the region now loaded.
 *
 * Authored on the region's `bossArena` (`07` §2.4), which the validator permits
 * only on a `final_boss` region. `R-13.6` fixes the value; this reads the region's
 * own field so an unauthored region reports "no gate" rather than a default
 * radius.
 */
export function bossTriggerRadiusFor(region: RegionDef): number | null {
  return region.bossArena?.triggerRadiusM ?? null;
}

/**
 * `R-13.6` — `BOSS_TRIGGER_RADIUS_M`, re-exported from its L1 declaration site so a
 * consumer of the transition needs one import for the final-gate number.
 */
export { BOSS_TRIGGER_RADIUS_M };

/**
 * Perform the region transition (`R-13.5`, `07` §10.1).
 *
 * **Mutates only the stage machine** — its state, region index and id, wave clock
 * and the `R-1.10` award counter — and returns everything else as data for the
 * caller to apply. That split is deliberate: this module owns *the sequence*, the
 * world owns the entities.
 *
 * **The `R-1.10` award is granted here, once, for a portal entry.** It is *not*
 * granted when the destination is one the run reaches without a portal — and
 * because region 3 is entered *through* a portal (region 2's), region 3's entry
 * **does** grant the second award. The third award never happens: after region 3
 * there is no further portal (`R-1.4`, `07` §11's *"no node after step 12 has a
 * portal"*), so {@link transitionRegion} is never called a third time, and
 * {@link grantRegionClearAward} throws if it is.
 *
 * @param fsm the stage machine, mutated in place.
 * @param from the region being left.
 * @param to the region being entered.
 * @throws Error when `to` is not the next region in `R-13.1`'s order. A transition
 *   that skips or repeats a region would make `R-1.10`'s exactly-twice arithmetic
 *   unprovable, so it is refused rather than performed.
 */
export function transitionRegion(fsm: StageFsm, from: RegionDef, to: RegionDef): TransitionOutcome {
  if (fsm.mode === "survival") {
    throw new Error(
      `sim/stage: transitionRegion called in survival mode (violates R-1.12) — survival has no regions and no portals, so it never transitions.`,
    );
  }

  const expectedIndex = fsm.regionIndex + 1;
  if (to.regionIndex !== expectedIndex) {
    throw new Error(
      `sim/stage: transition from region ${fsm.regionIndex} ("${from.id}") to region ${to.regionIndex} ("${to.id}") is not sequential (violates R-13.2/R-13.5) — the next region must be index ${expectedIndex}, so a skipped or repeated region cannot make R-1.10's exactly-twice arithmetic unprovable.`,
    );
  }

  // --- Step 1: emit RegionTransitionStarted (07 §10.1). ---
  const started: TransitionEvent = {
    kind: "RegionTransitionStarted",
    fromRegion: from.id,
    toRegion: to.id,
  };

  // --- Step 2: freeze gameplay; the session goes REGION_TRANSITION (§10.1). ---
  // --- Step 3: tear the old region down, retaining pools (§10.1, R-13.5). ---
  tearDownRegion(from);

  // --- Step 4: load the new region and place the player (§10.1, R-13.5). ---
  const loaded = loadRegion(to);

  // --- Step 5: R-1.10's forced region-clear level-up, plus ESSENCE_REGION_CLEAR. ---
  // This is the portal entry, so the award is granted exactly once here.
  const essenceBanked = grantRegionClearAward(fsm);

  // --- Step 6: the R-11.5 region-difficulty step for the new region (§10.5). ---
  const difficultyStep = regionDifficultyStep(to.regionIndex);

  // The stage machine moves to the new region's entry, with region-scoped state
  // reset (07 §10.2) and run-persistent state untouched.
  fsm.regionIndex = to.regionIndex;
  fsm.regionId = to.id;
  fsm.waveIndex = 0;
  fsm.waveElapsedTicks = 0;
  fsm.interWavePauseTicks = 0;
  fsm.finalGateTriggered = false;
  fsm.portalLive = false;
  fsm.portalChargeTicks = 0;
  // `07` §8.2: region 3 is the final-boss region and enters `FINAL_REGION`; a wave
  // region enters `REGION_ENTER` and starts its wave clock. Region 3 has no waves
  // (`R-1.4`), so its entry state is decided by whether the region runs a gate —
  // the keyed lookup, not a `kind` comparison (`10` §9).
  fsm.state = KIND_ENTRY_STATE[to.kind];

  // --- Step 7: emit RegionTransitionCompleted (07 §10.1). ---
  const completed: TransitionEvent = {
    kind: "RegionTransitionCompleted",
    fromRegion: from.id,
    toRegion: to.id,
  };

  return {
    events: [started, completed],
    sessionPhase: TRANSITION_SESSION_PHASE,
    tornDownRegionId: from.id,
    loadedRegionId: to.id,
    playerStart: loaded.playerStart,
    forcedLevelUp: true,
    essenceBanked,
    difficultyStep,
    preserved: PRESERVED_ACROSS_BOUNDARY,
    reset: RESET_AT_BOUNDARY,
  };
}
