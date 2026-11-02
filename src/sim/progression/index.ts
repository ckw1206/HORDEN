/**
 * `sim/progression` — the run's progression layer (L2): the `R-9.x` XP/orb rules,
 * the `R-9.8` level-up state machine, the run-start loadout wiring and the
 * `R-10.11` application seam. Re-exports by name only (`10` §4.1).
 *
 * `05-progression-meta.md` owns the run-scoped progression state; this module is
 * its sim implementation. The offer *generation* it calls lives in
 * `sim/upgrades` (T44) and the per-category mutation in `sim/upgrades/apply`.
 */

export { XP_CURVE, xpToNext } from "./xp-curve";
export {
  awardXp,
  createRunProgression,
  deliverLevelUpSelection,
  discardLevelUp,
  spawnXpOrbs,
  stepOrbCollection,
} from "./run-progression";
export type {
  AppliedUpgradeCount,
  EmitEvent,
  LevelUpSelection,
  LevelUpState,
  RunProgression,
} from "./run-progression";
export { advanceLevelUpFsm } from "./level-up";
export type { LevelUpContext, SessionPhase } from "./level-up";
export { derivedStatBlock } from "./derived-stats";
export { startRunLoadout } from "./loadout";
// `task-15` Seam 4's `publishStartingLoadout` / `loadoutAbilitiesAreLoaded` are
// deliberately **NOT** re-exported here. Adding them to this barrel re-exports
// `./start-loadout-caller` → `./loadout` → `sim/abilities`' barrel →
// `ability-system` → `sim/bootstrap`, which is a real `no-circular` violation that
// `depcruise` caught as 8 errors (measured; baseline is 0). The consumer is
// `sim/bootstrap` itself, and a barrel that reaches back into the module which
// imports it cannot be the edge. `bootstrap.ts` imports the leaf directly, the
// same way it already imports `./progression/run-progression`.
export { ensureProgression, progressionFor } from "./world-progression";
// `10-modules.md:386` — the immutable `RunResult` payload (`R-1.11`, `R-1.13`,
// `R-15.4`). Added by M6 B3; the module did not exist before it, so nothing in
// the tree could build the terminal payload a replay ends with.
export {
  KILLS_NOT_TALLIED,
  RULEBOOK_OUTCOME,
  RUN_OUTCOMES,
  buildRunResult,
  runOutcomeFor,
} from "./run-result";
export type {
  BuildRunResultInput,
  EssenceBySource,
  RunOutcome,
  RunResult,
  StoredRunOutcome,
} from "./run-result";
export {
  dropCountFor,
  effectivePickupRadius,
  magnetRadius,
  orbValueAtSpawn,
  stepOrbMagnetAndPickup,
} from "./xp-orb";
export type { MagnetState, OrbState } from "./xp-orb";
export {
  BANISHES_BASE,
  CHOICE_COUNT,
  DEFAULT_DROP_COUNT,
  DEFAULT_ESSENCE_DROP_CHANCE,
  LEVEL_UP_GRACE_TICKS,
  MAGNET_PULL_SPEED_MPS,
  MAGNET_RADIUS_MULT,
  ORB_RADIUS_M,
  PICKUP_RADIUS_BASE_M,
  PLAYER_LEVEL_CAP,
  REROLLS_BASE,
  SKIP_ESSENCE,
  SURVIVAL_SCORE_PER_SECOND,
  XP_BASE,
  XP_EXPONENT,
  XP_LINEAR,
  XP_ORB_VALUE_TO_ESSENCE,
  XP_PER_TIER,
  XP_REGION_MULTIPLIER_SLOPE,
} from "./constants";
