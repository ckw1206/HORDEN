/**
 * Projectile-attached bodies (`R-32.2`): a projectile skill's travel layers are drawn at the
 * projectile's own position each frame, the generic bolt is hidden for it, and only instant and
 * melee skills keep the flight from the cast origin.
 */
import { describe, expect, it } from "vitest";
import { abilityRowOf } from "@/content/abilities";
import {
  PHASE_TRAVEL,
  SET_ATTACHED,
  VFX_PRIMS,
  VFX_SETS,
  createAttachedBodies,
  createEffectPool,
  layoutAttached,
  layoutEffects,
  playCast,
  vfxSetIndex,
} from "@/render/effects";
import { MATRIX_FLOATS, MESH_KIND, createSnapshotBridge } from "@/render/scene";
import { makeSnapshot } from "./snapshot-fixture";

const LANE = MESH_KIND.UNSPECIFIED_OR_PROJECTILE;

function buffers(): {
  mats: Float32Array[];
  cols: Float32Array[];
  fxs: Float32Array[];
  counts: Int32Array;
} {
  return {
    mats: VFX_PRIMS.map(() => new Float32Array(64 * MATRIX_FLOATS)),
    cols: VFX_PRIMS.map(() => new Float32Array(64 * 3)),
    fxs: VFX_PRIMS.map(() => new Float32Array(64 * 4)),
    counts: new Int32Array(VFX_PRIMS.length),
  };
}

describe("which skills attach a body — R-32.2", () => {
  it("R-32.2: a projectile skill with a travel phase attaches; melee, zone and chain skills do not", () => {
    expect(SET_ATTACHED[vfxSetIndex("cinder_bolt")]).toBe(1);
    expect(SET_ATTACHED[vfxSetIndex("tide_lance")]).toBe(1);
    expect(SET_ATTACHED[vfxSetIndex("cleave")]).toBe(0);
    expect(SET_ATTACHED[vfxSetIndex("flame_nova")]).toBe(0);
    expect(SET_ATTACHED[vfxSetIndex("voltaic_arc")]).toBe(0);
  });

  it("R-32.2: casting an attached skill plays no flight, and a melee skill still does", () => {
    const pool = createEffectPool();
    playCast(pool, "cinder_bolt", 0, 0, 0, 5, 0, 0);
    const travelOf = (): number =>
      Array.from(pool.phase.slice(0, pool.live)).filter((p) => p === PHASE_TRAVEL).length;
    expect(travelOf()).toBe(0);
    playCast(pool, "cleave", 0, 0, 0, 5, 0, 0);
    expect(travelOf()).toBe(1);
    // The gallery asks for the flight to show every phase.
    playCast(pool, "cinder_bolt", 0, 0, 0, 5, 0, 0, true);
    expect(travelOf()).toBe(2);
  });
});

describe("the body rides the projectile — R-32.2", () => {
  it("R-32.2: layoutAttached draws the skill's layers around the projectile, not at the origin", () => {
    const b = buffers();
    const bodies = createAttachedBodies(8);
    bodies.add(vfxSetIndex("cinder_bolt"), 12, 1, -7, 0);
    layoutEffects(createEffectPool(), b.mats, b.cols, b.fxs, b.counts, false);
    expect(b.counts.reduce((a, c) => a + c, 0)).toBe(0);
    layoutAttached(bodies, b.mats, b.cols, b.fxs, b.counts, false, 1.5);
    expect(b.counts.reduce((a, c) => a + c, 0)).toBeGreaterThan(2);
    for (let p = 0; p < VFX_PRIMS.length; p += 1) {
      for (let i = 0; i < b.counts[p]!; i += 1) {
        const o = i * MATRIX_FLOATS;
        expect(Math.abs(b.mats[p]![o + 12]! - 12)).toBeLessThan(3);
        expect(Math.abs(b.mats[p]![o + 14]! + 7)).toBeLessThan(3);
      }
    }
  });

  it("R-32.2: follows the row every frame, and a second projectile gets a second body", () => {
    const at = (x: number): Float32Array => {
      const b = buffers();
      const bodies = createAttachedBodies(8);
      bodies.add(vfxSetIndex("cinder_bolt"), x, 1, 0, 0);
      layoutAttached(bodies, b.mats, b.cols, b.fxs, b.counts, false, 0);
      const p = b.counts.findIndex((c) => c > 0);
      return b.mats[p]!.slice(0, MATRIX_FLOATS);
    };
    expect(at(20)[12]! - at(5)[12]!).toBeCloseTo(15, 3);
    const b = buffers();
    const two = createAttachedBodies(8);
    two.add(vfxSetIndex("cinder_bolt"), 1, 1, 0, 0);
    two.add(vfxSetIndex("cinder_bolt"), 9, 1, 0, 0);
    layoutAttached(two, b.mats, b.cols, b.fxs, b.counts, false, 0);
    const one = buffers();
    const single = createAttachedBodies(8);
    single.add(vfxSetIndex("cinder_bolt"), 1, 1, 0, 0);
    layoutAttached(single, one.mats, one.cols, one.fxs, one.counts, false, 0);
    expect(b.counts.reduce((a, c) => a + c, 0)).toBe(2 * one.counts.reduce((a, c) => a + c, 0));
  });
});

describe("the bridge hides the generic bolt — R-32.2", () => {
  it("R-32.2: a projectile of a skill with a body leaves a body and a collapsed bolt row", () => {
    const bridge = createSnapshotBridge();
    const tint = abilityRowOf("cinder_bolt") + 1;
    bridge.update(
      makeSnapshot([{ index: 5, x: 3, y: 1, z: 4, rotY: 0.5, meshKind: LANE, tint }], {
        tick: 1,
        alpha: 0,
      }),
    );
    expect(bridge.attached.count).toBe(1);
    expect(bridge.attached.setIdx[0]).toBe(vfxSetIndex("cinder_bolt"));
    expect(bridge.attached.x[0]).toBeCloseTo(3, 4);
    expect(bridge.attached.z[0]).toBeCloseTo(4, 4);
    const m = bridge.pools[LANE]!.matrices;
    expect(Array.from(m.slice(0, 12)).every((v) => v === 0)).toBe(true);
    // Its translation stays, so the row still uploads its position.
    expect(m[12]).toBeCloseTo(3, 4);
  });

  it("R-32.2: a projectile with no skill (tint 0) or a melee skill's keeps the bolt and attaches nothing", () => {
    for (const tint of [0, abilityRowOf("cleave") + 1]) {
      const bridge = createSnapshotBridge();
      bridge.update(
        makeSnapshot([{ index: 5, x: 3, z: 4, meshKind: LANE, tint }], { tick: 1, alpha: 0 }),
      );
      expect(bridge.attached.count).toBe(0);
      expect(Array.from(bridge.pools[LANE]!.matrices.slice(0, 12)).some((v) => v !== 0)).toBe(true);
    }
  });
});

describe("a projectile body faces its travel direction — R-32.2", () => {
  const forward = (yaw: number): [number, number] => [Math.sin(yaw), Math.cos(yaw)];

  it("R-32.2: for every attached skill the body's yaw matches the row's movement between ticks", () => {
    const skills = VFX_SETS.map((d) => d.skillId).filter((id) => {
      const set = vfxSetIndex(id);
      return SET_ATTACHED[set] === 1 && abilityRowOf(id) >= 0;
    });
    expect(skills.length).toBeGreaterThan(8);
    for (const skill of skills) {
      for (const deg of [0, 45, 90, 135, 180, 225, 270, 315]) {
        const a = (deg * Math.PI) / 180;
        const dx = Math.sin(a);
        const dz = Math.cos(a);
        const bridge = createSnapshotBridge();
        const tint = abilityRowOf(skill) + 1;
        const row = (x: number, z: number) => ({
          index: 7,
          x,
          y: 1,
          z,
          rotY: 0,
          meshKind: LANE,
          tint,
        });
        bridge.update(makeSnapshot([row(5 * dx, 5 * dz)], { tick: 1, alpha: 0 }));
        bridge.update(
          makeSnapshot([row(5 * dx + 0.4 * dx, 5 * dz + 0.4 * dz)], { tick: 2, alpha: 0 }),
        );
        expect(bridge.attached.count, skill).toBe(1);
        const [fx, fz] = forward(bridge.attached.yaw[0]!);
        expect(fx, `${skill} ${deg}°`).toBeCloseTo(dx, 4);
        expect(fz, `${skill} ${deg}°`).toBeCloseTo(dz, 4);
      }
    }
  });

  it("R-32.2: a row seen for the first time faces away from the player; a standing row keeps its heading", () => {
    const bridge = createSnapshotBridge();
    const tint = abilityRowOf("cinder_bolt") + 1;
    const at = (x: number, z: number) => ({ index: 3, x, y: 1, z, rotY: 0, meshKind: LANE, tint });
    bridge.update(makeSnapshot([at(-6, 0)], { tick: 1, alpha: 0 }));
    expect(forward(bridge.attached.yaw[0]!)[0]).toBeCloseTo(-1, 4);
    bridge.update(makeSnapshot([at(-6, 0)], { tick: 2, alpha: 0 }));
    expect(forward(bridge.attached.yaw[0]!)[0]).toBeCloseTo(-1, 4);
  });
});
