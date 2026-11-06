/**
 * `sim/ecs/stores` — component-store mechanism and the per-store SoA/AoS split
 * (10-modules.md §3.1, L2; `02` §4.4).
 *
 * Two storage shapes, matching `02` §4.4's criterion:
 *
 * - `SoAStore` — a component swept by systems every tick with a fixed, small
 *   field set. Each field is a dense parallel column addressed by slot index,
 *   so a sweep reads contiguous memory. Occupancy is tracked in `Int32Array`
 *   bitset-free form; iteration walks ascending slot index (R-2.11, R-16.4).
 * - `AoSStore` — a component that is low-count by construction or has a large
 *   irregular payload, accessed by handle and never swept. One object per
 *   occupied slot, in an insertion-ordered `Map` keyed by slot index.
 *
 * `STORE_STORAGE_SIDE` records `02` §4.4's decision for each of its 21 named
 * stores, so the split is auditable and a test can hold it to the table. This
 * module owns the *side* of each store; the component *fields* (and their rules)
 * belong to the tasks that own those rules, and are not declared here.
 */

/** Which side of `02` §4.4's split a component store lives on. */
export type StorageSide = "SoA" | "AoS";

/** A row of numeric fields, one per declared field name. */
export type SoAFields<F extends string> = Record<F, number>;

/**
 * Dense parallel-array (SoA) store. Field columns are `Float64Array`s grown on
 * demand; a `Uint8Array` marks occupancy so iteration stays in ascending index
 * order without a `Map` (R-16.4 bans key-order dependence).
 */
export class SoAStore<F extends string> {
  private readonly fields: readonly F[];
  private readonly columns: Map<F, Float64Array>;
  private occupancy: Uint8Array = new Uint8Array(0);
  private highWater = 0;
  /** Single reusable row object handed to `forEachRow`, allocated once. */
  private readonly scratch = {} as SoAFields<F>;

  constructor(fields: readonly F[]) {
    this.fields = fields;
    this.columns = new Map(fields.map((f) => [f, new Float64Array(0)]));
  }

  /** Write a full row for a slot, growing the columns as needed. */
  set(index: number, row: SoAFields<F>): void {
    this.ensure(index + 1);
    for (const field of this.fields) {
      this.columns.get(field)![index] = row[field];
    }
    this.occupancy[index] = 1;
    if (index + 1 > this.highWater) this.highWater = index + 1;
  }

  /**
   * Write **one** field for a slot, growing the columns as needed, without
   * allocating a row object.
   *
   * `set` takes a row, so a caller with computed field values has to build one —
   * and on a hot path that is one object per call (`AGENTS.md` §4, `13` §6.1
   * rule 1). This is the non-allocating form for the "write these columns" case,
   * and it creates the row as well as updating it (occupancy is stamped exactly as
   * `set` stamps it), so it is not update-only.
   *
   * Prefer `set` on a cold path — it is the clearer statement of "write this whole
   * row". Reach for this when the caller is inside the fixed-timestep update.
   */
  setField(index: number, field: F, value: number): void {
    this.ensure(index + 1);
    const column = this.columns.get(field);
    // A field outside the manifest cannot be written: the fold walks `fields`, so
    // an unlisted column would be a hash blind spot. Fail loudly rather than
    // dropping the write silently — that is the whole defect class this store set
    // has produced five times (see `target-store.ts`).
    if (column === undefined) {
      throw new Error(
        `SoAStore.setField: "${field}" is not a declared field of this store ` +
          `(declared: ${this.fields.join(", ")})`,
      );
    }
    column[index] = value;
    this.occupancy[index] = 1;
    if (index + 1 > this.highWater) this.highWater = index + 1;
  }

  /**
   * Read **one** field for a slot, or `undefined` when the slot has no row,
   * without allocating a row object.
   *
   * `get` builds a fresh `{}` and fills every field, which on a hot path is one
   * object per call (`AGENTS.md` §4, `13` §6.1 rule 1). Use this when the caller
   * needs a single column — the hot-path form, and the read-side counterpart to
   * {@link setField}.
   *
   * Returns `undefined` for an unoccupied slot and for a declared field that has
   * never been written, which is the same "absent" value `get()?.field` produces.
   * Callers that must distinguish those two cases want `has` first.
   */
  getField(index: number, field: F): number | undefined {
    // **The field check comes FIRST, and that ordering is the fix.** An earlier
    // version tested `has(index)` first and returned `undefined` for an unoccupied
    // slot — so `getField(0, "nonexistent")` on an empty store returned `undefined`
    // instead of throwing, while `setField` threw on the same mistake. A typo'd field
    // name was therefore a silent `undefined` on every read path and a loud error on
    // the write path: the asymmetry is the defect, because the silent half is the one
    // that produces a wrong number rather than a stack trace.
    //
    // The `Target` store is the reason this matters more than usual — a mistyped
    // `"targetHandle"` reads as "no target", and "no target" is a legal state, so
    // nothing downstream can tell the mistake from the truth.
    const column = this.columns.get(field);
    if (column === undefined) {
      throw new Error(
        `SoAStore.getField: "${field}" is not a declared field of this store ` +
          `(declared: ${this.fields.join(", ")})`,
      );
    }
    if (!this.has(index)) return undefined;
    return column[index];
  }

  /** Read a row for a slot, or `undefined` if the slot is not occupied. */
  get(index: number): SoAFields<F> | undefined {
    if (!this.has(index)) return undefined;
    const row = {} as SoAFields<F>;
    for (const field of this.fields) {
      row[field] = this.columns.get(field)![index] ?? 0;
    }
    return row;
  }

  /** Whether the slot is occupied. */
  has(index: number): boolean {
    return index >= 0 && index < this.occupancy.length && this.occupancy[index] === 1;
  }

  /** Clear the slot's occupancy; its column space is reclaimed on next grow. */
  delete(index: number): void {
    if (index >= 0 && index < this.occupancy.length) this.occupancy[index] = 0;
  }

  /** Occupied slot indices in ascending order (R-2.11, R-16.4). */
  *slots(): Iterable<number> {
    for (let index = 0; index < this.highWater; index++) {
      if (this.occupancy[index] === 1) yield index;
    }
  }

  /**
   * Sweep every occupied row in ascending slot-index order, allocating nothing
   * (13-performance.md §5.4; AGENTS.md §4). `fn` receives the slot index and a
   * single row object that is rewritten and re-handed for each row — do not
   * retain it past the callback. This is the hot-path read; use `get` for a
   * one-off object read on a cold path.
   */
  forEachRow(fn: (index: number, row: SoAFields<F>) => void): void {
    const row = this.scratch;
    for (let index = 0; index < this.highWater; index++) {
      if (this.occupancy[index] !== 1) continue;
      for (const field of this.fields) row[field] = this.columns.get(field)![index] ?? 0;
      fn(index, row);
    }
  }

  /** Occupied rows in ascending slot-index order (R-2.11, R-16.4). */
  *rows(): Iterable<SoAFields<F>> {
    for (const index of this.slots()) {
      yield this.get(index)!;
    }
  }

  private ensure(length: number): void {
    if (length <= this.occupancy.length) return;
    const next = Math.max(length, this.occupancy.length * 2, 8);
    const occupancy = new Uint8Array(next);
    occupancy.set(this.occupancy);
    this.occupancy = occupancy;
    for (const field of this.fields) {
      const column = new Float64Array(next);
      column.set(this.columns.get(field)!);
      this.columns.set(field, column);
    }
  }
}

/**
 * Object-per-entity (AoS) store for low-count or large irregular components.
 * Keyed by slot index in a `Map`; iteration is ascending slot index, not Map
 * insertion order (R-16.4).
 */
export class AoSStore<T> {
  private readonly entries = new Map<number, T>();
  private highWater = 0;

  set(index: number, row: T): void {
    this.entries.set(index, row);
    if (index + 1 > this.highWater) this.highWater = index + 1;
  }

  get(index: number): T | undefined {
    return this.entries.get(index);
  }

  has(index: number): boolean {
    return this.entries.has(index);
  }

  delete(index: number): void {
    this.entries.delete(index);
  }

  /**
   * Occupied slot indices in ascending order (R-2.11, R-16.4). Scans the slot
   * range rather than sorting, so no `Array.sort` is used for an
   * order-sensitive result (AGENTS.md §4).
   */
  *slots(): Iterable<number> {
    for (let index = 0; index < this.highWater; index++) {
      if (this.entries.has(index)) yield index;
    }
  }

  /** Occupied rows in ascending slot-index order (R-2.11, R-16.4). */
  *rows(): Iterable<T> {
    for (const index of this.slots()) {
      yield this.entries.get(index)!;
    }
  }
}

/**
 * `02` §4.4's per-store storage decision, for all 21 named stores. AoS is
 * reserved for components that are low-count by construction (`Boss`,
 * `Portal`, `HazardVolume`); every other store is SoA because the tick sweeps
 * it. Adding a store to `02` §4.4 requires a row here in the same change.
 */
export const STORE_STORAGE_SIDE = {
  Transform: "SoA",
  Velocity: "SoA",
  Health: "SoA",
  Player: "SoA",
  Enemy: "SoA",
  Boss: "AoS",
  Target: "SoA",
  Movement: "SoA",
  AbilityInstance: "SoA",
  Projectile: "SoA",
  Lifetime: "SoA",
  ExperiencePickup: "SoA",
  StatusEffects: "SoA",
  RenderReference: "SoA",
  SpawnAnchorRef: "SoA",
  HazardVolume: "AoS",
  Portal: "AoS",
  Summon: "SoA",
  Invulnerability: "SoA",
  KnockbackState: "SoA",
  RewardTag: "SoA",
} as const satisfies Record<string, StorageSide>;

/** The store names `02` §4.4 names. */
export type StoreName = keyof typeof STORE_STORAGE_SIDE;
