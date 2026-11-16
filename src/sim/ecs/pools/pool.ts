/**
 * `sim/ecs/pools` — the object-pool mechanism and reset-on-acquire contract
 * (`13` §5.1/§5.2; `02` §13 maps `sim/ecs/pools/registry.ts` and its `reset()`
 * here). L2.
 *
 * The contract, verbatim from `13` §5.1:
 *
 * ```ts
 * interface Pool<T> {
 *   readonly capacity: number;   // fixed, set by §5.5; never mutated at runtime
 *   readonly liveCount: number;  // read by the profiler for utilisation (§11.1)
 *   acquire(): T | null;         // null when exhausted (caller applies the overflow policy)
 *   release(item: T): void;      // returns the item to the free-list
 *   reset(item: T): void;        // clears every working field (called by acquire, §5.2)
 *   forEachLive(fn): void;       // ascending index order (R-2.11)
 * }
 * ```
 *
 * **Reset-on-acquire (`13` §5.2, binding).** A pooled object is reset to a
 * fully-known default state when it is *acquired*, not merely when it is
 * released. `acquire` calls `reset(item)` before handing the slot out, so a
 * slot that was never released clean never leaks its previous life's fields
 * into the next user. The reset function must assign *every* working field, not
 * a subset (`reset` is defined per component: `02` §13, R-7.7). The pool cannot
 * enforce totality — it calls the supplied `reset` — so the round-trip test
 * (`14` §9) is the assertion that catches a missing `reset` line.
 *
 * **Fixed capacity, no growth (`13` §5.3, R-18.17).** Every slot is allocated
 * once at construction (`13` §5.4: pools are preallocated in `BOOTSTRAP` and
 * retained across region transitions, R-13.5). `acquire` at capacity returns
 * `null` and the *caller* applies the §3 overflow policy — the one documented
 * exception, the damage-instance pool's grow on exhaustion (doubling), is a per-pool
 * policy of that pool (`sim/combat` `DamageQueue`), not a property of this mechanism.
 *
 * **No hot-path allocation (`13` §6.1, AGENTS.md §4).** The hot path is any code
 * reached from the fixed-timestep update or the render loop. `acquire` and
 * `release` therefore allocate nothing: the slot objects live for the pool's
 * lifetime and the free-list is a plain array mutated with `pop`/`push`.
 *
 * **O(1) release (`13` §6.1).** `release(item)` maps an item back to its slot
 * through a construction-time identity index rather than a linear scan, so its
 * cost does not grow with `capacity`. The index is built once from the
 * preallocated slots and is only ever read, never iterated.
 *
 * **Determinism (`AGENTS.md` §4, R-16.4).** The free-list is insertion-ordered
 * by construction and `forEachLive` walks the slot array by ascending index, so
 * neither depends on `Map`/`Set` or plain-object key order.
 *
 * Scope (`15` §5 M1): this module owns the *mechanism* and the named sim pools'
 * capacities. It does not declare the component rows each pool holds — those
 * are the rules of the tasks that own those components (`02` §4.4), and M1's
 * world holds a player capsule and nothing else.
 */

/** Construction options for a `Pool<T>`. */
export interface PoolOptions<T> {
  /** Fixed slot count, read from `13` §5.5 (never mutated at runtime). */
  readonly capacity: number;
  /**
   * Build one slot's initial value. Called `capacity` times at construction and
   * **never** on the hot path (`13` §5.4).
   */
  readonly create: () => T;
  /**
   * Assign every working field of `item` its default. Called by `acquire`
   * before the slot is handed out (`13` §5.2).
   */
  readonly reset: (item: T) => void;
}

/**
 * A fixed-capacity object pool (`13` §5.1). Slots are allocated once at
 * construction; `acquire`/`release` only move slot indices between the in-use
 * set and the free-list.
 */
export class Pool<T> {
  /** Fixed capacity (`13` §5.5); read-only to every consumer. */
  readonly capacity: number;

  private readonly resetFn: (item: T) => void;
  /** Preallocated slots, indexed `0..capacity-1`. Never replaced. */
  private readonly slots: T[];
  /** `inUse[i]` is true while slot `i` is held by a caller. */
  private readonly inUse: boolean[];
  /** Slot indices free for reuse, LIFO (`02` §4.2's free-list discipline). */
  private readonly freeList: number[];
  /**
   * Item → slot index, built once at construction. `release` must map an item
   * back to its slot; a linear identity scan would make it O(capacity) on the
   * hot path (`13` §6.1, AGENTS.md §4), so the lookup is a construction-time
   * `Map`. It is never iterated — only `get` — so no order-sensitive result
   * depends on it (R-16.4); the slots are preallocated and never replaced
   * (`13` §5.4), so the index is stable for the pool's life. First slot wins,
   * matching the scan it replaces when two slots shared an identity.
   */
  private readonly slotIndexOf: Map<T, number> = new Map();
  /** Number of slots currently held. */
  private live = 0;

  constructor(options: PoolOptions<T>) {
    this.capacity = options.capacity;
    this.resetFn = options.reset;
    this.slots = new Array<T>(options.capacity);
    this.inUse = new Array<boolean>(options.capacity);
    this.freeList = new Array<number>(options.capacity);
    for (let i = 0; i < options.capacity; i++) {
      this.slots[i] = options.create();
      this.inUse[i] = false;
      if (!this.slotIndexOf.has(this.slots[i]!)) this.slotIndexOf.set(this.slots[i]!, i);
      // Fill the free-list high-to-low so the first `acquire` pops index 0 and
      // hands out ascending indices initially, matching the index order stores
      // and the profiler read (R-2.11).
      this.freeList[options.capacity - 1 - i] = i;
    }
  }

  /** Number of slots currently held, read by the profiler (`13` §11.1). */
  get liveCount(): number {
    return this.live;
  }

  /**
   * Take a slot, reset to its default first (`13` §5.2), or `null` at capacity
   * (`13` §5.3). Allocates nothing: it pops a slot index off the free-list.
   */
  acquire(): T | null {
    const index = this.freeList.pop();
    if (index === undefined) return null;
    const item = this.slots[index]!;
    this.resetFn(item);
    this.inUse[index] = true;
    this.live += 1;
    return item;
  }

  /**
   * Return a held slot to the free-list. A slot already free is ignored, so a
   * double release cannot put an index on the free-list twice (which would make
   * the pool hand out one slot to two callers).
   */
  release(item: T): void {
    const index = this.slotIndexOf.get(item) ?? -1;
    if (index < 0 || !this.inUse[index]) return;
    this.inUse[index] = false;
    this.freeList.push(index);
    this.live -= 1;
  }

  /**
   * Reset a held or free slot to its default, without moving it in or out of
   * the in-use set.
   */
  reset(item: T): void {
    this.resetFn(item);
  }

  /**
   * Visit every held slot in ascending slot-index order (R-2.11). A plain
   * indexed loop over the slot array — no `Map`/`Set` iteration, no key order
   * (R-16.4), and no closure created per call (the caller passes one visitor).
   * The visitor also receives the slot index.
   */
  forEachLive(visitor: (item: T, slotIndex: number) => void): void {
    for (let i = 0; i < this.slots.length; i++) {
      if (this.inUse[i]) visitor(this.slots[i]!, i);
    }
  }
}
