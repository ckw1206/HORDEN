/**
 * `sim/boss` — the boss subtree barrel (`10` §3.1's `sim/boss`,
 * `10` §4.1, `15` §5; `06` §9, §10).
 *
 * **The split.** `sim/boss/**` holds the boss logic; the single registered
 * `SystemDef` is re-exported from the module that owns it, and
 * `sim/systems/registry` imports `BossSystem` from here. That mirrors
 * `sim/combat`, whose systems import their logic from the subtree rather than
 * growing a copy in `sim/systems/**` (`AGENTS.md` §3's one-file-one-job rule).
 *
 * **What a consumer needs.** A caller that starts an encounter needs
 * {@link startBossEncounter}; the registry needs {@link BossSystem}; a test needs
 * the FSM functions and the narrow {@link BossWorldView}. Everything else is
 * exported for the tests that hold each `R-12` rule to its implementation.
 */

export {
  BOSS_STATES,
  BOSS_TRANSITION_TICKS,
  advancePhaseAtMostOne,
  createBossFsmState,
  enrageIntervalMult,
  enrageSpeedMult,
  introTicksFor,
  isInvulnerable,
  isTargetable,
  moveWindows,
  phaseAt,
  stepBoss,
  targetPhaseIndex,
} from "./boss-fsm";
export type {
  BossFsmState,
  BossState,
  BossStepResult,
  BossWorldView,
  MovePhase,
  MoveWindows,
} from "./boss-fsm";

export { drawMove, eligibleMoves, stepMoveScheduler } from "./boss-move-scheduler";
export type { MoveCandidate, SchedulerStep } from "./boss-move-scheduler";

export {
  BOSS_HALVED_STATUSES,
  BOSS_IMMUNE_STATUSES,
  BOSS_POISE,
  applyBossHalving,
  bossDamageProfile,
  damageCapPerHitFor,
  debuffMultiplierFor,
  effectiveShockPct,
  effectiveVulnPct,
  incomingMultiplierFor,
  isDamageLocked,
  isKnockbackImmune,
  isStatusRefused,
  isStunImmune,
} from "./boss-damage-rules";
export type { BossDamageProfile, BossFsmStateLike } from "./boss-damage-rules";

// The boss damage bridge (`R-12.1`, `R-12.2`, `R-12.10`, `R-8.11`). The write
// that makes `gateBossDefeated` reachable, reusing the pipeline rather than
// adding a second damage path.
export { applyBossDamagePolicy, recordBossDamage } from "./boss-target-damage";
export type { BossTargetEncounter, BossTargetInstance } from "./boss-target-damage";

export { bossDamageMult, bossHealthMult, damageMultWith, scaleBossStats } from "./boss-scaling";
export { appendAddRequests } from "./boss-adds";
export type { AddRequestBuffer } from "./boss-adds";
export { realiseAdds, resolveEruption } from "./boss-effects";
export {
  aimBossDuringWindup,
  bossStepMetres,
  canBossWalk,
  stepBossMovement,
  stopDistanceFor,
} from "./boss-movement";
export type { BossMoveEnv, BossTransformView } from "./boss-movement";
export { BOSS_MOVE_BEHAVIOURS, bossMoveDamage, resolveBossMove } from "./boss-move-behaviours";
export type { BossMoveContext, BossMoveShapeTest } from "./boss-move-behaviours";
export type { ScaledBossStats } from "./boss-scaling";

export {
  armBossRift,
  createArenaState,
  raisePhaseHazards,
  raiseSlamZone,
  stepArena,
} from "./arena-mechanics";
export type { ActiveHazard, ArenaState, ArenaStepResult, RiftEmission } from "./arena-mechanics";

export { clampBudgetToCap, isBudgetWithinCap, resolveSummon, summonHeadroom } from "./boss-summons";
export type { SummonRequest, SummonResolution } from "./boss-summons";

export {
  createBossRewardState,
  emitBossDefeated,
  emitBossDied,
  resolveBossRewards,
} from "./boss-rewards";
export type { BossRewardResult, BossRewardState, BossRunOutcome } from "./boss-rewards";

export {
  BOSS_SYSTEM_ORDER,
  BOSS_SYSTEM_PHASE_MASK,
  BOSS_ROW_FIELDS,
  BOSS_DESIGN_ROW_NAMES,
  BOSS_ROW_REACHES_DESIGN_NAMES,
  BossSystem,
  armEncounterMechanics,
  bossDefById,
  bossEncountersFor,
  bossStoreFor,
  bossWorldViewFor,
  raiseSummonBurst,
  reapSummonLedger,
  startBossEncounter,
  stepBossEncounters,
  worldEnemiesAliveFor,
} from "./boss-system";
export type { BossEncounter, BossSummonLedger, BossRowField, BossStoreHost } from "./boss-system";

export { BossStore } from "./boss-store";
export type { BossRow } from "./boss-store";
