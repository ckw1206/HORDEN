/**
 * `sim/combat/target-store` — the `Target` store (`02` §4.4). L2.
 *
 * **Why this file exists, and the defect class it closes.** `Target` was declared
 * `=hashed` in `HASHED_FIELDS` (`["targetHandle", "lockedAt"]`) and named in
 * `HASH_STORE_ORDER`, while **no store was ever built** — `createM2ComponentStores`
 * did not include it and `store-construction.ts` classified it `owed` with the
 * reason *"AI think cadence — no writer yet"*. That reason expired: `TargetingSystem`
 * (order 600) writes this store, and `sim/abilities` now fills the
 * `sim.targetRequests` channel it drains.
 *
 * This is the **fifth** instance of one shape in this project, and each previous
 * one made the game quietly not work rather than fail loudly:
 *
 * - `Boss` (M5-T8) — declared `=hashed`, no store, so a whole-run `R-16.5` hash
 *   covered none of the boss FSM and skipped the missing store **silently**.
 * - `Enemy` (M6 B2) and `Player` (M6-CAPABILITY) — same, until each got a writer.
 * - `Transform` (`task-15` seam 1) — same, and this seat built it.
 *
 * The common failure is that `stateHash` **skips a missing store silently**, so a
 * declared-but-absent store is invisible to every test that reads only hashes. It
 * surfaces only when something tries to *write* it and finds nothing there.
 *
 * **What was broken without it.** `writeTarget` in `systems/targeting-system.ts`
 * reads this store and returns early on `undefined`, so the targeting pass
 * computed a correct target and then **discarded it every tick**. `AbilitySystem`'s
 * `hasResolvedTarget` reads the same store and returns `false` for a missing one, so
 * `planFires` saw no valid target and `R-5.3`'s "while a valid target exists" was
 * honestly false forever. Measured: with the request filler wired and this store
 * absent, `sim.targetRequests.length` went 0 → 1 while **zero** projectiles spawned,
 * because the answer was thrown away between the two.
 *
 * **Hashed, per `02` §7.4.1's own classification** — this is not a new decision.
 * The fold reads `targetHandle` (which entity an ability is pointed at, so a
 * future tick's damage lands elsewhere) and `lockedAt` (the `R-4.4` lock-on
 * watermark). Both are state whose divergence would change a future tick, which is
 * §7.4.1's own test for `=hashed`.
 */
import { SoAStore } from "@/sim/ecs";

/**
 * The `Target` row's column names, in declaration order.
 *
 * `targetHandle` is a packed `EntityHandle` stored as a number (`R-16.7`). It is
 * `0` for "no target", because a flat `Float64` column cannot hold `null` and the
 * handle packer reserves index 0's space — readers test `targetHandle !== 0`
 * rather than truthiness, which is the same convention the acceptance test uses.
 */
export const TARGET_STORE_FIELDS = ["targetHandle", "lockedAt"] as const;

/** The `Target` store's row shape. */
export type TargetRow = Record<(typeof TARGET_STORE_FIELDS)[number], number>;

/**
 * The `Target` store (`02` §4.4). One instance per world, built into
 * `world.stores.byName` by `createM2ComponentStores`, so `TargetingSystem` and the
 * `R-16.5` fold read **the same** instance — no component store is invisible to
 * the hash (`02` line 745).
 */
export class TargetStore {
  private readonly store = new SoAStore<(typeof TARGET_STORE_FIELDS)[number]>(TARGET_STORE_FIELDS);

  /** Write a full row for entity slot `index` (`R-2.11`: stores are index-keyed). */
  set(index: number, row: TargetRow): void {
    this.store.set(index, row);
  }

  /** The row for entity slot `index`, or `undefined` if the slot carries none. */
  get(index: number): TargetRow | undefined {
    return this.store.get(index);
  }

  /**
   * Write a resolved target for slot `index` **without allocating a row object**.
   *
   * This is the hot-path write: `writeTarget` runs inside the fixed-timestep update
   * for every resolving targeting request, so building a `TargetRow` literal per
   * call is one allocation per request per tick (`AGENTS.md` §4, `13` §6.1 rule 1).
   *
   * It **creates** the row when the slot has none — occupancy is stamped by
   * `SoAStore.setField`, exactly as `set` stamps it. That distinction is the whole
   * N1 blocker: the previous implementation wrote through `forEachRow`, which visits
   * occupied slots only, so a write trapped inside it could only ever *update* a row
   * and **no row was ever created**. A store nobody can create a row in is a store
   * that silently discards everything written to it.
   */
  setTarget(index: number, targetHandle: number, lockedAt: number): void {
    this.store.setField(index, "targetHandle", targetHandle);
    this.store.setField(index, "lockedAt", lockedAt);
  }

  /**
   * Read **one** field of a slot's row without allocating a row object, or
   * `undefined` when the slot carries no row.
   *
   * The read-side counterpart to {@link setTarget}. `get` builds a fresh row, which
   * on the hot path is one object per call — the reason `writeTarget` allocated
   * ~1 object per resolving request per tick even after the write half was fixed
   * (M7 round 6, F1).
   */
  field(index: number, name: (typeof TARGET_STORE_FIELDS)[number]): number | undefined {
    return this.store.getField(index, name);
  }

  /** Whether entity slot `index` carries a `Target` row. */
  has(index: number): boolean {
    return this.store.has(index);
  }

  /** Clear the slot's row (`R-7.7`: a freed slot must not inherit a stale target). */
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
   * rewritten and re-handed for each row — **do not retain it past the callback**
   * and **do not mutate it expecting the change to persist**.
   *
   * That second warning is not boilerplate: a row read from any `SoAStore` is a
   * **copy**, so a caller that writes `row.targetHandle = …` into what a sweep
   * handed it is writing into a throwaway. That exact mistake froze every enemy in
   * this game for the life of the project (`task-15` seam 3's fix, `5fc6147`), and
   * it recurred inside `TransformStore.settle` even after the first fix. Writes go
   * through {@link set} — reading a row and writing a row are different operations.
   */
  forEachRow(fn: (index: number, row: TargetRow) => void): void {
    this.store.forEachRow(fn);
  }
}
