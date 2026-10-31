/**
 * `tests/harness/component-seed` — deterministic component-store seeding for the
 * determinism gate (`14-testing.md` §6; `02` §2.2's `stores` row, §4.4, §7.4).
 *
 * **Why this exists.** `R-16.5` step 2 folds every component store into the
 * state hash. Production now builds the M2 stores into `world.stores.byName` at
 * construction (task 28), so a replay's world already carries them; this harness
 * makes the fold *load-bearing* by writing literal rows into those same stores.
 *
 * **Task 28 change (the previous shape was the D3 defect's test-side twin).**
 * Before task 28, production left `byName` empty, so this module *installed its
 * own* `SoAStore` into `byName` — a foreign store the systems never read. Once
 * the systems read `world.stores.byName` (task 28), installing a foreign store
 * for `Health` would hand the systems a store without their API and hide the real
 * one. So `Health` is now seeded **through the world's own `HealthStore`**
 * (`recordFor` + field assignment), and only a store the world does not yet own
 * (`Lifetime`) is installed as a plain `SoAStore`. The seed therefore drives the
 * same store instances the systems and the fold use — the point of the task.
 *
 * **Not fake functionality (`AGENTS.md` §5).** The stores are the sim's own
 * stores and the rows are literal, fully-specified test data. Nothing here is
 * registered as a gameplay system.
 *
 * **Determinism (`14` §3).** Every value is a literal in source; nothing reads a
 * clock, unseeded RNG or object-key order.
 */

import { SoAStore } from "@/sim/ecs";
import type { EntityHandle } from "@/core/ecs";
import type { World } from "@/sim";
import { HealthStore } from "@/sim/combat";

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
 * (`02` §7.4.1). `Health` is the world's real store (task 28); `Lifetime` is not
 * an M2 store, so it is installed as a plain `SoAStore` to exercise the fold over
 * a second store.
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
 * The `HealthStore` row field name → the `HealthRecord` property it maps to. The
 * seed's `Health` fields are the design's `02` §4.4 names; the record's storage
 * name for `regen` differs, so the mapping is explicit rather than positional.
 */
const HEALTH_FIELD_TO_RECORD = {
  health: "health",
  maxHealth: "maxHealth",
  shield: "shield",
  shieldMax: "shieldMax",
  regen: "healthRegenPerSecond",
} as const;

/** Write one `Health` seed row through the world's own `HealthStore`. */
function seedHealthRow(
  store: HealthStore,
  fields: readonly string[],
  row: StoreSeedRow,
): void {
  const record = store.recordFor(row.index as EntityHandle);
  for (let f = 0; f < fields.length; f += 1) {
    const recordField = HEALTH_FIELD_TO_RECORD[fields[f] as keyof typeof HEALTH_FIELD_TO_RECORD];
    if (recordField === undefined) {
      throw new Error(`component-seed: Health has no record field for "${fields[f]}"`);
    }
    record[recordField] = row.values[f] ?? 0;
  }
}

/**
 * Populate the seed's stores for `world` and reserve the entity slots they
 * address. `Health` is written through the world's own store (task 28); a store
 * the world does not own is installed as a plain `SoAStore`. A `null` seed leaves
 * the world as constructed, which is the vacuity control for the store fold.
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
    const existing = byName.get(store.store);
    if (store.store === "Health" && existing instanceof HealthStore) {
      for (const row of store.rows) seedHealthRow(existing, store.fields, row);
      continue;
    }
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