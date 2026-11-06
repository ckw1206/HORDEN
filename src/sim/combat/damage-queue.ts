/**
 * `sim/combat/damage-queue` — the per-tick damage queue `DamageSystem` drains
 * (`02` §5.3 row 10: *"Drain the damage queue through pipeline steps 0–9
 * (R-6.1)"*; `02` §5.5's deferred-trigger rule, R-18.6).
 *
 * Collision, projectiles and abilities **queue** a damage instance; the
 * `DamageSystem` drains the queue through `runPipeline` in FIFO order within the
 * tick. Damage a handler enqueues during the drain is carried to the **next
 * tick** (R-18.6): `drain` resolves only what was queued when it began, so a hit
 * can never cascade an unbounded chain within one tick, and nothing is lost.
 *
 * Determinism (`AGENTS.md` §4). The queue is a plain array used as a FIFO:
 * `enqueue` pushes, `drain` walks the indices queued at its start ascending and
 * then removes them. Order is arrival order, never `Map`/`Set`/key order. Drain
 * visits live slots ascending (R-2.11).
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
   * Visit every instance queued **before the drain began**, in arrival order,
   * then remove exactly those. The visitor receives one instance at a time and
   * the drain does not re-enter.
   *
   * `R-18.6`: damage a handler enqueues while the drain runs is *"queued to the
   * next tick and never resolved within the current instance"*. Such instances
   * land past the drain's starting length, so they are neither visited now nor
   * discarded: they are shifted to the front, in their arrival order, and the
   * next tick's drain resolves them.
   *
   * **No hot-path allocation** (`AGENTS.md` §4): the carried tail is compacted in
   * place and the array is truncated, never replaced.
   */
  drain(visitor: (instance: DamageInstance) => void): void {
    const count = this.items.length;
    for (let i = 0; i < count; i += 1) {
      visitor(this.items[i]!);
    }
    const total = this.items.length;
    for (let i = count; i < total; i += 1) {
      this.items[i - count] = this.items[i]!;
    }
    this.items.length = total - count;
  }

  /** Drop every queued instance (per-tick reset). */
  clear(): void {
    this.items.length = 0;
  }
}
