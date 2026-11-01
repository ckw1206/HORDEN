/**
 * `sim/ecs` module barrel (10-modules.md §4.1). Consumers import this module
 * through this barrel, never a leaf file (IA-1).
 */
export { EntityTable, RELEASE_NO_STORES } from "./entity";
export type { StoreRelease } from "./entity";
export { DestroyQueue, RELEASE_NOTHING } from "./lifecycle";
export { AoSStore, SoAStore, STORE_STORAGE_SIDE } from "./stores";
export type { SoAFields, StorageSide, StoreName } from "./stores";
