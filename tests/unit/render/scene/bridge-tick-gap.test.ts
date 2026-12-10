/**
 * Interpolation across skipped ticks (`R-2.12`): the drawn moment is `tick - 1 + alpha`, so a
 * frame that stepped two ticks must not hold the picture at the last drawn tick and then jump.
 * A display whose frame time sits on the tick period steps 1, 2, 0, 1 ticks in turn.
 */
import { describe, expect, it } from "vitest";
import { MESH_KIND, createSnapshotBridge } from "@/render/scene";
import { makeSnapshot, translationOf, type RowSpec } from "./snapshot-fixture";

const BASIC = MESH_KIND.ENEMY_BASIC;

function row(x: number): RowSpec {
  return { index: 2, x, z: 0, meshKind: BASIC };
}

describe("bridge interpolation across a tick gap — R-2.12", () => {
  it("draws an entity moving 1 m per tick at tick - 1 + alpha for every frame pattern", () => {
    const bridge = createSnapshotBridge(undefined, null, {
      distanceM: Number.POSITIVE_INFINITY,
      nearCap: Number.POSITIVE_INFINITY,
    });
    // [tick, alpha]: frames that step 1, 2, 0, 2, 1 ticks; x equals the tick (1 m per tick).
    const frames: readonly (readonly [number, number])[] = [
      [10, 0.5],
      [11, 0.25],
      [13, 0.1],
      [13, 0.9],
      [15, 0.5],
      [16, 0.5],
    ];
    // The first frame has no previous tick and draws its row as published.
    bridge.update(makeSnapshot([row(9)], { tick: 9, alpha: 0 }));
    for (const [tick, alpha] of frames) {
      bridge.update(makeSnapshot([row(tick)], { tick, alpha }));
      expect(translationOf(bridge.pools[BASIC]!, 0)[0]).toBeCloseTo(tick - 1 + alpha, 5);
    }
  });
});
