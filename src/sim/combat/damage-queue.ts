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
 * Capacity (`13` §3 row 11, §5.3). The queue is preallocated to the damage-instance
 * pool capacity (`POOL_CAPACITIES.damageInstance`, `13` §5.5). Damage instances are
 * "pooled, never dropped" (`03` §2), so a full queue does not drop: it doubles its
 * backing store once and counts one growth event, which the profiler reports as
 * `poolGrowthEvents` (gate A10 requires zero in the stress scene).
 *
 * Determinism (`AGENTS.md` §4). `enqueue` writes at the tail index, `drain` walks
 * the indices queued at its start ascending and then removes them. Order is
 * arrival order, never `Map`/`Set`/key order. Drain visits live slots ascending
 * (R-2.11). Growth changes capacity only, never order or content.
 */

import type { DamageInstance } from "./damage-instance";
import { POOL_CAPACITIES } from "../ecs/pools";

/**
 * A FIFO of `DamageInstance` references. Holds references, not ownership: the
 * instances are released by whoever consumed them.
 */
export class DamageQueue {
  private items: (DamageInstance | null)[];
  private count = 0;
  private growths = 0;

  constructor(capacity: number = POOL_CAPACITIES.damageInstance) {
    this.items = new Array<DamageInstance | null>(capacity).fill(null);
  }

  /** Number of queued instances. */
  get length(): number {
    return this.count;
  }

  /** Current backing capacity (`13` §5.3). */
  get capacity(): number {
    return this.items.length;
  }

  /** Doublings performed since construction (`13` §5.3 `pool.grow`, gate A10). */
  get growthEvents(): number {
    return this.growths;
  }

  /** Append an instance (arrival order); doubles the store at capacity (`13` §5.3). */
  enqueue(instance: DamageInstance): void {
    if (this.count === this.items.length) {
      const size = this.items.length;
      this.items.length = size * 2;
      this.items.fill(null, size);
      this.growths += 1;
    }
    this.items[this.count] = instance;
    this.count += 1;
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
   * place into the preallocated store.
   */
  drain(visitor: (instance: DamageInstance) => void): void {
    const drained = this.count;
    for (let i = 0; i < drained; i += 1) {
      visitor(this.items[i]!);
    }
    const total = this.count;
    for (let i = drained; i < total; i += 1) {
      this.items[i - drained] = this.items[i]!;
    }
    for (let i = total - drained; i < total; i += 1) this.items[i] = null;
    this.count = total - drained;
  }

  /** Drop every queued instance (per-tick reset). */
  clear(): void {
    for (let i = 0; i < this.count; i += 1) this.items[i] = null;
    this.count = 0;
  }
}
