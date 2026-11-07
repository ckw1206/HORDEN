// `content/registry` barrel (10-modules.md §4.1). Re-exports only, by name —
// never `export *`. The implementation lives in `./registry.ts`, `./abilities.ts`,
// `./upgrades.ts`, `./evolutions.ts`, `./validate.ts` and `./resolver.ts`.
export { ContentMissError, buildContentRegistry, isContentMiss } from "./registry";
export { ABILITY_STORE_KIND, createAbilityStore } from "./abilities";
export { CREATURE_STORE_KIND, createCreatureStore } from "./creatures";
export { validateCreature, validateCreatureCatalog } from "./validate-creature";
export {
  META_UPGRADE_STORE_KIND,
  UNLOCK_STORE_KIND,
  createMetaUpgradeStore,
  createUnlockStore,
} from "./meta";
export {
  metaUpgradeCost,
  validateMetaUpgrade,
  validateMetaUpgradeCatalog,
  validateUnlock,
  validateUnlockCatalog,
} from "./validate-meta";
export type { UnlockContext } from "./validate-meta";
export { UPGRADE_STORE_KIND, createUpgradeStore } from "./upgrades";
export { EVOLUTION_STORE_KIND, createEvolutionStore } from "./evolutions";
export {
  assertValid,
  maxLevelForCategory,
  validateEvolution,
  validateEvolutionCatalog,
  validateUpgrade,
  validateUpgradeCatalog,
} from "./validate";
export {
  CONTENT_VERSION,
  createContentResolver,
  loadContent,
  validateAuthoredContent,
} from "./resolver";
export type {
  ContentStore,
  ContentFound,
  ContentMiss,
  ContentLookupResult,
  ContentRegistry,
  ContentRegistrySource,
} from "./registry";
export type { ContentIssue, ContentResolver, ValidationReport } from "./validate";
