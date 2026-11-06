/**
 * `sim/combat/transform-store` — the `Transform` component store (`02` §4.4's
 * `Transform` row, SoA: `(pos, prevPos, rotY, prevRotY)` — *"Swept by movement,
 * collision, spatial-hash rebuild, and interpolation every tick; fixed 5
 * floats"*).
 *
 * **Why the store must exist.** `02` §4.4 declares 21 component stores and
 * `02` §7.4.1 marks `Transform` **`=hashed`** — *"`pos`, `rotY`"*, with
 * `prevPos`/`prevRotY` explicitly excluded as interpolation-only — and
 * `HASHED_FIELDS.Transform` names those fields. The store is constructed in
 * `createM2ComponentStores` and registered in `sim/hash/store-construction.ts`
 * (same shape as `Enemy` and `Player`); `enemy-movement-system` returns early
 * without it.
 *
 * ---
 *
 * ## The column names are NOT invented here — two existing consumers fix them
 *
 * `02` §4.4 names the row `(pos, prevPos, rotY, prevRotY)` and `pos` is a `Vec3`,
 * but a row cannot carry a nested object: `stateHash`'s `foldValue` **throws** on
 * one — *"cannot hash a nested object field — declare its sub-fields in the
 * manifest"* (`foldValue` in `sim/hash/state-hash.ts`) — precisely so the digest can never
 * depend on object-key order (`AGENTS.md` §4). (`Projectile` is the worked
 * example of the alternative: it keeps `Vec3` `position`/`velocity` objects and
 * is therefore classified `owed` with *"pos/vel are Vec3 from a Pool"*.)
 *
 * So the row is flat, and **the flat spelling is fixed by its existing
 * consumers.** Both read the row by these names:
 *
 * | Consumer | Names it reads/writes |
 * |---|---|
 * | `sim/ai/enemy-movement-system.ts` | `x`, `z` (read and **written**), `facingX`, `facingZ` (written) |
 * | `sim/snapshot/publish-render-snapshot.ts` | `x`, `y`, `z`, `rotY` |
 *
 * The AI integration is the decisive one: it **writes** `x`/`z` back through
 * `transform.get(index)`. A store using any other spelling would leave the AI's
 * own movement writes on the floor — enemies would never move — and "fixing" it
 * by editing `sim/ai` would be changing a consumer to suit the store,
 * which `AGENTS.md` §1 forbids (the owner of a shared artifact is conformed to,
 * not the reverse). The names below are therefore the tree's existing contract.
 *
 * **`posX`/`posZ` are deliberately absent:** `rebuildSpatialHash` calls
 * `transform.forEachRow` and reads `row["x"]`.
 *
 * ## Why `y` and `facingX`/`facingZ` exist, and why only some are hashed
 *
 * - `x`, `z` — the ground-plane position. `02` §4.4's *"fixed 5 floats"* is
 *   consistent with a ground-plane row, and every spatial query in `sim/ai`,
 *   `sim/spawn/placement` and `sim/systems` reads `.x`/`.z`
 *   only. Folded (`02` §7.4.1).
 * - `rotY` — facing rotation. Folded (`02` §7.4.1).
 * - `y` — vertical position, read by the snapshot. Ground-plane runs keep it at
 *   `0` (`sim/spawn/placement`). **Folded**: `R-2.9`'s kinematic capsule gives the
 *   player gravity, so `y` is real sim state whose divergence would change a
 *   future tick's collision, and `02` §7.4.1's `=hashed` reason for the store is
 *   *"drives movement, collision and targeting"*. Excluding a live position axis
 *   from the hash would let two runs diverge invisibly.
 * - `facingX`/`facingZ` — the `R-11.7` aggro/intent facing the AI mirrors for the
 *   renderer (`sim/ai/enemy-movement-system`). **Not folded**: they are a
 *   projection of `EnemyAiRecord.intent.facing`, which the sim owns elsewhere; a
 *   derived mirror does not change a future tick, and folding it would hash the
 *   same state twice.
 * - `prevX`/`prevZ`/`prevRotY` — the `R-2.12` interpolation buffers, present so a
 *   snapshot can carry enough for the renderer to interpolate. **Not folded**,
 *   by `02` §7.4.1 explicitly.
 *
 * **Determinism (`AGENTS.md` §4).** `slots()` yields ascending slot indices and
 * the fold walks that order (`R-2.11`, `R-16.4`). No `Map`/`Set` iteration is
 * consulted for an order-sensitive result — `SoAStore`'s occupancy scan is
 * index-ordered by construction. No clock, no RNG.
 */

import { SoAStore } from "@/sim/ecs";

/**
 * `02` §4.4 — the `Transform` store's field names.
 *
 * The first four are the names the two existing consumers already use (`x`,
 * `y`, `z`, `rotY`); the middle two are the AI's `R-11.7` facing mirror; the last
 * three are the `R-2.12` interpolation buffers.
 *
 * Kept in one list so the store's columns and the `R-16.5` fold's field list
 * cannot drift: a column added without a manifest entry is a compile error
 * through `store-row-coverage.ts`'s `TRANSFORM_ROW_FULLY_CLASSIFIED`.
 */
export const TRANSFORM_STORE_FIELDS = [
  "x",
  "y",
  "z",
  "rotY",
  "facingX",
  "facingZ",
  "prevX",
  "prevZ",
  "prevRotY",
] as const;

/** The `Transform` store's row shape. */
export type TransformRow = Record<(typeof TRANSFORM_STORE_FIELDS)[number], number>;

/** A ground-plane position as the sim's callers pass it. Structural, not a `Vec3` import. */
export interface TransformPosition {
  readonly x: number;
  readonly z: number;
}

/**
 * The `Transform` store (`02` §4.4). One instance per world, built into
 * `world.stores.byName` by `createM2ComponentStores`, so every writer and the
 * `R-16.5` fold read **the same** instance — no component store is invisible to
 * the hash (`02` §7.4).
 *
 * Entity-index keyed, so a freed slot must release it (`R-7.7`, `R-8.1`):
 * otherwise a recycled slot inherits the dead entity's position and the AI
 * steers, and the hash folds, a creature that is not there. The release row is
 * registered in `component-stores.ts`'s `PER_ENTITY_STORES`.
 */
export class TransformStore {
  private readonly store = new SoAStore<(typeof TRANSFORM_STORE_FIELDS)[number]>(
    TRANSFORM_STORE_FIELDS,
  );

  /** Write a full row for entity slot `index` (`R-2.11`: stores are index-keyed). */
  set(index: number, row: TransformRow): void {
    this.store.set(index, row);
  }

  /**
   * Write back an integrated position without touching the interpolation buffer
   * — the AI's movement write (`R-11.8`).
   *
   * **Why this method has to exist.** `SoAStore.get()` builds a **fresh copy**
   * of the row on every call, so a caller that mutates the returned object is
   * writing into a throwaway. Assigning `row["x"]` after `get()` would discard
   * every enemy's movement integration (no enemy would move) while
   * `record.intent`, held on the AI record, stayed correct. Such a bug is
   * invisible to tests that do not assert a transform actually *changed*.
   *
   * `prevX`/`prevZ`/`prevRotY` are deliberately left alone: the AI integrates
   * position continuously, and `R-2.12`'s interpolation buffer is maintained by
   * {@link place} at spawn. Re-deriving it here would make the renderer
   * interpolate against the *current* tick rather than the previous one.
   */
  moveTo(index: number, x: number, z: number): void {
    // **Allocation-free.** These run **per enemy per tick**, twice, on the
    // fixed-timestep hot path (`AGENTS.md` §4, `13` §6.1 rule 1). Carrying the
    // unwritten columns forward with `get()` would allocate, because `SoAStore.get`
    // builds a fresh object per call, scaling with the enemy population.
    // `setField` writes one column with no row object.
    if (!this.store.has(index)) return;
    this.store.setField(index, "x", x);
    this.store.setField(index, "z", z);
  }

  /**
   * Write the `R-11.7` intent facing the AI mirrors for the renderer, preserving
   * every other column. The same copy-vs-live hazard {@link moveTo} documents
   * applies to the AI's `row["facingX"]` write, which was discarded for the same
   * reason.
   */
  setFacing(index: number, facingX: number, facingZ: number): void {
    if (!this.store.has(index)) return;
    this.store.setField(index, "facingX", facingX);
    this.store.setField(index, "facingZ", facingZ);
  }

  /** The row for entity slot `index`, or `undefined` if the slot carries none. */
  get(index: number): TransformRow | undefined {
    return this.store.get(index);
  }

  /** Whether entity slot `index` carries a `Transform` row. */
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
   * **rewritten and re-handed** for each row — do not retain it past the
   * callback.
   *
   * **Required, not optional convenience.** Two consumers call it:
   * `enemy-movement-system`'s `rebuildSpatialHash` (which is also where
   * `row["x"]` fixes this store's column names) and the snapshot publisher's
   * `collectRows`. Without it the `R-2.10` broad phase rebuild throws
   * `transform.forEachRow is not a function` on the first tick that has a
   * transform row.
   *
   * **The scratch-row hazard.** `forEachRow`
   * reuses one row object across the sweep. A caller that **retains** the
   * reused row makes every entity take the last row's values — a bug invisible to
   * the sim's tests and obvious only in pixels. This method deliberately keeps `SoAStore.forEachRow`'s
   * contract; callers must copy what they need.
   */
  forEachRow(fn: (index: number, row: TransformRow) => void): void {
    this.store.forEachRow(fn);
  }

  /** The `{ slots(), get() }` row read the `R-16.5` fold performs. */
  rowAt(index: number): TransformRow | undefined {
    return this.store.get(index);
  }

  /**
   * Place entity `index` at a ground-plane position with rotation `rotY`,
   * maintaining the `R-2.12` interpolation buffer in the same call.
   *
   * **Why one method rather than a `set` of a hand-built row.** `prevX`/`prevZ`/
   * `prevRotY` are not independent state: `R-2.12` defines them as *the values at
   * the previous tick*. If a caller wrote `x`/`z` without moving the previous
   * values across, the renderer would interpolate between a stale pair and the
   * entity would visibly lag or jitter — the same invisible-in-the-sim,
   * obvious-in-pixels class as the `forEachRow` hazard above. Keeping the shift
   * inside the store means a caller cannot forget it (*"can a
   * caller still get this wrong by forgetting?"*).
   *
   * Writes through a reused scratch row — no per-call allocation (`AGENTS.md` §4:
   * the hot path is reached from the fixed-timestep update).
   */
  place(index: number, position: TransformPosition, rotY: number): void {
    const row = this.rowScratch;
    const previous = this.store.get(index);
    // Carry the previous tick's values forward before overwriting, so the
    // interpolation buffer is always exactly one tick behind `x`/`z`/`rotY`.
    row.prevX = previous === undefined ? position.x : previous.x;
    row.prevZ = previous === undefined ? position.z : previous.z;
    row.prevRotY = previous === undefined ? rotY : previous.rotY;
    row.x = position.x;
    row.z = position.z;
    row.rotY = rotY;
    // A freshly placed row starts level; vertical position is owned by whoever
    // integrates gravity, and the facing mirror by the AI's next think.
    row.y = previous === undefined ? 0 : previous.y;
    row.facingX = previous === undefined ? 0 : previous.facingX;
    row.facingZ = previous === undefined ? 0 : previous.facingZ;
    this.store.set(index, row);
  }

  /** The ground-plane position of entity `index`, or `undefined` when it has no row. */
  positionOf(index: number): TransformPosition | undefined {
    const row = this.store.get(index);
    if (row === undefined) return undefined;
    const out = this.positionScratch;
    out.x = row.x;
    out.z = row.z;
    return out;
  }

  /**
   * Write entity `index`'s ground-plane position into the caller's `out` and
   * return `true`, or return `false` and leave `out` untouched when the slot has
   * no row. Reads two columns and builds no row object, so a hot-path caller
   * that reuses `out` allocates nothing (`AGENTS.md` §4).
   */
  xzOf(index: number, out: { x: number; z: number }): boolean {
    if (!this.store.has(index)) return false;
    out.x = this.store.getField(index, "x") ?? 0;
    out.z = this.store.getField(index, "z") ?? 0;
    return true;
  }

  /**
   * Move the interpolation buffer to the current values without changing
   * `x`/`z`/`rotY` — the `R-2.12` "settle" used when an entity is placed for the
   * first time or teleported, so the renderer does not draw a one-tick slide from
   * an unrelated position.
   */
  settle(index: number): void {
    // Same constraint as `moveTo`'s: `SoAStore.get()` hands back a fresh copy, so
    // `const row = this.store.get(index); row.prevX = row.x` would write to the
    // copy and `settle` would be a no-op. Reading a row and writing a row are
    // *different operations*, and only `set` writes — so this is written against
    // the scratch row, through `set`.
    const previous = this.store.get(index);
    if (previous === undefined) return;
    const row = this.rowScratch;
    row.x = previous.x;
    row.z = previous.z;
    row.y = previous.y;
    row.rotY = previous.rotY;
    row.facingX = previous.facingX;
    row.facingZ = previous.facingZ;
    row.prevX = previous.x;
    row.prevZ = previous.z;
    row.prevRotY = previous.rotY;
    this.store.set(index, row);
  }

  // Reused write/read scratch, so no hot-path call allocates. `place` hands the
  // row to `SoAStore.set`, which copies the values out of it.
  private readonly rowScratch: TransformRow = {
    x: 0,
    y: 0,
    z: 0,
    rotY: 0,
    facingX: 0,
    facingZ: 0,
    prevX: 0,
    prevZ: 0,
    prevRotY: 0,
  };
  private readonly positionScratch = { x: 0, z: 0 };
}
