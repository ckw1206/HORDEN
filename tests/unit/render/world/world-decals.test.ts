/**
 * Hazard decals use the reserved `warning` token and nothing else does (09 §10.3), and the portal
 * and its charge ring follow the snapshot (R-1.9, R-13.4). The telegraphs are tested in
 * `telegraph-decals.test.ts` (R-30).
 */
import { describe, expect, it } from "vitest";
import { Color, MeshBasicMaterial, type Mesh } from "three";
import { PALETTE_LINEAR } from "@/render/models";
import { PORTAL_RING_RADIUS_M } from "@/render/world";
import { makeFrame, makeWorld } from "./world-fixture";

const WARNING = PALETTE_LINEAR.warning;

describe("render/world hazard and portal decals — 09 §8.2, R-12.8", () => {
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
    // One per hazard (the telegraphs are shaded by severity, R-30.4); the two portal materials are not warning.
    expect(warning).toHaveLength(world.hazards.meshes.length);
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
