/**
 * `sim/combat/enemy-store` — the `Enemy` component store (`02` §4.4's `Enemy` row,
 * SoA: *"Nullable row on many entities, swept by AI/spawn/cull; small fixed set"*).
 *
 * **Why the store must exist.** `02` §4.4 declares 21 component stores and
 * `02` §7.4.1 marks `Enemy` **`=hashed`** — *"All four are read by AI, targeting
 * and cull on future ticks"*. `HASH_STORE_ORDER` merely **names** a store, and
 * **a name in a manifest is not a declaration site**: the store is constructed
 * in `createM2ComponentStores` and registered in
 * `sim/hash/store-construction.ts`.
 *
 * **Why the store is here and not in `sim/spawn`.** The store's *shape* is owned
 * by `02` §4.4 and its keying by `sim/ecs`; its *writer* is the spawn drain
 * (`sim/spawn/spawn-drain`). Putting the class beside `Health`/`Summon` in
 * `sim/combat` follows the existing precedent — `component-stores.ts` already
 * constructs four stores from this subtree and imports `BossStore` across sibling
 * subtrees — and keeps the store reachable by `world.stores.byName` for the fold.
 * The reverse placement would make `sim/combat`'s store set import `sim/spawn`.
 *
 * **Which fields, and why exactly these four.** `HASHED_FIELDS.Enemy`
 * (`sim/hash/hashed-fields.ts`) names `archetypeId`, `faction`,
 * `spawnAnchorIdx`, `tier`. The store exposes a row with exactly those four
 * names, so the fold's field list and the store's columns cannot drift apart: a
 * field added to the manifest with no column is a compile error through
 * {@link ENEMY_STORE_FIELDS}'s `satisfies`, and a column with no manifest entry is
 * the unused-name error in the same place.
 *
 * **Determinism (`AGENTS.md` §4).** `slots()` yields ascending slot indices and
 * the fold walks that order (`R-2.11`, `R-16.4`). No `Map`/`Set` iteration is
 * consulted for an order-sensitive result — `SoAStore`'s occupancy scan is
 * index-ordered by construction. No clock, no RNG.
 *
 * **Why a thin wrapper and not a bare `SoAStore`.** A bare `SoAStore<F>` would
 * let any consumer name its own field list, so the manifest and the store could
 * describe two different shapes while both compiling. This class fixes the field
 * list to the manifest's four names and is the single place the store's identity
 * is declared.
 */

import { SoAStore } from "@/sim/ecs";

/**
 * `02` §4.4 — the `Enemy` store's field names, in `02` §7.4.1's order.
 * `HASHED_FIELDS.Enemy` (`sim/hash/hashed-fields.ts`) names exactly these
 * four, so the store's columns and the fold's field list are the same names and
 * cannot drift apart silently.
 *
 * **Declared here, not in `sim/spawn`.** The drain writes rows into this store, so
 * a row type owned by the drain would make the store depend on its own writer —
 * and `component-stores.ts` (which `bootstrap` reaches) would then transitively
 * depend on `sim/spawn/spawn-drain`, closing an `IR-8` cycle. The store owns its
 * row shape and the drain imports it downward (`AGENTS.md` §3's type-ownership
 * rule: a shared type is declared at or below the lowest layer that produces it,
 * and the store *produces* these rows).
 */
export const ENEMY_STORE_FIELDS = ["archetypeId", "faction", "spawnAnchorIdx", "tier"] as const;

/** The `Enemy` store's row shape. */
export type EnemyRow = Record<(typeof ENEMY_STORE_FIELDS)[number], number>;

/**
 * `02` §4.4's `faction` column value for a hostile enemy.
 *
 * `R-5.16` gives a summon the player's faction; a director spawn is hostile. The
 * value is a **column** value, not a rulebook number. `0` is the hostile default
 * so an unwritten row reads hostile rather than garbage: `SoAStore`'s columns are
 * zero-initialised `Float64Array`s.
 */
export const ENEMY_FACTION_HOSTILE = 0;

/**
 * The `Enemy` store's `archetypeId` column value for **"this entity has no enemy
 * archetype"** — declared here because this module owns the row shape
 * ({@link ENEMY_STORE_FIELDS}), so a sentinel for one of its columns belongs to
 * the owner and not to whichever writer needed it (`AGENTS.md` §1).
 *
 * **Why `-1`, not invented.** Both consumers of the column already use it as
 * their own "nothing here" value before ever consulting a table:
 * `projectile-system.ts` (`row["archetypeId"] ?? -1`) and
 * `enemy-attack-system.ts` (`store?.get(slot)?.["archetypeId"] ?? -1`). The
 * value therefore already means "no archetype code" on both read paths; naming it
 * here gives that existing meaning one declaration site instead of two literals.
 *
 * **What it does to each consumer, and why that is the intended outcome.** It is
 * outside `ENEMY_DEFS`' index range, so a table lookup yields `undefined` and each
 * consumer falls into the fallback it already documents:
 * - `archetypeCapsuleRadius` (`projectile-system.ts`) takes its
 *   *"unknown index falls back to the projectile probe radius rather than to an
 *   invented enemy size"* branch;
 * - `ATTACK_ROWS[archetypeCodeOf(...)]` (`enemy-attack-system.ts`) takes
 *   its `row === undefined` branch and skips the slot.
 *
 * **Who writes it.** A materialised boss (`sim/spawn/boss-materialisation`). A
 * boss is authored in `BOSS_DEFS`, not `ENEMY_DEFS`, so no `ENEMY_DEFS` index can
 * name it; writing a `BOSS_DEFS` index here would alias an unrelated enemy — a
 * Guardian at index 0 would read as `basic_crawler`, whose capsule radius is 0.4 m
 * against the Guardian's authored 1.6 m. `R-12.1` gives the boss its rows without
 * giving it an enemy archetype, and this value is what says so truthfully.
 *
 * **Do not conflate it with `NULL_ARCHETYPE_ID` (`sim/spawn/null-archetype`).**
 * That is a content-level `EnemyDefId` — a *string* — naming a draw that found
 * nothing eligible, and it belongs to the spawn director's namespace; this is a
 * **numeric column value** meaning "this entity has no enemy archetype", and it
 * belongs to the row shape declared here. Different type, different owner,
 * different question; merging them would make a numeric store column carry a
 * string id.
 */
export const NO_ARCHETYPE_CODE = -1;

/**
 * The `Enemy` store (`02` §4.4). One instance per world, built into
 * `world.stores.byName` by {@link createM2ComponentStores}, so the spawn drain
 * and the `R-16.5` fold read **the same** instance — no component store is
 * invisible to the hash (`02` §7.4).
 *
 * Entity-index keyed, so a freed slot must release it (`R-7.7`, `R-8.1`):
 * otherwise a recycled slot inherits the dead enemy's archetype and tier and the
 * AI steers the wrong creature. `component-stores.ts`'s `PER_ENTITY_STORES`
 * carries that row.
 */
export class EnemyStore {
  private readonly store = new SoAStore<(typeof ENEMY_STORE_FIELDS)[number]>(ENEMY_STORE_FIELDS);

  /** Write a full row for entity slot `index` (`R-2.11`: stores are index-keyed). */
  set(index: number, row: EnemyRow): void {
    this.store.set(index, row);
  }

  /** The row for entity slot `index`, or `undefined` if the slot carries none. */
  get(index: number): EnemyRow | undefined {
    return this.store.get(index);
  }

  /**
   * The `archetypeId` column for entity slot `index`, or `undefined` when the slot
   * carries no row. Reads one column without building a row object, so the
   * reward step (`R-5.14` step 4) can resolve a dying enemy's record on the tick
   * path without allocating (`AGENTS.md` §4); {@link get} builds a fresh copy.
   */
  archetypeCodeAt(index: number): number | undefined {
    return this.store.getField(index, "archetypeId");
  }

  /**
   * The `faction` column for entity slot `index`, or `undefined` if the slot
   * carries no row. Reads one column and builds no row object, so a hot-path
   * caller allocates nothing (`AGENTS.md` §4).
   */
  factionOf(index: number): number | undefined {
    return this.store.getField(index, "faction");
  }

  /** Whether entity slot `index` carries an `Enemy` row. */
  has(index: number): boolean {
    return this.store.has(index);
  }

  /** Clear the slot's row (`R-7.7`: a freed slot must not inherit it). */
  remove(index: number): void {
    this.store.delete(index);
  }

  /**
   * Occupied entity slot indices in **ascending** order (`R-2.11`, `R-16.4`) —
   * the iteration order the `R-16.5` fold requires.
   */
  slots(): Iterable<number> {
    return this.store.slots();
  }

  /** The `{ slots(), get() }` row read the `R-16.5` fold performs. */
  rowAt(index: number): EnemyRow | undefined {
    return this.store.get(index);
  }
}
