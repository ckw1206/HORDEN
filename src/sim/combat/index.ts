// `sim/combat` module barrel (`10-modules.md` §4.1: a module's entrypoint is the
// `index.ts` at its directory root; `no-deep-import-into-sim` requires a
// cross-module import to terminate here). Re-exports by name only, never
// `export *` (§4.1), and carries no logic.
export {
  DamageInstancePool,
  DAMAGE_INSTANCE_POOL_CAPACITY,
  createDamageInstance,
  resetDamageInstance,
} from "./damage-instance";
export type { DamageInstance } from "./damage-instance";

export { DamageQueue } from "./damage-queue";

export {
  FREEZE_IMMUNITY_TICKS,
  STATUS_MAX_INSTANCES,
  StatusContainer,
  StunState,
  canReceiveStatus,
  cleanse,
  instanceAppliesStatus,
  slowMagnitude,
} from "./status";
export type { StatusInstance, StatusSource, StatusWorldHooks } from "./status";
export { StatusStore } from "./status-store";
export { STATUS_EFFECT_REGISTRY, statusEffectDef } from "./status-effects/registry";
export type { StatusEffectDef } from "./status-effects/def";

export {
  MIN_DAMAGE,
  SHOCK_DAMAGE_TAKEN_PCT,
  VULN_DAMAGE_TAKEN_PCT,
  incomingMultiplier,
  runPipeline,
} from "./damage-pipeline";

export {
  CRIT_CHANCE_CAP,
  CRIT_MULT_CAP,
  DR_CAP,
  ELEMENTS,
  RESIST_CAP,
  RESIST_FLOOR,
  recomputeStatBlock,
} from "./stats";
export type { StatBase, StatBlock, StatKey, StatModifier, StatSourceKind } from "./stats";
