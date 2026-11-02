/**
 * `sim/combat/transform-store` — the `Transform` component store (`02` §4.4's
 * `Transform` row, SoA: `(pos, prevPos, rotY, prevRotY)` — *"Swept by movement,
 * collision, spatial-hash rebuild, and interpolation every tick; fixed 5
 * floats"*).
 *
 * **The gap this closes (`task-15` Seam 1).** `02` §4.4 declares 21 component
 * stores and `02` §7.4.1 marks `Transform` **`=hashed`** — *"`pos`, `rotY`"*,
 * with `prevPos`/`prevRotY` explicitly excluded as interpolation-only — and
 * `HASHED_FIELDS.Transform` already named those fields. But no `Transform` store
 * existed, so `sim/hash/store-construction.ts` classified it `owed` with the
 * reason *"entity system — no writer yet"*, and
 * `enemy-movement-system.ts:239` returns early without it. This is the same
 * migration `Enemy` (M6 B2) and `Player` (M6-CAPABILITY) already completed, and
 * this file follows both precedents: build the store, construct it in
 * `createM2ComponentStores`, flip the register entry, delete the `OWED_STORES`
 * row.
 *
 * **Seam 1 of three, and it is not sufficient alone.** With a working
 * `Transform` store injected into a live world the AI-record count is **still
 * 0**: `attachEnemy` (`sim/ai/enemy-movement-system`) has no production caller.
 * That was measured by counterfactual during M6 and is the reason
 * `M7-KICKOFF.md` §2 orders the seams. This file does not claim otherwise.
 *
 * ---
 *
 * ## The column names are NOT invented here — two existing consumers fix them
 *
 * `02` §4.4 names the row `(pos, prevPos, rotY, prevRotY)` and `pos` is a `Vec3`,
 * but a row cannot carry a nested object: `stateHash`'s `foldValue` **throws** on
 * one — *"cannot hash a nested object field — declare its sub-fields in the
 * manifest"* (`sim/hash/state-hash.ts:145`) — precisely so the digest can never
 * depend on object-key order (`AGENTS.md` §4). (`Projectile` is the worked
 * example of the alternative: it keeps `Vec3` `position`/`velocity` objects and
 * is therefore classified `owed` with *"pos/vel are Vec3 from a Pool"*.)
 *
 * So the row is flat, and **the flat spelling is already fixed by code in the
 * tree, not chosen here.** Both consumers were authored in M4 and both read the
 * row by these names:
 *
 * | Consumer | Names it reads/writes |
 * |---|---|
 * | `sim/ai/enemy-movement-system.ts:269,467,528` | `x`, `z` (read and **written**), `facingX`, `facingZ` (written) |
 * | `sim/snapshot/publish-render-snapshot.ts:381` | `x`, `y`, `z`, `rotY` |
 *
 * The AI integration is the decisive one: it **writes** `x`/`z` back through
 * `transform.get(index)`. A store using any other spelling would leave the AI's
 * own movement writes on the floor — enemies would never move — and "fixing" it
 * by editing `sim/ai` would be changing an M4 consumer to suit a new store,
 * which `AGENTS.md` §1 forbids (the owner of a shared artifact is conformed to,
 * not the reverse). The names below are therefore the tree's existing contract.
 *
 * **`posX`/`posZ` are deliberately absent.** An earlier draft of this file used
 * them; the determinism suite caught it immediately, because
 * `rebuildSpatialHash` calls `transform.forEachRow` and read `row["x"]`.
 *
 * ## Why `y` and `facingX`/`facingZ` exist, and why only some are hashed
 *
 * - `x`, `z` — the ground-plane position. `02` §4.4's *"fixed 5 floats"* is
 *   consistent with a ground-plane row, and every spatial query in `sim/ai`,
 *   `sim/spawn/placement` (`:145`, `:160`) and `sim/systems` reads `.x`/`.z`
 *   only. Folded (`02` §7.4.1).
 * - `rotY` — facing rotation. Folded (`02` §7.4.1).
 * - `y` — vertical position, read by the snapshot. Ground-plane runs keep it at
 *   `0` (`placement.ts:145`). **Folded**: `R-2.9`'s kinematic capsule gives the
 *   player gravity, so `y` is real sim state whose divergence would change a
 *   future tick's collision, and `02` §7.4.1's `=hashed` reason for the store is
 *   *"drives movement, collision and targeting"*. Excluding a live position axis
 *   from the hash would let two runs diverge invisibly.
 * - `facingX`/`facingZ` — the `R-11.7` aggro/intent facing the AI mirrors for the
 *   renderer (`enemy-movement-system.ts:473`). **Not folded**: they are a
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
 * the hash (`02` line 745).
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
   * **Why this method has to exist, and why the bug it fixes was invisible.**
   * `SoAStore.get()` builds a **fresh copy** of the row on every call
   * (`ecs/stores.ts:58`: `const row = {} as SoAFields<F>`), so a caller that
   * mutates the returned object is writing into a throwaway. The AI did exactly
   * that at `enemy-movement-system.ts:387` — `row["x"] = selfX + nextVX * DT_S` —
   * so **every enemy's movement integration was discarded and no enemy ever
   * moved**, while `record.intent` (held on the AI record, not the row) stayed
   * correct and pointing at the player. Measured: `nearestEnemyDist` was frozen
   * at 18.05 m at both 2,000 and 12,000 ticks, with `stuckSinceTick = 72` — the
   * AI correctly *believed* it was stuck because it never actually moved.
   *
   * That is the M4 precedent's shape again: a store-mutation bug is invisible to
   * the sim's own tests if nothing asserts that a transform actually *changed*,
   * and obvious the moment you look at pixels or at two ticks' distance.
   *
   * `prevX`/`prevZ`/`prevRotY` are deliberately left alone: the AI integrates
   * position continuously, and `R-2.12`'s interpolation buffer is maintained by
   * {@link place} at spawn. Re-deriving it here would make the renderer
   * interpolate against the *current* tick rather than the previous one.
   */
  moveTo(index: number, x: number, z: number): void {
    // **Allocation-free, and that is the second fix to this method.** The first
    // version discarded the AI's write (the frozen enemies, `5fc6147`); the version
    // that fixed it read the previous row with `get()` to carry the unwritten
    // columns forward — and `SoAStore.get` builds a fresh object per call. These run
    // **per enemy per tick**, twice, so that was ~2 allocations per enemy per tick
    // on the fixed-timestep hot path (`AGENTS.md` §4, `13` §6.1 rule 1), scaling with
    // the enemy population. Measured by the M7 round-7 review: 817 allocations in 50
    // ticks at 5 enemies, and still 87 with the ability path disarmed.
    //
    // `setField` writes one column with no row object, so the fix and the rule are
    // now the same shape rather than two things that happen to coexist.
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
   * **Required, not optional convenience.** Two M4 consumers already call it:
   * `enemy-movement-system`'s `rebuildSpatialHash` (`:525`, which is also where
   * `row["x"]` fixes this store's column names) and the snapshot publisher's
   * `collectRows` (`:381`). Without it the `R-2.10` broad phase rebuild throws
   * `transform.forEachRow is not a function` on the first tick that has a
   * transform row — measured, not hypothesised: this omission failed
   * `tests/determinism/combat-state-hash.test.ts` before the method existed.
   *
   * **The scratch-row hazard (`M7-KICKOFF` §4B.1, the M4 precedent).** `forEachRow`
   * reuses one row object across the sweep. M4's snapshot publisher was rewritten
   * after a reviewer found it **retained** that reused row, so all 251 entities
   * took the last row's values — ~1,558 non-background pixels instead of ~210k.
   * That bug is invisible to the sim's tests and obvious only in pixels. This
   * method deliberately keeps `SoAStore.forEachRow`'s existing contract; callers
   * must copy what they need.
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
   * inside the store means a caller cannot forget it (`M7-KICKOFF` §7.5: *"can a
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
   * Move the interpolation buffer to the current values without changing
   * `x`/`z`/`rotY` — the `R-2.12` "settle" used when an entity is placed for the
   * first time or teleported, so the renderer does not draw a one-tick slide from
   * an unrelated position.
   */
  settle(index: number): void {
    // **This was the same bug as `moveTo`'s, in this same file.** The first
    // version read `const row = this.store.get(index)` and assigned
    // `row.prevX = row.x` — but `SoAStore.get()` hands back a fresh copy
    // (`ecs/stores.ts:58`), so the assignment was discarded and `settle` was a
    // no-op. Found by a reviewer who grepped this file for the pattern rather than
    // trusting that one fix had swept the class; measured with a working control,
    // `prevX` stayed 10 where it should have become 99.
    //
    // The lesson is the one `moveTo`'s docstring states and this method then
    // violated: reading a row and writing a row are *different operations*, and
    // only `set` writes. A fix that repairs one instance of a general bug is a
    // partial fix — so this is written against the scratch row, through `set`.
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
