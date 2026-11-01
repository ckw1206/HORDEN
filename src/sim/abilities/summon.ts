/**
 * `sim/abilities/summon` — the `world`-facing accessor for the `Summon`
 * component store (`R-5.16`), and the downward re-export of its shape.
 *
 * **Where the state lives now (task 50).** Task 46 held summon state in a
 * handle-keyed `SummonRegistry` behind a `WeakMap`; that was a side channel the
 * `R-16.5` hash could not see, so it was the third instance of the M3
 * side-channel defect. The state is now the **`Summon` component store** at
 * `world.stores.byName` (`sim/combat/summon-store`), exactly where `02` §4.4
 * declares it and where the fold reads it. The registry and its `WeakMap` are
 * **removed**, not supplemented — two sources of truth for one value is the
 * defect M2 spent four rounds on.
 *
 * This module is only the read accessor plus the type re-exports, so
 * `sim/abilities` (the layer that fires and retires summons) does not restate
 * the store's shape.
 */

import type { World } from "../bootstrap";
import { SummonStore } from "../combat";

export {
  SUMMON_FACTION,
  SUMMON_TARGET_FILTER,
  SummonStore,
  expireSummons,
} from "../combat";
export type {
  SummonDestroySink,
  SummonFaction,
  SummonRow,
  SummonSpec,
  SummonTargetFilter,
} from "../combat";

/**
 * The world's `Summon` store (`R-5.16`), read from `world.stores.byName`. The
 * store is always built (`sim/combat`'s `createM2ComponentStores`), so this is a
 * lookup, not a lazy creation — there is no second home for summon state for a
 * caller to accidentally create.
 *
 * @throws Error if the world has no `Summon` store, which would mean the store
 * set was built without it — a loud failure rather than a silently empty store.
 */
export function summonStoreFor(world: World): SummonStore {
  const store = world.stores.byName.get("Summon");
  if (!(store instanceof SummonStore)) {
    throw new Error("world has no Summon component store (sim/combat/component-stores)");
  }
  return store;
}