/**
 * The snapshot bridge's LOD split (`13` §7.5): a lane over the triangle threshold owns a
 * coarse pool, a row beyond the tier's LOD distance or past the near-enemy cap draws from
 * it, and the player never does.
 *
 * Rules protected: `13` §7.5 (two levels above 500 triangles, chosen by distance), `13` §7.2
 * (the near-enemy cap that bounds a frame's triangles).
 */
import { describe, expect, it } from "vitest";
import { ENEMY_INSTANCE_CAPACITY, MESH_KIND, VISUALS, createSnapshotBridge } from "@/render/scene";
import { makeSnapshot, translationOf, type RowSpec } from "./snapshot-fixture";

const BASIC = MESH_KIND.ENEMY_BASIC;

function basicRow(index: number, x: number): RowSpec {
  return { index, x, z: 0, meshKind: BASIC };
}

describe("snapshot bridge LOD split — 13 §7.5", () => {
  it("declares a coarse pool for every lane over the triangle threshold and none for the rest", () => {
    const bridge = createSnapshotBridge();
    expect(VISUALS[BASIC]!.hasLod).toBe(true);
    for (const visual of VISUALS) {
      expect(bridge.farPools[visual.meshKind] !== null, visual.id).toBe(visual.hasLod);
    }
    expect(bridge.farPools[MESH_KIND.UNSPECIFIED_OR_PROJECTILE]).toBeNull();
  });

  it("draws a row beyond the LOD distance from the coarse pool and a nearer row from the full one", () => {
    const bridge = createSnapshotBridge(undefined, null, {
      distanceM: 30,
      nearCap: ENEMY_INSTANCE_CAPACITY,
    });
    bridge.update(
      makeSnapshot([basicRow(1, 29), basicRow(2, 31), basicRow(3, -45)], { tick: 1, alpha: 0 }),
    );
    expect(bridge.pools[BASIC]!.live).toBe(1);
    expect(bridge.farPools[BASIC]!.live).toBe(2);
    expect(translationOf(bridge.pools[BASIC]!, 0)[0]).toBeCloseTo(29, 5);
    expect(translationOf(bridge.farPools[BASIC]!, 1)[0]).toBeCloseTo(-45, 5);
    expect(bridge.stats.coarse).toBe(2);
    expect(bridge.stats.drawn).toBe(4); // three rows and the player
  });

  it("spends the near-enemy cap in row order and sends the rest to the coarse pool", () => {
    const bridge = createSnapshotBridge(undefined, null, { distanceM: 30, nearCap: 4 });
    const rows: RowSpec[] = [];
    for (let i = 0; i < 10; i += 1) rows.push(basicRow(i + 1, 1));
    bridge.update(makeSnapshot(rows, { tick: 1, alpha: 0 }));
    expect(bridge.pools[BASIC]!.live).toBe(4);
    expect(bridge.farPools[BASIC]!.live).toBe(6);
  });

  it("shares the near-enemy cap across enemy lanes", () => {
    const bridge = createSnapshotBridge(undefined, null, { distanceM: 30, nearCap: 3 });
    const elite = MESH_KIND.ENEMY_ELITE;
    bridge.update(
      makeSnapshot(
        [
          basicRow(1, 1),
          { index: 2, x: 1, z: 0, meshKind: elite },
          basicRow(3, 1),
          { index: 4, x: 1, z: 0, meshKind: elite },
        ],
        { tick: 1, alpha: 0 },
      ),
    );
    expect(bridge.pools[BASIC]!.live + bridge.pools[elite]!.live).toBe(3);
    expect(bridge.stats.coarse).toBe(1);
  });

  it("keeps the player on the full model and never counts it against the cap", () => {
    const bridge = createSnapshotBridge(undefined, null, { distanceM: 0.001, nearCap: 0 });
    bridge.update(makeSnapshot([], { tick: 1, alpha: 0, player: { index: 5, x: 500 } }));
    expect(bridge.pools[MESH_KIND.PLAYER]!.live).toBe(1);
    expect(bridge.farPools[MESH_KIND.PLAYER]!.live).toBe(0);
  });

  it("empties the coarse pools each frame", () => {
    const bridge = createSnapshotBridge(undefined, null, { distanceM: 30, nearCap: 0 });
    bridge.update(makeSnapshot([basicRow(1, 5), basicRow(2, 6)], { tick: 1, alpha: 0 }));
    expect(bridge.farPools[BASIC]!.live).toBe(2);
    bridge.update(makeSnapshot([], { tick: 2, alpha: 0 }));
    expect(bridge.farPools[BASIC]!.live).toBe(0);
    expect(bridge.farPools[BASIC]!.matrices[12]).toBe(0);
  });
});
