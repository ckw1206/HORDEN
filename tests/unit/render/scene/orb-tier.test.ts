// R-24.5: the snapshot bridge draws each XP orb at the tier its `orbValues` entry picks, size
// and colour together; a snapshot without `orbValues` draws every orb at the small size.
import { describe, expect, it } from "vitest";
import { MESH_KIND } from "@/core/contracts";
import { XP_ORB_SCALE } from "@/render/feedback";
import { COLOR_FLOATS, createSnapshotBridge, visualIndexForMeshKind } from "@/render/scene";
import { makeSnapshot } from "./snapshot-fixture";

const VALUES = [1, 10, 50];

function drawOrbs(withValues: boolean) {
  const bridge = createSnapshotBridge();
  const snap = makeSnapshot(
    VALUES.map((_, i) => ({ index: i + 1, x: i, z: 3, meshKind: MESH_KIND.XP_ORB })),
    { tick: 1, alpha: 1, player: { index: 50 } },
  );
  if (withValues) snap.orbValues = new Float32Array(VALUES);
  bridge.update(snap);
  const pool = bridge.pools[visualIndexForMeshKind(MESH_KIND.XP_ORB)]!;
  expect(pool.live).toBe(VALUES.length);
  return VALUES.map((_, slot) => {
    const m = slot * 16;
    const sx = Math.hypot(pool.matrices[m]!, pool.matrices[m + 1]!, pool.matrices[m + 2]!);
    const c = slot * COLOR_FLOATS;
    return { scale: sx, color: Array.from(pool.colors.slice(c, c + 3)) };
  });
}

describe("XP orb tiers in the snapshot bridge (R-24.5)", () => {
  it("scales and recolours each orb by its value's tier", () => {
    const drawn = drawOrbs(true);
    drawn.forEach((d, tier) => expect(d.scale).toBeCloseTo(XP_ORB_SCALE[tier]!, 5));
    expect(drawn[0]!.color).not.toEqual(drawn[1]!.color);
    expect(drawn[1]!.color).not.toEqual(drawn[2]!.color);
  });

  it("control: without orbValues every orb is one size and one colour", () => {
    const drawn = drawOrbs(false);
    expect(new Set(drawn.map((d) => d.scale.toFixed(5))).size).toBe(1);
    expect(new Set(drawn.map((d) => d.color.join())).size).toBe(1);
  });
});
