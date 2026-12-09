/**
 * `R-28.14`: what is drawn for an enemy follows the body's clearing factor. A statused enemy and
 * one winding up an attack stand inside the cleared ring; the status sprite and the telegraph decal
 * shrink with the body (and go with it when it is gone), and an enemy outside the ring keeps both.
 * Real bridge rows, a real clearing table, the real sprite and decal passes. Each test fails if the
 * attachment ignores the factor.
 */
import { describe, expect, it } from "vitest";
import type { InstancedMesh } from "three";
import { ATTACK_ROW_FLOATS } from "@/core/contracts";
import { allocHandle } from "@/core/ecs";
import { createStatusFx } from "@/render/effects";
import {
  MESH_KIND,
  RUN_END_CLEAR_INNER_M,
  RUN_END_CLEAR_OUTER_M,
  clearCrowdAround,
  createCrowdClear,
  createSnapshotBridge,
} from "@/render/scene";
import { createTelegraphDecals, type TelegraphFrame } from "@/render/world";
import { makeSnapshot } from "./snapshot-fixture";

const BASIC = MESH_KIND.ENEMY_BASIC;
const INNER = RUN_END_CLEAR_INNER_M - 0.5;
const MID = (RUN_END_CLEAR_INNER_M + RUN_END_CLEAR_OUTER_M) / 2;
const OUTSIDE = RUN_END_CLEAR_OUTER_M + 1;
const CIRCLE = 0;

/** Three enemies, rows 0..2 (handles 1..3): one inside the ring, one at its edge, one outside. */
function scene() {
  const rows = [INNER, MID, OUTSIDE].map((x, i) => ({ index: i + 1, x, z: 0, meshKind: BASIC }));
  const snap = makeSnapshot(rows, { tick: 10, alpha: 0, player: { index: 9999, x: 0, z: 0 } });
  const bridge = createSnapshotBridge();
  bridge.update(snap);
  const clear = createCrowdClear();
  return { snap, bridge, clear, handles: [1, 2, 3].map((i) => allocHandle(i, 0)) };
}

function clearAll(s: ReturnType<typeof scene>, progress: number): void {
  clearCrowdAround(s.bridge.pools, s.bridge.farPools, s.bridge.shadows, s.clear, 0, 0, progress);
}

describe("R-28.14 the crowd-clear table", () => {
  it("reads 1 for a handle never cleared, the body's factor for a cleared one, and 1 again after a reset", () => {
    const s = scene();
    const a = s.handles[0]!;
    const b = s.handles[1]!;
    const c = s.handles[2]!;
    clearAll(s, 1);
    expect(s.clear.scaleOf(a)).toBeCloseTo(0, 6);
    const k = s.clear.scaleOf(b);
    expect(k).toBeGreaterThan(0.1);
    expect(k).toBeLessThan(0.9);
    expect(s.clear.scaleOf(c)).toBe(1);
    expect(s.clear.scaleOf(allocHandle(77, 0))).toBe(1);
    s.clear.reset();
    expect(s.clear.scaleOf(a)).toBe(1);
    expect(s.clear.scaleOf(b)).toBe(1);
  });
});

describe("R-28.14 a status sprite follows its body", () => {
  const target = {
    setStatusTint: () => undefined,
    clearStatusTint: () => undefined,
    setPoseHold: () => undefined,
  };

  function sprites(follow: boolean) {
    const s = scene();
    const fx = createStatusFx(target, () => 1.2);
    for (const h of s.handles) fx.applied(h, "Burn");
    fx.update(s.snap, 1);
    const whole = fx.live;
    const mesh = fx.root.children[0] as unknown as { instanceMatrix: { array: Float32Array } };
    const sizeAt = (x: number): number => {
      for (let n = 0; n < fx.live; n += 1) {
        if (mesh.instanceMatrix.array[n * 16 + 12] === Math.fround(x))
          return mesh.instanceMatrix.array[n * 16]!;
      }
      return -1;
    };
    const before = { inner: sizeAt(INNER), mid: sizeAt(MID), outside: sizeAt(OUTSIDE) };
    clearAll(s, 1);
    fx.update(s.snap, 1, follow ? s.clear.scaleOf : null);
    return { s, fx, whole, before, sizeAt };
  }

  it("draws none for a body shrunk to nothing, a smaller one for a partly shrunk body, and the same for one outside", () => {
    const { s, fx, whole, before, sizeAt } = sprites(true);
    expect(whole).toBe(3);
    expect(before.inner).toBeGreaterThan(0);
    expect(fx.live, "the cleared body's sprite is gone").toBe(2);
    expect(sizeAt(INNER)).toBe(-1);
    expect(
      sizeAt(MID) / before.mid,
      "the edge body's sprite shrinks by its body's factor",
    ).toBeCloseTo(s.clear.scaleOf(s.handles[1]!), 5);
    expect(sizeAt(OUTSIDE)).toBeCloseTo(before.outside, 6);
    fx.dispose();
  });

  it("control: with no factor handed in, every sprite stays (the sprite pass is what applies it)", () => {
    const { fx } = sprites(false);
    expect(fx.live).toBe(3);
    fx.dispose();
  });
});

describe("R-28.14 a telegraph decal follows its attacker", () => {
  /** The snapshot's rows with one wind-up per enemy (row i is attacker i), as the sim publishes them. */
  function frameOf(s: ReturnType<typeof scene>): TelegraphFrame {
    const attacks = new Float32Array(3 * ATTACK_ROW_FLOATS);
    [INNER, MID, OUTSIDE].forEach((x, i) => {
      attacks.set([i, 100, 160, x, 0, 0, 4, CIRCLE], i * ATTACK_ROW_FLOATS);
    });
    return {
      ...s.snap,
      tick: 130,
      alpha: 0,
      telegraphs: new Float32Array(0),
      telegraphCount: 0,
      telegraphKeys: [],
      attackRows: attacks,
      attackKeys: ["tlg_melee_slam", "tlg_melee_slam", "tlg_melee_slam"],
      attackCount: 3,
    };
  }

  /** The drawn width of the decal centred at `x`, or -1 when there is none. */
  function widthAt(d: ReturnType<typeof createTelegraphDecals>, x: number): number {
    const mesh = d.meshes[CIRCLE] as InstancedMesh;
    const m = mesh.instanceMatrix.array as Float32Array;
    for (let i = 0; i < mesh.count; i += 1) {
      if (m[i * 16 + 12] === Math.fround(x))
        return Math.hypot(m[i * 16]!, m[i * 16 + 1]!, m[i * 16 + 2]!);
    }
    return -1;
  }

  it("shrinks with the attacker: nearly nothing for a cleared body, its factor for a partly cleared one, whole outside", () => {
    const s = scene();
    const d = createTelegraphDecals();
    const frame = frameOf(s);
    d.update(frame, 0);
    const before = { inner: widthAt(d, INNER), mid: widthAt(d, MID), outside: widthAt(d, OUTSIDE) };
    for (const w of Object.values(before))
      expect(w, "every wind-up has a decal").toBeGreaterThan(0);
    clearAll(s, 1);
    d.update(frame, 0, s.clear.scaleOf);
    expect(widthAt(d, INNER) / before.inner, "the cleared attacker's decal is gone").toBeLessThan(
      0.01,
    );
    expect(widthAt(d, MID) / before.mid).toBeCloseTo(s.clear.scaleOf(s.handles[1]!), 5);
    expect(widthAt(d, OUTSIDE)).toBeCloseTo(before.outside, 6);
    d.dispose();
  });

  it("control: with no factor handed in, the decal is whole (the decal pass is what applies it)", () => {
    const s = scene();
    const d = createTelegraphDecals();
    const frame = frameOf(s);
    d.update(frame, 0);
    const whole = widthAt(d, INNER);
    clearAll(s, 1);
    d.update(frame, 0, null);
    expect(widthAt(d, INNER)).toBeCloseTo(whole, 6);
    d.dispose();
  });
});
