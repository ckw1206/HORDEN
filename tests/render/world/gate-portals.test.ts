// D-713: the Vigil of Solenne gate portals stand on the four lane gates, wider than any boss, in
// three instanced draws of additive shaders with no light; the open lanes burn brighter, the LOW
// tier keeps fewer motes, and the portals hide outside a defense run.
import { describe, expect, it } from "vitest";
import { AdditiveBlending, InstancedMesh, Matrix4, ShaderMaterial, Vector3 } from "three";
import type { DefenseRenderView } from "@/core/contracts";
import { GATE_DX, GATE_DZ, LANE_COUNT } from "@/content/defense";
import { GATE_MOTES, GATE_PORTAL_RADIUS_M, createGatePortals } from "@/render/world/gate-portals";
import { VFX_LOW_PARTICLE_FRAC } from "@/render/effects";

function view(patch: Partial<DefenseRenderView> = {}): DefenseRenderView {
  return {
    x: 3,
    z: -4,
    hpFrac: 1,
    wardFrac: 0,
    phase: 0,
    round: 1,
    boltSeq: 0,
    boltX: 0,
    boltZ: 0,
    pulseSeq: 0,
    starfallSeq: 0,
    hurtSeq: 0,
    domeOn: false,
    tiers: [0, 0, 0, 0],
    sanctuaryR: 6,
    boltRangeM: 11,
    gateR: 56,
    lanesMask: 0b0001,
    marks: new Float32Array(4),
    markCount: 0,
    ...patch,
  };
}

const flat = (): number => 1.5;

function draws(root: { children: readonly unknown[] }): InstancedMesh[] {
  return root.children.filter((c): c is InstancedMesh => c instanceof InstancedMesh);
}

describe("gate portals", () => {
  it("draws all four portals in three additive instanced draws, hidden without a defense view", () => {
    const portals = createGatePortals(false);
    expect(draws(portals.root)).toHaveLength(3);
    for (const mesh of draws(portals.root)) {
      const mat = mesh.material as ShaderMaterial;
      expect(mat.blending).toBe(AdditiveBlending);
      expect(mat.depthWrite).toBe(false);
    }
    portals.update(undefined, 0, flat);
    expect(portals.root.visible).toBe(false);
    portals.update(view(), 0, flat);
    expect(portals.root.visible).toBe(true);
    portals.dispose();
  });

  it("stands a disc wider than the largest boss on each gate, on the ground there", () => {
    const portals = createGatePortals(false);
    portals.update(view(), 0, flat);
    const rings = draws(portals.root)[0]!;
    expect(rings.count).toBe(LANE_COUNT);
    expect(GATE_PORTAL_RADIUS_M).toBeGreaterThan(2 * 2);
    const m = new Matrix4();
    const at = new Vector3();
    for (let g = 0; g < LANE_COUNT; g += 1) {
      rings.getMatrixAt(g, m);
      at.setFromMatrixPosition(m);
      expect(at.x).toBeCloseTo(3 + GATE_DX[g]! * 56);
      expect(at.z).toBeCloseTo(-4 + GATE_DZ[g]! * 56);
      expect(at.y).toBeGreaterThanOrEqual(1.5);
    }
    portals.dispose();
  });

  it("lights the open lanes brighter than the closed ones", () => {
    const portals = createGatePortals(false);
    portals.update(view({ lanesMask: 0b0101 }), 30, flat);
    const lanes = (draws(portals.root)[0]!.material as ShaderMaterial).uniforms["uLane"]!.value as {
      x: number;
      y: number;
      z: number;
      w: number;
    };
    expect(lanes.x).toBeGreaterThan(lanes.y);
    expect(lanes.z).toBeGreaterThan(lanes.w);
    portals.dispose();
  });

  it("keeps the LOW tier's share of the motes at every gate", () => {
    const high = draws(createGatePortals(false).root)[2]!;
    const low = draws(createGatePortals(true).root)[2]!;
    expect(high.count).toBe(GATE_MOTES * LANE_COUNT);
    expect(low.count).toBe(Math.round(GATE_MOTES * VFX_LOW_PARTICLE_FRAC) * LANE_COUNT);
  });
});
