/**
 * The render sink's impact queue (`R-28.2`, `R-28.4`, `R-28.8`): `EntityDied`, `KnockbackApplied`,
 * `BossDefeated` and `UltimateUsed` reach the renderer through a preallocated queue, in order,
 * each with the handle it is about; other events, and the hit and cast events, do not.
 */
import { describe, expect, it } from "vitest";
import { createHitFlashSink } from "@/app/run";
import type { EntityHandle } from "@/core/ids";
import { IMPACT_KIND } from "@/render/scene";

const h = (n: number): EntityHandle => n as EntityHandle;

describe("createHitFlashSink — impact events", () => {
  it("R-28: queues the four impact events with their cause and handle, in order", () => {
    const sink = createHitFlashSink(8);
    sink.emit({ kind: "EntityDied", tick: 1, handle: h(5), sourceHandle: h(1) });
    sink.emit({
      kind: "KnockbackApplied",
      tick: 1,
      targetHandle: h(2),
      sourceHandle: h(3),
      impulse: 4,
    });
    sink.emit({ kind: "BossDefeated", tick: 1, handle: h(6), tier: "boss" as never });
    sink.emit({ kind: "UltimateUsed", tick: 1, ownerHandle: h(7), abilityId: "x" as never });
    const seen: [number, number][] = [];
    sink.drainImpacts((i) => seen.push([i.cause, i.handle]));
    expect(seen).toEqual([
      [IMPACT_KIND.DIED, 5],
      [IMPACT_KIND.KNOCKBACK, 2],
      [IMPACT_KIND.BOSS_DEFEATED, 6],
      [IMPACT_KIND.ULTIMATE, 7],
    ]);
    sink.drainImpacts((i) => seen.push([i.cause, i.handle]));
    expect(seen).toHaveLength(4);
  });

  it("R-28: a cast, a despawn and a hit are not impacts, and the impact queue does not eat hits", () => {
    const sink = createHitFlashSink(8);
    sink.emit({
      kind: "AbilityFired",
      tick: 1,
      ownerHandle: h(1),
      abilityId: "x" as never,
      slotIndex: 0,
      targetHandle: h(2),
      origin: { x: 0, y: 0, z: 0 },
    });
    sink.emit({ kind: "EntityDespawned", tick: 1, handle: h(9) });
    sink.emit({
      kind: "DamageDealt",
      tick: 1,
      sourceHandle: h(1),
      targetHandle: h(2),
      amount: 3,
      overkill: 0,
      element: "Physical" as never,
      wasCrit: true,
      abilityId: "a" as never,
    });
    let impacts = 0;
    sink.drainImpacts(() => (impacts += 1));
    expect(impacts).toBe(0);
    const hits: number[] = [];
    sink.drain((t) => hits.push(t));
    expect(hits).toEqual([2]);
  });

  it("R-28: a frame with more impacts than the queue holds drops the surplus", () => {
    const sink = createHitFlashSink(2);
    for (let i = 0; i < 5; i += 1) {
      sink.emit({ kind: "EntityDied", tick: 1, handle: h(i), sourceHandle: h(1) });
    }
    let n = 0;
    sink.drainImpacts(() => (n += 1));
    expect(n).toBe(2);
  });
});
