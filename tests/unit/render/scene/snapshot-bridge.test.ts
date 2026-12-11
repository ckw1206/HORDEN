import { describe, expect, it } from "vitest";
import {
  ENEMY_INSTANCE_CAPACITY,
  HIDDEN_ROW_S,
  MESH_KIND,
  RENDER_DISTANCE_M,
  TINT_PALETTE_LINEAR,
  VISUALS,
  angleLerp,
  composeInstanceMatrix,
  createSnapshotBridge,
  slotOfHandle,
} from "@/render/scene";
import { allocHandle } from "@/core/ecs";
import { makeSnapshot, translationOf, type RowSpec } from "./snapshot-fixture";

const BASIC = MESH_KIND.ENEMY_BASIC;

/** A bridge that draws every row from the full-model pool, so these tests read one pool per lane. */
function nearBridge(): ReturnType<typeof createSnapshotBridge> {
  return createSnapshotBridge(undefined, null, {
    distanceM: Number.POSITIVE_INFINITY,
    nearCap: Number.POSITIVE_INFINITY,
  });
}

function basicRow(index: number, x: number, z = 0, extra: Partial<RowSpec> = {}): RowSpec {
  return { index, x, z, meshKind: BASIC, ...extra };
}

describe("composeInstanceMatrix — 09 §4.3, 09 §11.3 (+Z forward), R-14.7", () => {
  it("places translation in the last column and scale on the diagonal at yaw 0", () => {
    const m = new Float32Array(16);
    composeInstanceMatrix(m, 0, 1, 2, 3, 0, 4, 5, 6);
    expect(Array.from(m)).toEqual([4, 0, -0, 0, 0, 5, 0, 0, 0, 0, 6, 0, 1, 2, 3, 1]);
  });

  it("turns local +Z toward +X at yaw π/2, the forward axis (sin yaw, 0, cos yaw)", () => {
    const m = new Float32Array(16);
    composeInstanceMatrix(m, 0, 0, 0, 0, Math.PI / 2, 1, 1, 1);
    // Column 2 is where local +Z lands.
    expect(m[8]).toBeCloseTo(Math.sin(Math.PI / 2), 6);
    expect(m[9]).toBe(0);
    expect(m[10]).toBeCloseTo(Math.cos(Math.PI / 2), 6);
  });

  it("writes at the offset it is given and touches nothing else", () => {
    const m = new Float32Array(32).fill(9);
    composeInstanceMatrix(m, 16, 0, 0, 0, 0, 1, 1, 1);
    expect(m.slice(0, 16).every((v) => v === 9)).toBe(true);
    expect(m[28]).toBe(0);
    expect(m[31]).toBe(1);
  });
});

describe("angleLerp — 09 §4.2 shortest arc", () => {
  it("crosses ±π by the short way instead of spinning through zero", () => {
    const mid = angleLerp(3.1, -3.1, 0.5);
    expect(Math.abs(Math.abs(mid) - Math.PI)).toBeLessThan(0.05);
  });

  it("is the plain blend when no wrap is involved", () => {
    expect(angleLerp(0, 1, 0.25)).toBeCloseTo(0.25, 6);
  });
});

describe("slotOfHandle — R-16.7 packed handle", () => {
  it("returns the index of a handle at any generation", () => {
    expect(slotOfHandle(allocHandle(7, 0))).toBe(7);
    expect(slotOfHandle(allocHandle(7, 3))).toBe(7);
    expect(slotOfHandle(allocHandle(123456, 65535))).toBe(123456);
  });
});

describe("snapshot bridge interpolation — R-2.12, 09 §4.2", () => {
  it("blends a matched row between the previous and current tick by alpha", () => {
    const bridge = nearBridge();
    bridge.update(makeSnapshot([basicRow(1, 0)], { tick: 1, alpha: 0 }));
    bridge.update(makeSnapshot([basicRow(1, 10)], { tick: 2, alpha: 0.25 }));
    const pool = bridge.pools[BASIC]!;
    expect(pool.live).toBe(1);
    const [x, y, z] = translationOf(pool, 0);
    expect(x).toBeCloseTo(2.5, 5);
    expect(y).toBeCloseTo(0, 5);
    expect(z).toBeCloseTo(0, 5);
    expect(bridge.stats.blended).toBe(1);
  });

  it("keeps blending when a frame runs no tick, so a fast display still moves smoothly", () => {
    const bridge = nearBridge();
    bridge.update(makeSnapshot([basicRow(1, 0)], { tick: 1, alpha: 0 }));
    bridge.update(makeSnapshot([basicRow(1, 10)], { tick: 2, alpha: 0.2 }));
    const first = translationOf(bridge.pools[BASIC]!, 0)[0];
    bridge.update(makeSnapshot([basicRow(1, 10)], { tick: 2, alpha: 0.6 }));
    const second = translationOf(bridge.pools[BASIC]!, 0)[0];
    expect(first).toBeCloseTo(2, 5);
    expect(second).toBeCloseTo(6, 5);
  });

  it("draws alpha 1 at the current tick and alpha 0 at the previous one", () => {
    const bridge = nearBridge();
    bridge.update(makeSnapshot([basicRow(1, 4)], { tick: 1, alpha: 0 }));
    bridge.update(makeSnapshot([basicRow(1, 8)], { tick: 2, alpha: 1 }));
    expect(translationOf(bridge.pools[BASIC]!, 0)[0]).toBeCloseTo(8, 5);
    bridge.update(makeSnapshot([basicRow(1, 8)], { tick: 2, alpha: 0 }));
    expect(translationOf(bridge.pools[BASIC]!, 0)[0]).toBeCloseTo(4, 5);
  });

  it("clamps an out-of-range alpha instead of extrapolating", () => {
    const bridge = nearBridge();
    bridge.update(makeSnapshot([basicRow(1, 0)], { tick: 1, alpha: 0 }));
    bridge.update(makeSnapshot([basicRow(1, 10)], { tick: 2, alpha: 5 }));
    expect(translationOf(bridge.pools[BASIC]!, 0)[0]).toBeCloseTo(10, 5);
    bridge.update(makeSnapshot([basicRow(1, 10)], { tick: 2, alpha: -3 }));
    expect(translationOf(bridge.pools[BASIC]!, 0)[0]).toBeCloseTo(0, 5);
  });

  it("matches by packed handle: a recycled slot never blends from the old entity", () => {
    const bridge = nearBridge();
    bridge.update(makeSnapshot([basicRow(1, 0, 0, { gen: 0 })], { tick: 1, alpha: 0 }));
    bridge.update(makeSnapshot([basicRow(1, 10, 0, { gen: 1 })], { tick: 2, alpha: 0.5 }));
    // Same slot index, new generation: drawn at its own position, not halfway.
    expect(translationOf(bridge.pools[BASIC]!, 0)[0]).toBeCloseTo(10, 5);
    expect(bridge.stats.blended).toBe(0);
    expect(bridge.stats.spawned).toBe(1);
  });

  it("matches each row to its own counterpart when rows appear and disappear between ticks", () => {
    const bridge = nearBridge();
    bridge.update(
      makeSnapshot([basicRow(1, 0), basicRow(2, 100), basicRow(4, 40)], { tick: 1, alpha: 0 }),
    );
    // Row 2 despawns, row 3 spawns, rows 1 and 4 move.
    bridge.update(
      makeSnapshot([basicRow(1, 10), basicRow(3, 77), basicRow(4, 60)], { tick: 2, alpha: 0.5 }),
    );
    const pool = bridge.pools[BASIC]!;
    expect(pool.live).toBe(3);
    expect(translationOf(pool, 0)[0]).toBeCloseTo(5, 5); // row 1: 0 → 10
    expect(translationOf(pool, 1)[0]).toBeCloseTo(77, 5); // row 3 spawned: current pose
    expect(translationOf(pool, 2)[0]).toBeCloseTo(50, 5); // row 4: 40 → 60
    expect(bridge.stats.blended).toBe(2);
    expect(bridge.stats.spawned).toBe(1);
  });

  it("does not draw a row that is only in the previous tick", () => {
    const bridge = nearBridge();
    bridge.update(makeSnapshot([basicRow(1, 0), basicRow(2, 5)], { tick: 1, alpha: 0 }));
    bridge.update(makeSnapshot([basicRow(1, 1)], { tick: 2, alpha: 0.5 }));
    expect(bridge.pools[BASIC]!.live).toBe(1);
  });

  it("draws the first snapshot unblended and counts nothing as spawned", () => {
    const bridge = nearBridge();
    bridge.update(makeSnapshot([basicRow(1, 9)], { tick: 5, alpha: 0.5 }));
    expect(translationOf(bridge.pools[BASIC]!, 0)[0]).toBeCloseTo(9, 5);
    expect(bridge.stats.blended).toBe(0);
    expect(bridge.stats.spawned).toBe(0);
  });

  it("treats a tick that goes backwards as a new run and does not blend across it", () => {
    const bridge = nearBridge();
    bridge.update(makeSnapshot([basicRow(1, 100)], { tick: 500, alpha: 0 }));
    bridge.update(makeSnapshot([basicRow(1, 0)], { tick: 2, alpha: 0.5 }));
    expect(translationOf(bridge.pools[BASIC]!, 0)[0]).toBeCloseTo(0, 5);
    expect(bridge.stats.blended).toBe(0);
  });

  it("hide stops drawing one handle's row, for a while, and leaves the other rows", () => {
    const bridge = nearBridge();
    const rows = [basicRow(1, 0), basicRow(2, 5)];
    bridge.update(makeSnapshot(rows, { tick: 1, alpha: 1 }), undefined, 0.016);
    expect(bridge.pools[BASIC]!.live).toBe(2);
    // A dying enemy stays in the snapshot for its DYING window; the death ghost draws it instead.
    bridge.hide(allocHandle(1, 0));
    bridge.update(makeSnapshot(rows, { tick: 2, alpha: 1 }), undefined, 0.016);
    expect(bridge.pools[BASIC]!.live).toBe(1);
    expect(translationOf(bridge.pools[BASIC]!, 0)[0]).toBeCloseTo(5, 5);
    bridge.update(makeSnapshot(rows, { tick: 3, alpha: 1 }), undefined, HIDDEN_ROW_S + 0.1);
    expect(bridge.pools[BASIC]!.live).toBe(2);
  });

  it("reset forgets the previous tick", () => {
    const bridge = nearBridge();
    bridge.update(makeSnapshot([basicRow(1, 0)], { tick: 1, alpha: 0 }));
    bridge.reset();
    bridge.update(makeSnapshot([basicRow(1, 10)], { tick: 2, alpha: 0.5 }));
    expect(translationOf(bridge.pools[BASIC]!, 0)[0]).toBeCloseTo(10, 5);
  });

  it("skips a row whose transform is not finite rather than writing NaN into a matrix", () => {
    const bridge = nearBridge();
    bridge.update(makeSnapshot([basicRow(1, Number.NaN), basicRow(2, 3)], { tick: 1, alpha: 0 }));
    const pool = bridge.pools[BASIC]!;
    expect(pool.live).toBe(1);
    expect(pool.matrices.every((v) => Number.isFinite(v))).toBe(true);
    expect(bridge.stats.skipped).toBe(1);
  });
});

describe("snapshot bridge routing through the registry — 09 §3.1, 10 §8 R14", () => {
  it("sends each mesh-kind lane to the pool of that kind", () => {
    const bridge = nearBridge();
    const rows: RowSpec[] = VISUALS.filter((v) => v.meshKind !== MESH_KIND.PLAYER).map((v, i) => ({
      index: i + 1,
      x: i,
      z: 0,
      meshKind: v.meshKind,
    }));
    bridge.update(makeSnapshot(rows, { tick: 1, alpha: 0 }));
    // Every kind holds one row; the player's comes from the snapshot's own player field.
    for (const v of VISUALS) {
      expect(bridge.pools[v.meshKind]!.live, v.id).toBe(1);
    }
  });

  it("draws a lane the registry does not define as the unspecified mark", () => {
    const bridge = nearBridge();
    bridge.update(
      makeSnapshot(
        [
          { index: 1, x: 1, z: 0, meshKind: 999 },
          { index: 2, x: 2, z: 0, meshKind: -4 },
          { index: 3, x: 3, z: 0, meshKind: 1.5 },
        ],
        { tick: 1, alpha: 0 },
      ),
    );
    expect(bridge.pools[MESH_KIND.UNSPECIFIED_OR_PROJECTILE]!.live).toBe(3);
  });

  it("draws a row at its pose with the model's own scale, lifting only a centred model", () => {
    const bridge = nearBridge();
    bridge.update(
      makeSnapshot([basicRow(1, 0), { index: 2, x: 5, z: 0, meshKind: MESH_KIND.XP_ORB }], {
        tick: 1,
        alpha: 0,
      }),
    );
    const m = bridge.pools[BASIC]!.matrices;
    expect([m[0], m[5], m[10], m[13]]).toEqual([1, 1, 1, 0]);
    const orb = bridge.pools[MESH_KIND.XP_ORB]!.matrices;
    expect(orb[13]).toBeCloseTo(VISUALS[MESH_KIND.XP_ORB]!.liftM, 6);
    expect(VISUALS[MESH_KIND.XP_ORB]!.liftM).toBeGreaterThan(0);
    expect(VISUALS[BASIC]!.liftM).toBe(0);
  });

  it("writes the tint lane as the instance colour, white for lane 0 (09 §10.9)", () => {
    const bridge = nearBridge();
    bridge.update(
      makeSnapshot([basicRow(1, 0, 0, { tint: 3 }), basicRow(2, 5, 0, { tint: 0 })], {
        tick: 1,
        alpha: 0,
      }),
    );
    const enemy = bridge.pools[BASIC]!.colors;
    expect(enemy[0]).toBeCloseTo(TINT_PALETTE_LINEAR[9]!, 6);
    expect(enemy[1]).toBeCloseTo(TINT_PALETTE_LINEAR[10]!, 6);
    expect(enemy[2]).toBeCloseTo(TINT_PALETTE_LINEAR[11]!, 6);
    expect(Array.from(enemy.slice(3, 6))).toEqual([1, 1, 1]);
  });
});

describe("snapshot bridge player — 09 §3.1, 09 §5.2", () => {
  it("draws the row carrying the player's handle as the player, whatever its mesh-kind lane", () => {
    const bridge = nearBridge();
    bridge.update(
      makeSnapshot([basicRow(1, 0), basicRow(7, 2)], { tick: 1, alpha: 0, player: { index: 7 } }),
    );
    expect(bridge.pools[MESH_KIND.PLAYER]!.live).toBe(1);
    expect(bridge.pools[BASIC]!.live).toBe(1);
    expect(translationOf(bridge.pools[MESH_KIND.PLAYER]!, 0)[0]).toBeCloseTo(2, 5);
  });

  it("publishes the interpolated player pose for the camera to follow", () => {
    const bridge = nearBridge();
    const row = (x: number) => ({ index: 7, x, z: 0, meshKind: MESH_KIND.PLAYER });
    bridge.update(makeSnapshot([row(0)], { tick: 1, alpha: 0, player: { index: 7 } }));
    bridge.update(makeSnapshot([row(10)], { tick: 2, alpha: 0.3, player: { index: 7, x: 10 } }));
    expect(bridge.player.x).toBeCloseTo(3, 5);
  });

  it("draws the player from the snapshot's own field when the entity block lacks it, once", () => {
    const bridge = nearBridge();
    bridge.update(
      makeSnapshot([basicRow(1, 0)], {
        tick: 1,
        alpha: 0,
        player: { index: 7, x: 4, y: 1, z: -2, rotY: 0.5 },
      }),
    );
    expect(bridge.pools[MESH_KIND.PLAYER]!.live).toBe(1);
    expect(bridge.player.x).toBe(4);
    const [x, y, z] = translationOf(bridge.pools[MESH_KIND.PLAYER]!, 0);
    expect(x).toBeCloseTo(4, 5);
    expect(y).toBeCloseTo(1, 5);
    expect(z).toBeCloseTo(-2, 5);
  });

  it("keeps the class lane after the player row despawns (R-7.6, R-27.13), not the first class", () => {
    for (const cls of [MESH_KIND.PLAYER_AQUAFIN, MESH_KIND.PLAYER_THORNBACK]) {
      const bridge = nearBridge();
      const alive = { index: 7, x: 0, z: 0, meshKind: cls };
      bridge.update(makeSnapshot([alive], { tick: 1, alpha: 0, player: { index: 7 } }));
      expect(bridge.player.lane).toBe(cls);
      // Despawned: the block carries no player row and the snapshot's handle is null.
      bridge.update(makeSnapshot([basicRow(1, 3)], { tick: 2, alpha: 0, player: { index: 0 } }));
      expect(bridge.player.lane).toBe(cls);
      expect(bridge.pools[cls]!.live).toBe(1);
      expect(bridge.pools[MESH_KIND.PLAYER]!.live).toBe(0);
      bridge.reset();
      bridge.update(makeSnapshot([basicRow(1, 3)], { tick: 1, alpha: 0, player: { index: 0 } }));
      expect(bridge.player.lane).toBe(MESH_KIND.PLAYER);
      // A smaller tick is a new run, as `reset` is: the default until a player row arrives.
      bridge.update(makeSnapshot([alive], { tick: 5, alpha: 0, player: { index: 7 } }));
      expect(bridge.player.lane).toBe(cls);
      bridge.update(makeSnapshot([basicRow(1, 3)], { tick: 2, alpha: 0, player: { index: 0 } }));
      expect(bridge.player.lane).toBe(MESH_KIND.PLAYER);
      bridge.update(makeSnapshot([alive], { tick: 3, alpha: 0, player: { index: 7 } }));
      expect(bridge.player.lane).toBe(cls);
    }
  });
});

describe("snapshot bridge distance cull — 13 §7.5 PERF_RENDER_DISTANCE_M", () => {
  it("skips rows beyond the render distance from the player and draws those inside it", () => {
    const bridge = nearBridge();
    bridge.update(
      makeSnapshot(
        [
          basicRow(1, RENDER_DISTANCE_M - 1),
          basicRow(2, RENDER_DISTANCE_M + 1),
          basicRow(3, -(RENDER_DISTANCE_M + 50)),
        ],
        { tick: 1, alpha: 0 },
      ),
    );
    expect(bridge.pools[BASIC]!.live).toBe(1);
    expect(bridge.stats.culled).toBe(2);
  });

  it("measures from the player, not the origin", () => {
    const bridge = nearBridge();
    const far = RENDER_DISTANCE_M * 3;
    bridge.update(
      makeSnapshot([basicRow(1, far + 10)], { tick: 1, alpha: 0, player: { index: 9, x: far } }),
    );
    expect(bridge.pools[BASIC]!.live).toBe(1);
  });

  it("never culls the player", () => {
    const bridge = nearBridge();
    const row = { index: 7, x: 5000, z: 0, meshKind: MESH_KIND.PLAYER };
    bridge.update(makeSnapshot([row], { tick: 1, alpha: 0, player: { index: 7, x: 0 } }));
    expect(bridge.pools[MESH_KIND.PLAYER]!.live).toBe(1);
  });
});

describe("snapshot bridge pool caps — R-11.14, 13 §3", () => {
  it("drops and counts rows past a kind's capacity instead of growing", () => {
    const bridge = nearBridge();
    const rows: RowSpec[] = [];
    for (let i = 0; i < ENEMY_INSTANCE_CAPACITY + 5; i += 1) rows.push(basicRow(i + 1, 0, 0));
    bridge.update(makeSnapshot(rows, { tick: 1, alpha: 0 }));
    const pool = bridge.pools[BASIC]!;
    expect(pool.live).toBe(ENEMY_INSTANCE_CAPACITY);
    expect(bridge.stats.dropped).toBe(5);
    expect(pool.matrices.length).toBe(ENEMY_INSTANCE_CAPACITY * 16);
  });

  it("refills from empty each frame: a smaller frame leaves no stale rows", () => {
    const bridge = nearBridge();
    bridge.update(
      makeSnapshot([basicRow(1, 0), basicRow(2, 1), basicRow(3, 2)], { tick: 1, alpha: 0 }),
    );
    expect(bridge.pools[BASIC]!.live).toBe(3);
    bridge.update(makeSnapshot([basicRow(1, 0)], { tick: 2, alpha: 0 }));
    expect(bridge.pools[BASIC]!.live).toBe(1);
    expect(bridge.pools[BASIC]!.matrices[16]).toBe(0);
  });

  it("ignores rows beyond the bridge's row capacity and counts them", () => {
    const bridge = createSnapshotBridge(2);
    bridge.update(
      makeSnapshot([basicRow(1, 0), basicRow(2, 1), basicRow(3, 2)], { tick: 1, alpha: 0 }),
    );
    expect(bridge.pools[BASIC]!.live).toBe(2);
    expect(bridge.stats.skipped).toBe(1);
  });

  it("reuses the same backing arrays on every update", () => {
    const bridge = nearBridge();
    const before = bridge.pools.map((p) => [p.matrices, p.colors] as const);
    for (let tick = 1; tick <= 4; tick += 1) {
      bridge.update(makeSnapshot([basicRow(1, tick)], { tick, alpha: 0.5 }));
    }
    bridge.pools.forEach((p, i) => {
      expect(p.matrices).toBe(before[i]![0]);
      expect(p.colors).toBe(before[i]![1]);
    });
  });
});
