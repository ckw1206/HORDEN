/**
 * `sim/combat/damage-queue` — the per-tick damage queue `DamageSystem` drains
 * (`02` §5.3 row 10: *"Drain the damage queue through pipeline steps 0–9
 * (R-6.1)"*; `02` §5.5's deferred-trigger rule, R-18.6; task 21).
 *
 * Collision, projectiles and abilities **queue** a damage instance; the
 * `DamageSystem` drains the queue through `runPipeline` in FIFO order within the
 * tick. Damage triggered by a handler is written to the **next-tick** queue
 * (R-18.6): a hit can never cascade an unbounded chain within one tick. That
 * swap lives in `DamageSystem`, not here; this module owns the ordered buffer.
 *
 * Determinism (`AGENTS.md` §4). The queue is a plain array used as a FIFO:
 * `enqueue` pushes, `drain` walks indices `0..length-1` ascending and then
 * clears. Order is arrival order, never `Map`/`Set`/key order. Drain visits
 * live slots ascending (R-2.11).
 */

import type { DamageInstance } from "./damage-instance";

/**
 * A FIFO of `DamageInstance` references. Holds references, not ownership: the
 * instance slots belong to `DamageInstancePool` and are released by whoever
 * consumed them.
 */
export class DamageQueue {
  private items: DamageInstance[] = [];

  /** Number of queued instances. */
  get length(): number {
    return this.items.length;
  }

  /** Append an instance (arrival order). */
  enqueue(instance: DamageInstance): void {
    this.items.push(instance);
  }

  /**
   * Visit every queued instance in arrival order, then empty the queue. The
   * visitor receives one instance at a time and the drain does not re-enter.
   *
   * **No hot-path allocation** (`AGENTS.md` §4): the queue is emptied in place
   * (`length = 0`) rather than by swapping in a fresh array. This is safe because
   * `02` §5.5 sends a handler's follow-up damage to the **next-tick** queue — a
   * different `DamageQueue` swapped in by the tick loop — so nothing enqueues
   * into *this* buffer during its own drain.
   */
  drain(visitor: (instance: DamageInstance) => void): void {
    const count = this.items.length;
    for (let i = 0; i < count; i += 1) {
      visitor(this.items[i]!);
    }
    this.items.length = 0;
  }

  /** Drop every queued instance (per-tick reset). */
  clear(): void {
    this.items.length = 0;
  }
}
