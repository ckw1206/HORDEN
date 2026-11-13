/**
 * Telegraph circles read their progress from ticks (09 §8.1, R-12.6), hazard and telegraph
 * decals use the reserved `warning` token and nothing else does (09 §10.3), and the portal
 * and its charge ring follow the snapshot (R-1.9, R-13.4).
 */
import { describe, expect, it } from "vitest";
import { Color, MeshBasicMaterial, type Mesh } from "three";
import { PALETTE_LINEAR } from "@/render/models";
import { PORTAL_RING_RADIUS_M, TELEGRAPH_CAPACITY, TELEGRAPH_ROW_FLOATS } from "@/render/world";
import { makeFrame, makeWorld } from "./world-fixture";

const WARNING = PALETTE_LINEAR.warning;

/** The fill's X scale and translation of instance `i`. */
function fillInstance(world: ReturnType<typeof makeWorld>["world"], i: number) {
  const fill = world.root.children.flatMap((c) => c.children).find((c) => "isInstancedMesh" in c);
  const m = (fill as unknown as { instanceMatrix: { array: Float32Array } }).instanceMatrix.array;
  return { scale: m[i * 16]!, x: m[i * 16 + 12]!, y: m[i * 16 + 13]!, z: m[i * 16 + 14]! };
}

function rows(...r: number[][]): Float32Array {
  const out = new Float32Array(r.length * TELEGRAPH_ROW_FLOATS);
  r.forEach((row, i) => out.set(row, i * TELEGRAPH_ROW_FLOATS));
  return out;
}

describe("render/world telegraphs — 09 §8.1, §8.2, R-12.6, R-12.8", () => {
  it("fills by (tick + alpha - start) / (end - start), from ticks only", () => {
    const { world } = makeWorld();
    const r = rows([4, -6, 5, 100, 160]);
    world.update(makeFrame({ telegraphs: r, telegraphCount: 1 }, 100, 0));
    expect(fillInstance(world, 0).scale).toBeCloseTo(0, 6);
    world.update(makeFrame({ telegraphs: r, telegraphCount: 1 }, 130, 0));
    expect(fillInstance(world, 0).scale).toBeCloseTo(5 * 0.5, 5);
    // alpha interpolates inside a tick step: tick 129 + 0.5 is 29.5 of 60 ticks in.
    world.update(makeFrame({ telegraphs: r, telegraphCount: 1 }, 129, 0.5));
    expect(fillInstance(world, 0).scale).toBeCloseTo(5 * (29.5 / 60), 5);
    world.update(makeFrame({ telegraphs: r, telegraphCount: 1 }, 160, 0));
    expect(fillInstance(world, 0).scale).toBeCloseTo(5, 5);
    // Past the end it stays full; the circle sits at its row's position.
    world.update(makeFrame({ telegraphs: r, telegraphCount: 1 }, 999, 0));
    const done = fillInstance(world, 0);
    expect(done.scale).toBeCloseTo(5, 5);
    expect([done.x, done.z]).toEqual([4, -6]);
    world.dispose();
  });

  it("draws one circle per row, hides them with none, and drops rows past the pool", () => {
    const { world } = makeWorld();
    const many = new Float32Array((TELEGRAPH_CAPACITY + 8) * TELEGRAPH_ROW_FLOATS);
    for (let i = 0; i < TELEGRAPH_CAPACITY + 8; i += 1) many.set([i, i, 1, 0, 10], i * 5);
    const meshes = world.root.children
      .flatMap((c) => c.children)
      .filter((c) => "isInstancedMesh" in c) as unknown as { count: number; visible: boolean }[];
    world.update(makeFrame({ telegraphs: many, telegraphCount: TELEGRAPH_CAPACITY + 8 }, 5));
    expect(meshes.map((m) => m.count)).toEqual([TELEGRAPH_CAPACITY, TELEGRAPH_CAPACITY]);
    world.update(makeFrame({ telegraphs: many, telegraphCount: 3 }, 5));
    expect(meshes.map((m) => m.count)).toEqual([3, 3]);
    world.update(makeFrame({}, 5));
    expect(meshes.map((m) => m.count)).toEqual([0, 0]);
    expect(meshes.every((m) => !m.visible)).toBe(true);
    world.dispose();
  });

  it("colours telegraphs and hazards with the warning token, and the portal ring with no warning", () => {
    const { world, body, outline } = makeWorld();
    world.update(
      makeFrame({
        regionIndex: 2,
        portal: { x: 1, y: 0, z: 2, chargeTicks: 0, chargeTicksMax: 90 },
        portalLive: true,
      }),
    );
    const decal: MeshBasicMaterial[] = [];
    world.root.traverse((o) => {
      const mat = (o as Mesh).material;
      if (mat instanceof MeshBasicMaterial && mat !== outline && mat.transparent) decal.push(mat);
    });
    expect(decal.length).toBeGreaterThanOrEqual(world.hazards.meshes.length + 2);
    const isWarning = (c: Color): boolean =>
      Math.abs(c.r - WARNING[0]) < 1e-6 &&
      Math.abs(c.g - WARNING[1]) < 1e-6 &&
      Math.abs(c.b - WARNING[2]) < 1e-6;
    const warning = decal.filter((m) => isWarning(m.color));
    // Two telegraph materials plus one per hazard; the two portal materials are not warning.
    expect(warning).toHaveLength(2 + world.hazards.meshes.length);
    expect(decal.length - warning.length).toBe(2);
    expect(isWarning(body.color)).toBe(false);
    world.dispose();
  });

  it("pulses a hazard decal's opacity from the tick: periodic and bounded", () => {
    const { world } = makeWorld();
    world.update(makeFrame({ regionIndex: 2 }, 0));
    const mat = world.hazards.meshes[0]!.material as MeshBasicMaterial;
    const seen = new Set<number>();
    for (let t = 0; t < 240; t += 1) {
      world.update(makeFrame({ regionIndex: 2 }, t));
      seen.add(mat.opacity);
      expect(mat.opacity).toBeGreaterThanOrEqual(0.35 - 1e-9);
      expect(mat.opacity).toBeLessThanOrEqual(0.6 + 1e-9);
    }
    expect(seen.size).toBeGreaterThan(10);
    world.update(makeFrame({ regionIndex: 2 }, 0));
    const at0 = mat.opacity;
    world.update(makeFrame({ regionIndex: 2 }, 120)); // 2.0 s: the lava period
    expect(mat.opacity).toBeCloseTo(at0, 6);
    world.dispose();
  });
});

describe("render/world portal — R-1.9, R-13.4", () => {
  it("shows the portal, its activation ring and the charge fill only while the frame flags it live", () => {
    const { world } = makeWorld();
    const groups = world.root.children;
    const portalGroup = groups[groups.length - 1]!;
    const ringRoot = groups[groups.length - 2]!;
    const [ring, fill] = ringRoot.children as Mesh[];
    expect(portalGroup.visible).toBe(false);
    expect(ring!.visible).toBe(false);

    world.update(
      makeFrame(
        {
          portal: { x: 25, y: 0, z: -25, chargeTicks: 45, chargeTicksMax: 90 },
          portalLive: true,
        },
        10,
      ),
    );
    expect(portalGroup.visible).toBe(true);
    expect([portalGroup.position.x, portalGroup.position.z]).toEqual([25, -25]);
    expect(ring!.visible).toBe(true);
    expect(ring!.scale.x).toBeCloseTo(PORTAL_RING_RADIUS_M, 6);
    expect(fill!.visible).toBe(true);
    expect(fill!.scale.x).toBeCloseTo(PORTAL_RING_RADIUS_M * 0.5, 6);

    world.update(
      makeFrame(
        {
          portal: { x: 25, y: 0, z: -25, chargeTicks: 0, chargeTicksMax: 90 },
          portalLive: true,
        },
        11,
      ),
    );
    expect(fill!.visible).toBe(false);
    expect(ring!.visible).toBe(true);

    // The publisher keeps carrying the block after the portal is gone; only the flag hides it.
    world.update(
      makeFrame(
        {
          portal: { x: 25, y: 0, z: -25, chargeTicks: 0, chargeTicksMax: 90 },
          portalLive: false,
        },
        12,
      ),
    );
    expect(portalGroup.visible).toBe(false);
    expect(ring!.visible).toBe(false);
    world.dispose();
  });
});
