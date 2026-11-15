/**
 * `13` §5.3 / §3 row 11: the damage queue is preallocated to the damage-instance pool
 * capacity, never drops, doubles once per overflow and counts each doubling (gate A10).
 */
import { describe, expect, it } from "vitest";
import { createDamageInstance, DamageQueue, type DamageInstance } from "@/sim/combat";
import { POOL_CAPACITIES } from "@/sim/ecs/pools";

function fill(queue: DamageQueue, n: number): DamageInstance[] {
  const out: DamageInstance[] = [];
  for (let i = 0; i < n; i += 1) {
    const instance = createDamageInstance();
    instance.seq = i;
    out.push(instance);
    queue.enqueue(instance);
  }
  return out;
}

describe("DamageQueue capacity (13 §5.3)", () => {
  it("defaults to POOL_CAPACITIES.damageInstance and does not grow at exactly capacity", () => {
    const queue = new DamageQueue();
    expect(queue.capacity).toBe(POOL_CAPACITIES.damageInstance);
    fill(queue, POOL_CAPACITIES.damageInstance);
    expect(queue.growthEvents).toBe(0);
    expect(queue.length).toBe(POOL_CAPACITIES.damageInstance);
  });

  it("one past capacity doubles once, counts it, and drops nothing; order is arrival order", () => {
    const queue = new DamageQueue(4);
    const queued = fill(queue, 5);
    expect(queue.growthEvents).toBe(1);
    expect(queue.capacity).toBe(8);
    const seen: number[] = [];
    queue.drain((instance) => seen.push(instance.seq));
    expect(seen).toEqual(queued.map((i) => i.seq));
    expect(queue.length).toBe(0);
    fill(queue, 8);
    expect(queue.growthEvents).toBe(1);
    fill(queue, 1);
    expect(queue.growthEvents).toBe(2);
  });

  it("R-18.6: instances enqueued during a drain carry to the next drain, in order", () => {
    const queue = new DamageQueue(2);
    fill(queue, 2);
    const seen: number[] = [];
    let carried = 0;
    queue.drain((instance) => {
      seen.push(instance.seq);
      const extra = createDamageInstance();
      extra.seq = 100 + carried;
      carried += 1;
      queue.enqueue(extra);
    });
    expect(seen).toEqual([0, 1]);
    expect(queue.length).toBe(2);
    const next: number[] = [];
    queue.drain((instance) => next.push(instance.seq));
    expect(next).toEqual([100, 101]);
    queue.clear();
    expect(queue.length).toBe(0);
  });
});
