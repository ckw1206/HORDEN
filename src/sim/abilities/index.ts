/**
 * `sim/abilities` — the runtime ability layer (L2): the instance, the slot
 * layout and the behaviour-registry seam. Re-exports by name only (`10` §4.1).
 *
 * The firing path (cooldowns, interval/cooldown triggers, fire ordering,
 * multi-hit, `R-5.14` step-3 status application) lives in this
 * module's `firing`, `status-application` and `ability-system` files; the
 * registered system is listed in `sim/systems/registry`.
 */

export {
  AbilityInstance,
  cadenceTicksFor,
  createAbilityInstance,
  PASSIVE_SLOT,
  ULTIMATE_SLOT,
} from "./instance";
export type { SlotIndex } from "./instance";

export {
  assignActiveSlot,
  lowestFreeActiveSlot,
  isReplaceableSlot,
  replaceActiveSlot,
  replaceTargetValid,
  assignPassiveSlot,
  createStartingLoadout,
  isStartingSlot,
} from "./slots";
export type { AbilitySlots } from "./slots";

export { behaviorFactoryFor, createBehaviorRegistry } from "./behaviors/registry";
export type {
  Behavior,
  BehaviorContext,
  BehaviorFactory,
  BehaviorFactoryTable,
  BehaviorRegistry,
} from "./behaviors/registry";

// The production table (the seven `04` §4.1 rows) and the per-tick dispatch that
// invokes them. `projectile` is implemented; the other six throw a named error.
export {
  IMPLEMENTED_DELIVERY_KINDS,
  PRODUCTION_BEHAVIOR_TABLE,
  deliveryKindIsImplemented,
} from "./behaviors/table";
export {
  createFireScratch,
  fireInstance,
  fireScratchFor,
  productionBehaviorRegistry,
  setFireScratch,
} from "./behaviors/dispatch";
export type { FireScratch } from "./behaviors/dispatch";
export { homingTargetForMotion, projectileBehaviorFactory } from "./behaviors/projectile";
export type { ProjectileBehaviorContext, ProjectileEmission } from "./behaviors/projectile";
export { applyKnockback } from "./behaviors/area";
export {
  casterHandleFor,
  resolveFireAim,
  slotHasTarget,
  strategyUsesTargetRow,
  strategyYieldsTarget,
  targetHandleFor,
} from "./targeting-side";
export type { FireAim } from "./targeting-side";

export {
  compareBySlotThenDefId,
  isTriggerReady,
  isUltimateUsable,
  multiHitTickOffsets,
  orderActiveInstances,
  planFires,
  tickAbilityCooldowns,
} from "./firing";

export { applyAbilityStatuses, applyStatusRecords } from "./status-application";
export {
  activeArrowAttribute,
  arrowAttributeActingOn,
  arrowAttributeBounces,
  arrowAttributeBounceDamageMult,
  arrowAttributeStatuses,
  arrowAttributeTuning,
  attributeOfUpgrade,
} from "./arrow-attribute";
export type {
  AbilityDefLookup,
  ApplyStatusSink,
  StatusApplicationContext,
} from "./status-application";

export {
  AbilitySystem,
  abilitySlotsFor,
  setAbilitySlots,
  setAbilityTargetOracle,
} from "./ability-system";
export type { TargetOracle } from "./ability-system";

export {
  SUMMON_FACTION,
  SUMMON_TARGET_FILTER,
  SummonStore,
  expireSummons,
  summonStoreFor,
} from "./summon";
export type {
  SummonDestroySink,
  SummonFaction,
  SummonRow,
  SummonSpec,
  SummonTargetFilter,
} from "./summon";

export {
  cadenceMultiplierAt,
  cadenceTicksAtLevel,
  createAbilityStats,
  fillAbilityStats,
  statusChanceAddAt,
} from "./stats";
export type { AbilityStats } from "./stats";
export { resolveAbilityStats } from "./resolve-stats";
export type { AreaFire } from "./behaviors/area";
