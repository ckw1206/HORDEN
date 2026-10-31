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
   * visitor receives one instance at a time; it is not re-entered, and an
   * instance enqueued *during* the drain is not visited by this drain (it lands
   * in the fresh buffer, so the next tick resolves it — R-18.6).
   */
  drain(visitor: (instance: DamageInstance) => void): void {
    const current = this.items;
    this.items = [];
    for (let i = 0; i < current.length; i += 1) {
      visitor(current[i]!);
    }
  }

  /** Drop every queued instance (per-tick reset). */
  clear(): void {
    this.items.length = 0;
  }
}
