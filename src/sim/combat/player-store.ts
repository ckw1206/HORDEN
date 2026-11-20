/**
 * `sim/combat/player-store` — the `Player` component store (`02` §4.4's `Player`
 * row, SoA: `(controllerState, dashTicksLeft, dashDirX, dashDirZ, dashCharges, dashRechargeTicks, coyoteTicks, jumpBufferTicks, stunTicksLeft)` — *"Exactly one live
 * instance but hot every tick; a fixed row keeps hot fields contiguous with
 * `Transform`"*).
 *
 * **Why the store must exist.** `02` §4.4 declares 21 component stores and
 * `02` §7.4.1 marks `Player` **`=hashed`** — its row is named in
 * `HASHED_FIELDS.Player` and in `HASH_STORE_ORDER`. `stateHash` skips a missing
 * store silently, so a declared-but-absent store would leave the player out of
 * every digest. The store is constructed in `createM2ComponentStores` and
 * registered in `sim/hash/store-construction.ts` (same shape as
 * `sim/combat/enemy-store.ts`).
 *
 * **Why the store is here and not in a new `sim/player` subtree.** The store's
 * *shape* is owned by `02` §4.4 and its keying by `sim/ecs`; its *writer* is the
 * player-entity bootstrap (`sim/player/player-entity`). Putting the class beside
 * `Health`/`Summon`/`Enemy` in `sim/combat` follows the existing precedent —
 * `component-stores.ts` already constructs six stores from this subtree — and
 * keeps the store reachable by `world.stores.byName` for the fold. Placing it in
 * `sim/player` instead would make `sim/combat`'s store set import a sibling
 * subtree that itself imports `sim/combat` back, closing an `IR-8` cycle.
 *
 * **Which fields, and why exactly these.** `HASHED_FIELDS.Player`
 * (`HASHED_FIELDS` in `sim/hash/hashed-fields.ts`) names the nine fields of
 * {@link PLAYER_STORE_FIELDS}. The store exposes a row with exactly those names, so
 * the fold's field list and the store's columns cannot drift apart: a field added
 * to the manifest with no column is a compile error through {@link PLAYER_STORE_FIELDS}'s
 * `satisfies`, and a column with no manifest entry is the unused-name error in
 * the same place. `store-row-coverage.ts`'s `PLAYER_ROW_FULLY_HASHED` makes the
 * other direction a compile error too.
 *
 * **Identity is deliberately NOT a column.** The row carries no `handle` or
 * `isPlayer` flag: the store is entity-index keyed and the player's handle is a
 * `World` member (`world.playerHandle`), so "which entity is the player" has one
 * owner. A `isPlayer` column would be a second, driftable answer to that question
 * (`AGENTS.md` §1).
 *
 * **Determinism (`AGENTS.md` §4).** `slots()` yields ascending slot indices and
 * the fold walks that order (`R-2.11`, `R-16.4`). No `Map`/`Set` iteration is
 * consulted for an order-sensitive result — `SoAStore`'s occupancy scan is
 * index-ordered by construction. No clock, no RNG.
 */

import { SoAStore } from "@/sim/ecs";

/**
 * `02` §4.4 — the `Player` store's field names, in `HASHED_FIELDS.Player`'s
 * order. The store's columns and the fold's field list are the same names
 * and cannot drift apart silently.
 *
 * All are `number`-valued: `SoAStore`'s columns are `Float64Array`s, so an
 * enum-like state is carried as its code (`R-2.11` keeps stores index-keyed and
 * numeric). The codes are **column values, not rulebook numbers** — the same
 * distinction `EnemyStore`'s `ENEMY_FACTION_HOSTILE` makes.
 */
export const PLAYER_STORE_FIELDS = [
  "controllerState",
  "dashTicksLeft",
  "dashDirX",
  "dashDirZ",
  "dashCharges",
  "dashRechargeTicks",
  "coyoteTicks",
  "jumpBufferTicks",
  "stunTicksLeft",
  "stunImmunityTicksLeft",
] as const;

/** The `Player` store's row shape. */
export type PlayerRow = Record<(typeof PLAYER_STORE_FIELDS)[number], number>;

/**
 * The `Player` store (`02` §4.4). One instance per world, built into
 * `world.stores.byName` by `createM2ComponentStores`, so the player bootstrap and
 * the `R-16.5` fold read **the same** instance — no component store is invisible
 * to the hash (`02` §7.4).
 *
 * Entity-index keyed, so a freed slot must release it (`R-7.7`, `R-8.1`):
 * otherwise a recycled slot inherits the player's controller/dash state. The
 * player's own slot is never freed in a live run, but the release row exists
 * because the *mechanism* is what makes a future non-player occupant of a freed
 * slot safe.
 */
export class PlayerStore {
  private readonly store = new SoAStore<(typeof PLAYER_STORE_FIELDS)[number]>(PLAYER_STORE_FIELDS);

  /** Write a full row for entity slot `index` (`R-2.11`: stores are index-keyed). */
  set(index: number, row: PlayerRow): void {
    this.store.set(index, row);
  }

  /** The row for entity slot `index`, or `undefined` if the slot carries none. */
  get(index: number): PlayerRow | undefined {
    return this.store.get(index);
  }

  /** Whether entity slot `index` carries a `Player` row. */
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

  /**
   * Sweep every occupied row in ascending slot-index order, allocating nothing
   * (`13` §5.4). `fn` receives the slot index and a single row object that is
   * rewritten and re-handed for each row — do not retain it past the callback.
   *
   * **Why this accessor exists, and not only `slots()`.** Two modules already
   * derive "which entity is the player" from the `Player` store's row set —
   * `sim/ai/enemy-movement-system`'s `playerHandleOf` and
   * `sim/session/run-termination`'s `playerHandle` — and both do it through
   * `forEachRow` because `02` §4.4's `Player` store is the design's own seat for
   * that question. Without this method those two call sites would silently read
   * `undefined` even with the store built, so the player would stay invisible to
   * the AI and to `R-7.8`'s death check. It is the same `{ slots(), get() }`
   * shape the `R-16.5` fold reads, plus the sweep those two callers need.
   */
  forEachRow(fn: (index: number, row: PlayerRow) => void): void {
    this.store.forEachRow(fn);
  }

  /** One column of slot `index`'s row, or `undefined` without a row; builds no row object. */
  getField(index: number, field: (typeof PLAYER_STORE_FIELDS)[number]): number | undefined {
    return this.store.getField(index, field);
  }

  /**
   * `R-8.9`, `R-8.12` — stun the player at slot `index` for `ticks`. Not a stacking status: the
   * row keeps the larger of its remaining and the new duration. While the post-stun immunity
   * window runs (`stunImmunityTicksLeft` above 0) the application is dropped. Writes one column,
   * no row object (`AGENTS.md` §4). A slot with no `Player` row is left alone.
   */
  applyStun(index: number, ticks: number): void {
    if (!this.store.has(index)) return;
    if ((this.store.getField(index, "stunImmunityTicksLeft") ?? 0) > 0) return;
    const left = this.store.getField(index, "stunTicksLeft") ?? 0;
    if (ticks > left) this.store.setField(index, "stunTicksLeft", ticks);
  }

  /** The `{ slots(), get() }` row read the `R-16.5` fold performs. */
  rowAt(index: number): PlayerRow | undefined {
    return this.store.get(index);
  }
}
