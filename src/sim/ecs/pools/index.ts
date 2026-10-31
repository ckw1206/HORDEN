/**
 * `sim/ecs/pools` module barrel (`10-modules.md` §4.1; IA-1). Consumers import
 * this module through this barrel, never a leaf file. Re-exports by name only —
 * never `export *` (`10` §4.1).
 */
export { Pool } from "./pool";
export type { PoolOptions } from "./pool";
export { PoolRegistry, POOL_CAPACITIES } from "./registry";
export type { PoolKind } from "./registry";
