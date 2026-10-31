/**
 * `tests/harness/component-seed` — deterministic component-store seeding for the
 * determinism gate (`14-testing.md` §6; `02` §2.2's `stores` row, §4.4, §7.4).
 *
 * **Why this exists.** `R-16.5` step 2 folds every component store into the
 * state hash, but M1 registers no gameplay systems (`AGENTS.md` §5) and spawns
 * no entities, so the golden world was empty and the store clause — most of the
 * rule — was not exercised by the gate at all. This module makes the fold
 * *load-bearing*: a test drives a world that really has entities in real
 * `SoAStore` instances when the hash is taken, so deleting the fold changes the
 * hash and the gate fails.
 *
 * **Not fake functionality (`AGENTS.md` §5).** The stores are the sim's own
 * `SoAStore` mechanism and the rows are literal, fully-specified test data, not
 * a stand-in that "appears to work". Nothing here is registered as a gameplay
 * system and no user-facing surface pretends to function. It is exactly the
 * "populate stores through the existing sim seam" option `14` §6's mutation test
 * needs, and the shape `tests/harness/entity-builders` already anticipates for
 * M1 ("the inputs a test hands to the sim at M1").
 *
 * **Determinism (`14` §3).** Every value is a literal in source; nothing reads a
 * clock, unseeded RNG or object-key order. Field lists and per-row values are
 * parallel literal arrays, so the store a caller builds is reproducible from
 * source alone.
 *
 * **The world seam.** `World.stores.byName` is `ReadonlyMap` (`02` §2.2): the
 * map is the sim's published channel for component stores, and M1 provides no
 * spawn API that would create one, so the harness writes the store instance into
 * it directly. `EntityTable.alloc()` (R-16.7) reserves the matching entity slots
 * so the seeded stores address real entities, not orphan indices.
 */

import { SoAStore } from "@/sim/ecs";
import type { World } from "@/sim";

/** One store's seeded rows: its field names, then a value row per entity index. */
export interface StoreSeedStore {
  /** The `02` §4.4 store name the hash looks the store up by. */
  readonly store: string;
  /** The store's declared field names; must include every `=hashed` field. */
  readonly fields: readonly string[];
  /** One fully-specified values row per entity index, parallel to `fields`. */
  readonly rows: readonly StoreSeedRow[];
}

/** One seeded entity's values, parallel to the store's `fields`. */
export interface StoreSeedRow {
  /** The entity slot index this row occupies (R-16.7). */
  readonly index: number;
  /** The row's field values, parallel to the store's `fields`. */
  readonly values: readonly number[];
}

/** A deterministic component-store seed: literal fields, literal values. */
export interface StoreSeed {
  /** The stores to create and populate, in hash-fold order. */
  readonly stores: readonly StoreSeedStore[];
}

/**
 * The default seed the determinism harness drives its worlds with. Two entities
 * live in `Health` and `Lifetime` — both SoA stores with scalar `=hashed` fields
 * (`02` §7.4.1), so the fold contributes numbers with no nested-object ambiguity
 * while M1 has no concrete component row shape yet.
 */
export const DEFAULT_STORE_SEED: StoreSeed = {
  stores: [
    {
      store: "Health",
      fields: ["health", "maxHealth", "shield", "shieldMax", "regen"],
      rows: [
        { index: 1, values: [100, 100, 0, 0, 0] },
        { index: 2, values: [40, 60, 5, 10, 1.5] },
      ],
    },
    {
      store: "Lifetime",
      fields: ["remainingTicks"],
      rows: [
        { index: 1, values: [600] },
        { index: 2, values: [120] },
      ],
    },
  ],
};

/**
 * Return a copy of `seed` with one cell changed. Used to build a world that is
 * identical to a real replay except for a single `=hashed` field, so a test can
 * assert the fold is load-bearing (`14` §6's hash-mutation test).
 *
 * @throws Error if the named store, entity index or field does not exist — a
 * mutation that silently does nothing would report a passing test wrongly.
 */
export function withStoreField(
  seed: StoreSeed,
  store: string,
  index: number,
  field: string,
  value: number,
): StoreSeed {
  let found = false;
  const stores = seed.stores.map((s) => {
    if (s.store !== store) return s;
    const fieldIndex = s.fields.indexOf(field);
    if (fieldIndex < 0) throw new Error(`component-seed: store "${store}" has no field "${field}"`);
    const rows = s.rows.map((row) => {
      if (row.index !== index) return row;
      found = true;
      const values = row.values.slice();
      values[fieldIndex] = value;
      return { index: row.index, values };
    });
    return { ...s, rows };
  });
  if (!found) throw new Error(`component-seed: store "${store}" has no entity index ${index}`);
  return { stores };
}

/**
 * Create the seed's `SoAStore`s in `world.stores.byName` and reserve the entity
 * slots they address. A `null` seed leaves the world empty, which is the vacuity
 * control for the store fold (a world with no stores has nothing to fold).
 */
export function seedComponentStores(world: World, seed: StoreSeed | null): void {
  if (seed === null) return;

  const byName = world.stores.byName as Map<string, unknown>;

  let maxIndex = 0;
  for (const store of seed.stores) {
    for (const row of store.rows) if (row.index > maxIndex) maxIndex = row.index;
  }
  // Reserve slots 1..maxIndex so alloc() hands out exactly those indices and the
  // seeded rows address real entities (R-16.7; index 0 is reserved NULL_HANDLE).
  for (let i = 0; i < maxIndex; i++) world.handles.alloc();

  for (const store of seed.stores) {
    const soa = new SoAStore(store.fields);
    for (const row of store.rows) {
      const soaRow: Record<string, number> = {};
      for (let f = 0; f < store.fields.length; f++) {
        soaRow[store.fields[f]!] = row.values[f] ?? 0;
      }
      soa.set(row.index, soaRow);
    }
    byName.set(store.store, soa);
  }
}
