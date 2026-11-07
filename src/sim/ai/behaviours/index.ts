/**
 * `sim/ai/behaviours` — the enemy behaviour-module barrel (`06` §3, `10` §4.1: a
 * module's entrypoint is the `index.ts` at its directory root). Re-exports by
 * name only, never `export *` (§4.1), and carries no logic.
 */

export {
  BEHAVIOURS,
  IMPLEMENTED_BEHAVIOUR_IDS,
  behaviourFactoryFor,
  createBehaviourRegistry,
  validateBehaviourRefs,
} from "./registry";
export type { BehaviourRefIssue, BehaviourRegistry } from "./registry";

export { makePursueMelee } from "./pursue-melee";
export { makeKiteRanged } from "./kite-ranged";
export { makeRushDetonate } from "./rush-detonate";
export { makeFleeLowHp } from "./flee-low-hp";

export { ZERO_INTENT } from "./behaviour";
export type {
  AggroState,
  AttackRequest,
  BehaviourFactory,
  BehaviourInput,
  BehaviourInstance,
  BehaviourIntent,
  BehaviourRng,
  BehaviourSpawnCtx,
  ExitReason,
  Neighbour,
  WorldReadApi,
} from "./behaviour";
