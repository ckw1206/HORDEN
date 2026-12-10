/**
 * Orbs and projectiles publish handle 0 and carry their pool slot in the row's slot lane. The
 * bridge matches rows across ticks by handle, so a still XP orb must not be blended toward another
 * handle-0 row when the projectile count changes between ticks (`R-2.12`).
 */
import { describe, expect, it } from "vitest";
import { MESH_KIND, createSnapshotBridge } from "@/render/scene";
import type { RenderSnapshot } from "@/core/contracts";
import { makeSnapshot, translationOf, type RowSpec } from "./snapshot-fixture";

const PROJECTILE_BASE = 1 << 20;
const ORB_BASE = PROJECTILE_BASE + 1024;

function frame(tick: number, alpha: number, projectiles: number): RenderSnapshot {
  const rows: RowSpec[] = [{ index: 2, x: 0, z: 0, meshKind: MESH_KIND.ENEMY_BASIC }];
  for (let k = 0; k < projectiles; k += 1) {
    rows.push({
      index: PROJECTILE_BASE + k,
      x: 40 + k * 3,
      z: 5,
      meshKind: MESH_KIND.UNSPECIFIED_OR_PROJECTILE,
    });
  }
  rows.push({ index: ORB_BASE + 0, x: 10, z: 10, meshKind: MESH_KIND.XP_ORB });
  rows.push({ index: ORB_BASE + 1, x: -10, z: 7, meshKind: MESH_KIND.XP_ORB });
  const snap = makeSnapshot(rows, { tick, alpha });
  // Orbs and projectiles are not entity-table rows: they publish handle 0.
  for (let i = 1; i < rows.length; i += 1) snap.entityHandles[i] = 0;
  return snap;
}

describe("bridge matching of handle-0 rows — R-2.12", () => {
  it("keeps still XP orbs where the sim put them when the projectile count changes", () => {
    const bridge = createSnapshotBridge(undefined, null, {
      distanceM: Number.POSITIVE_INFINITY,
      nearCap: Number.POSITIVE_INFINITY,
    });
    bridge.update(frame(10, 0, 3));
    bridge.update(frame(11, 0.5, 1));
    const pool = bridge.pools[MESH_KIND.XP_ORB]!;
    expect(pool.live).toBe(2);
    const xs = [translationOf(pool, 0)[0], translationOf(pool, 1)[0]].sort((a, b) => a - b);
    expect(xs[0]).toBeCloseTo(-10, 4);
    expect(xs[1]).toBeCloseTo(10, 4);
  });
});
