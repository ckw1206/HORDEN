/**
 * `sim/hash` — the `R-16.5` replay state hash (`02` §7.4, `01` R-16.5). The
 * barrel re-exports by name only, never `export *` (`10-modules.md` §4.1), and
 * carries no logic.
 */
export { stateHash, type Progression } from "./state-hash";
export {
  STORE_STATUS,
  OWED_STORES,
  requiredStores,
  owedStores,
  type StoreStatus,
  type ClassifiedStoreName,
} from "./store-construction";
export {
  HASH_STORE_ORDER,
  HASHED_FIELDS,
  WORLD_FIELD_PLACEMENT,
  WORLD_FOLD_STEP_ORDER,
  RUN_PROGRESSION_PLACEMENT,
  ABILITY_SLOTS_PLACEMENT,
  ABILITY_SLOTS_FOLD_ORDER,
  ABILITY_SLOTS_ORDER_COMPLETE,
  RUN_PROGRESSION_FOLD_ORDER,
  RUN_PROGRESSION_ORDER_COMPLETE,
  WORLD_FIELD_FOLD_ORDER,
  WORLD_FIELD_ORDER_COMPLETE,
  RUN_STATE_PLACEMENT,
  RUN_STATE_PLACEMENT_COMPLETE,
  ROUND_STATE_PLACEMENT,
  ROUND_STATE_PLACEMENT_COMPLETE,
  hashedFieldsFor,
  hashedRowFieldsFor,
  foldFieldNamesFor,
  STORE_ROW_FIELD_NAMES,
  STORE_EXTRA_ROW_FIELDS,
  type HashedStoreName,
  type HashedWorldField,
  type HashedRunProgressionField,
  type HashedAbilitySlotsField,
  type HashedRunStateField,
  type HashedRoundStateField,
  type ClassifiedWorldField,
  type ClassifiedRunProgressionField,
  type ClassifiedAbilitySlotsField,
  type ClassifiedRunStateField,
  type ClassifiedRoundStateField,
  type RunProgressionFoldField,
  type RunProgressionFieldPlacement,
  type AbilitySlotsFieldPlacement,
  type RunStateFieldPlacement,
  type WorldMemberPlacement,
  type WorldFieldPath,
  type WorldFoldStep,
} from "./hashed-fields";
export {
  ABILITY_INSTANCE_FOLD,
  APPLIED_COUNT_FOLD,
  ATTACK_REQUEST_FOLD,
  BEHAVIOUR_INTENT_FOLD,
  ENEMY_AI_RECORD_FOLD,
  ENEMY_AI_TABLE_FOLD,
  NEIGHBOUR_FOLD,
  ORB_FOLD,
  SPAWN_REQUEST_BUFFER_FOLD,
  STAT_MODIFIER_FOLD,
  UNSTICK_STATE_FOLD,
  VEC3_FOLD,
} from "./record-folds";
export { defineRecordFold, foldRecordFields, recordFoldFor } from "./record-fold";
export type { RecordFieldFold, RecordFold } from "./record-fold";
export {
  HEALTH_ROW_FULLY_HASHED,
  PLAYER_ROW_FULLY_HASHED,
  STORE_ROW_EXCLUSIONS,
  SUMMON_ROW_FULLY_CLASSIFIED,
} from "./store-row-coverage";
export { FNV1A64_OFFSET_BASIS, FNV1A64_PRIME } from "./fnv1a64";
export {
  NON_STORE_PROJECTION_SITES,
  PROJECTION_MANIFESTS,
  STORE_ROW_SITES,
  TYPED_SITES_HAVE_MANIFESTS,
} from "./projection-sites";
export type {
  ManifestProjectionSite,
  ProjectionSiteName,
  ProjectionVerdict,
} from "./projection-sites";
