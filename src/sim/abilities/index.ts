/**
 * `sim/abilities` — the runtime ability layer (L2): the instance, the slot
 * layout and the behaviour-registry seam. Re-exports by name only (`10` §4.1).
 *
 * The firing path (cooldowns, interval/cooldown triggers, fire ordering) is M3
 * T42 and lives in `sim/systems/ability-system.ts`; this task ships the state
 * that path mutates.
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

export {
  compareBySlotThenDefId,
  isTriggerReady,
  multiHitTickOffsets,
  orderActiveInstances,
  planFires,
  tickAbilityCooldowns,
} from "./firing";

export { applyAbilityStatuses } from "./status-application";
export type {
  AbilityDefLookup,
  ApplyStatusSink,
  StatusApplicationContext,
} from "./status-application";

export { AbilitySystem, abilitySlotsFor, setAbilitySlots } from "./ability-system";
