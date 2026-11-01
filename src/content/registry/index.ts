// `content/registry` barrel (10-modules.md §4.1). Re-exports only, by name —
// never `export *`. The implementation lives in `./registry.ts`.
export { ContentMissError, buildContentRegistry, isContentMiss } from "./registry";
export { ABILITY_STORE_KIND, createAbilityStore } from "./abilities";
export type {
  ContentStore,
  ContentFound,
  ContentMiss,
  ContentLookupResult,
  ContentRegistry,
  ContentRegistrySource,
} from "./registry";
