/**
 * `sim/progression` — the run's progression layer (L2): the `R-9.x` XP/orb rules,
 * the `R-9.8` level-up state machine, the run-start loadout wiring and the
 * `R-10.11` application seam. Re-exports by name only (`10` §4.1).
 *
 * `05-progression-meta.md` owns the run-scoped progression state; this module is
 * its sim implementation. The offer *generation* it calls lives in
 * `sim/upgrades` and the per-category mutation in `sim/upgrades/apply`.
 */

export { XP_CURVE, xpToNext } from "./xp-curve";
export {
  ESSENCE_RUN_COMPLETE_PER_REGION,
  ESSENCE_SOURCES,
  SURVIVAL_ESSENCE_DIVISOR,
  attributeEssence,
  bankEssence,
  createEssenceLedger,
  essenceFor,
  emitEssenceBanked,
  essenceLedgerTotal,
  settleRunEssence,
} from "./essence-ledger";
export type {
  EssenceBank,
  EssenceBankedAt,
  EssenceSettleInput,
  EssenceSource,
} from "./essence-ledger";
export {
  awardXp,
  clearOffer,
  createRunProgression,
  deliverLevelUpSelection,
  discardLevelUp,
  forceLevelUp,
  recordBossDefeated,
  recordKill,
  retainOffer,
  spawnXpOrbs,
  spawnHealGlobe,
  stepOrbCollection,
} from "./run-progression";
export type {
  AppliedUpgradeCount,
  EmitEvent,
  LevelUpSelection,
  LevelUpState,
  RunProgression,
} from "./run-progression";
export { advanceLevelUpFsm, openChoiceSource } from "./level-up";
export type { ChoiceSource, LevelUpContext, SessionPhase } from "./level-up";
export {
  BASIC_ATTACK_INTERVAL_FLOOR_TICKS,
  applyRunBuff,
  derivedStatBlock,
  expireRunBuffs,
  foldRunStartEntries,
  runBasicAttackIntervalFactor,
  runClassDamagePct,
  runEvadeChance,
  runSkillCooldownFactor,
  runCritChance,
  runCritMultiplier,
  runDamageFlat,
  runDamagePctPool,
  runDamageReduction,
  runHealthRegenPerSecond,
  runHealingEffectiveness,
  runMaxHealthFlat,
  runMaxHealthMeta,
  runMaxHealthPct,
  runDashDistanceMult,
  runDashDistancePct,
  runDashRechargePct,
  runMoveSpeedFactor,
  runMoveSpeedPct,
  sumRunModifiers,
} from "./derived-stats";
export type { RunEntry } from "./derived-stats";
export {
  EMPTY_META_STATS,
  META_STAT_KEYS,
  META_STAT_TERM_MAX,
  metaStatsFromLevels,
  resolveMetaStats,
} from "./meta-stats";
export type { MetaLevels, ResolvedMetaStats } from "./meta-stats";
export { evaluateUnlocks } from "./unlock-eval";
export type { UnlockEvalInput } from "./unlock-eval";
export {
  fireGrantedTriggers,
  grantedShieldCap,
  grantedShieldDrainPerSecond,
} from "./granted-triggers/registry";
export type { TriggerRuntime } from "./granted-triggers/registry";
export { startRunLoadout } from "./loadout";
// `publishStartingLoadout` / `loadoutAbilitiesAreLoaded` are
// deliberately **NOT** re-exported here. Adding them to this barrel re-exports
// `./start-loadout-caller` → `./loadout` → `sim/abilities`' barrel →
// `ability-system` → `sim/bootstrap`, which is a real `no-circular` violation. The consumer is
// `sim/bootstrap` itself, and a barrel that reaches back into the module which
// imports it cannot be the edge. `bootstrap.ts` imports the leaf directly, the
// same way it already imports `./progression/run-progression`.
export { ensureProgression, progressionFor } from "./world-progression";
// `10-modules.md` §3.1 — the immutable `RunResult` payload (`R-1.11`, `R-1.13`,
// `R-15.4`) — the terminal payload a replay ends with.
export {
  KILLS_NOT_TALLIED,
  RULEBOOK_OUTCOME,
  RUN_OUTCOMES,
  buildRunResult,
  finalizeRunEssence,
  regionsClearedFor,
  runOutcomeFor,
  unlocksEarnedFor,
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
  stepOrbFlee,
  stepOrbMagnetAndPickup,
  xpRegionIndex,
} from "./xp-orb";
export type { MagnetState, OrbFleeBounds, OrbState } from "./xp-orb";
export {
  BANISHES_BASE,
  SKIP_ESSENCE,
  DEFAULT_DROP_COUNT,
  DEFAULT_ESSENCE_DROP_CHANCE,
  LEVEL_UP_GRACE_TICKS,
  MAGNET_PULL_SPEED_MPS,
  MAGNET_RADIUS_MULT,
  ORB_RADIUS_M,
  PICKUP_RADIUS_BASE_M,
  PLAYER_LEVEL_CAP,
  SURVIVAL_SCORE_PER_SECOND,
  XP_BASE,
  XP_EXPONENT,
  XP_LINEAR,
  XP_ORB_VALUE_TO_ESSENCE,
  XP_PER_TIER,
  XP_REGION_MULTIPLIER_SLOPE,
} from "./constants";
