/**
 * The run's event sink queues `StatusApplied` and `StatusExpired` for the renderer (`R-30.7`),
 * in arrival order, beside the hit queue and without confusing the two.
 */
import { describe, expect, it } from "vitest";
import { createHitFlashSink, type StatusRecord } from "@/app/run/hit-flash-sink";
import type { EntityHandle } from "@/core/ids";
import type { AbilityDefId } from "@/core/ids";

const H = (n: number): EntityHandle => n as EntityHandle;

function drain(sink: ReturnType<typeof createHitFlashSink>): StatusRecord[] {
  const out: StatusRecord[] = [];
  sink.drainStatuses((s) => out.push({ ...s }));
  return out;
}

describe("status events through the sink (R-30.7)", () => {
  it("queues applied and expired in order with the target and the status", () => {
    const sink = createHitFlashSink();
    sink.emit({
      kind: "StatusApplied",
      tick: 1,
      targetHandle: H(7),
      statusKind: "Burn",
      stacks: 1,
      sourceHandle: H(1),
    });
    sink.emit({
      kind: "StatusApplied",
      tick: 1,
      targetHandle: H(8),
      statusKind: "Freeze",
      stacks: 1,
      sourceHandle: H(1),
    });
    sink.emit({ kind: "StatusExpired", tick: 9, targetHandle: H(7), statusKind: "Burn" });
    expect(drain(sink)).toEqual([
      { handle: 7, statusKind: "Burn", applied: true },
      { handle: 8, statusKind: "Freeze", applied: true },
      { handle: 7, statusKind: "Burn", applied: false },
    ]);
    expect(drain(sink)).toEqual([]);
  });

  it("does not turn a hit into a status, nor a status into a hit", () => {
    const sink = createHitFlashSink();
    sink.emit({
      kind: "DamageDealt",
      tick: 1,
      sourceHandle: H(1),
      targetHandle: H(2),
      amount: 5,
      overkill: 0,
      element: "Fire",
      wasCrit: false,
      abilityId: "ember_mote" as AbilityDefId,
    });
    sink.emit({
      kind: "StatusApplied",
      tick: 1,
      targetHandle: H(2),
      statusKind: "Burn",
      stacks: 1,
      sourceHandle: H(1),
    });
    const hits: number[] = [];
    sink.drain((h) => hits.push(h));
    expect(hits).toEqual([2]);
    expect(drain(sink)).toHaveLength(1);
  });

  it("drops the surplus past its capacity instead of growing", () => {
    const sink = createHitFlashSink(4);
    for (let i = 0; i < 9; i += 1) {
      sink.emit({
        kind: "StatusApplied",
        tick: 1,
        targetHandle: H(i),
        statusKind: "Slow",
        stacks: 1,
        sourceHandle: H(1),
      });
    }
    expect(drain(sink).map((s) => s.handle)).toEqual([0, 1, 2, 3]);
  });
});
