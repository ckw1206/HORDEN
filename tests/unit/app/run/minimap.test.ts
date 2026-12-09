/**
 * The HUD minimap projector (`R-28.16`, `08` §6.10): camera-up, player-centred face, pins per
 * kind with caps, the boss and portal held on the rim, region walls, publish cadence and no new
 * view while the picture is unchanged.
 */
import { describe, expect, it } from "vitest";
import { createMinimapProjector, regionBounds } from "@/app/run";
import { MESH_KIND, type RenderSnapshot } from "@/core/contracts";
import {
  MINIMAP_ENEMY_PINS_MAX,
  MINIMAP_PUBLISH_S,
  MINIMAP_RANGE_M,
  MINIMAP_RIM_PCT,
  quantizeAngleDeg,
  quantizePct,
  sameMinimap,
} from "@/ui/store";

interface Ent {
  readonly x: number;
  readonly z: number;
  readonly kind: number;
}

function snapshot(
  ents: readonly Ent[],
  over: { px?: number; pz?: number; rotY?: number; portal?: { x: number; z: number } } = {},
): RenderSnapshot {
  const entities = new Float32Array(ents.length * 7);
  const entityHandles = new Float64Array(ents.length);
  ents.forEach((e, i) => {
    entities.set([i, e.x, 0, e.z, 0, e.kind, 0], i * 7);
    entityHandles[i] = i + 1;
  });
  return {
    entities,
    entityHandles,
    player: { x: over.px ?? 0, y: 0, z: over.pz ?? 0, rotY: over.rotY ?? 0 },
    portal: {
      x: over.portal?.x ?? 0,
      y: 0,
      z: over.portal?.z ?? 0,
      chargeTicks: 0,
      chargeTicksMax: 1,
    },
    portalLive: over.portal !== undefined,
  } as unknown as RenderSnapshot;
}

/** Metres that land `pct` percent of the face's radius from the centre. */
const m = (pct: number) => (pct / 50) * MINIMAP_RANGE_M;
const STEP = MINIMAP_PUBLISH_S;

describe("R-28.16 minimap: placement", () => {
  it("R-28.16: is camera-up, ahead of the camera is up, its right is right, whatever the yaw", () => {
    for (const yaw of [0, Math.PI / 2, 2.1]) {
      const fx = Math.sin(yaw);
      const fz = Math.cos(yaw);
      const p = createMinimapProjector();
      // One enemy 20% of the face radius ahead of the camera.
      const ahead = { x: fx * m(20), z: fz * m(20), kind: MESH_KIND.ENEMY_BASIC };
      expect(p.update(snapshot([ahead]), yaw, null, STEP)).toBe(true);
      expect(p.state?.pins).toEqual([{ kind: "enemy", xPct: 50, yPct: 30 }]);
    }
  });

  it("puts the player's facing and world north on the rim from the camera's yaw", () => {
    const p = createMinimapProjector();
    p.update(snapshot([], { rotY: 0 }), 0, null, STEP);
    expect(p.state).toMatchObject({ headingDeg: 0, northDeg: 0 });
    // Facing the way the camera looks always points up, whatever the yaw.
    const q = createMinimapProjector();
    q.update(snapshot([], { rotY: 2.1 }), 2.1, null, STEP);
    expect(q.state?.headingDeg).toBe(0);
    // Facing back toward the camera points down.
    const r = createMinimapProjector();
    r.update(snapshot([], { rotY: Math.PI }), 0, null, STEP);
    expect(r.state?.headingDeg).toBe(180);
    // North turns against the camera: a quarter turn of yaw moves it a quarter of the rim.
    const n = createMinimapProjector();
    n.update(snapshot([]), Math.PI / 2, null, STEP);
    expect([90, 270]).toContain(n.state?.northDeg);
    expect((n.state?.northDeg ?? 0) % 90).toBe(0);
  });

  it("drops enemies past the rim, holds the boss and the portal on it", () => {
    const far = m(80);
    const p = createMinimapProjector();
    p.update(
      snapshot(
        [
          { x: 0, z: far, kind: MESH_KIND.ENEMY_BASIC },
          { x: 0, z: far, kind: MESH_KIND.ENEMY_ELITE },
          { x: 0, z: far, kind: MESH_KIND.BOSS },
        ],
        { portal: { x: 0, z: -far } },
      ),
      0,
      null,
      STEP,
    );
    expect(p.state?.pins).toEqual([
      { kind: "objective", xPct: 50, yPct: quantizePct(50 + MINIMAP_RIM_PCT) },
      { kind: "boss", xPct: 50, yPct: quantizePct(50 - MINIMAP_RIM_PCT) },
    ]);
  });

  it("orders pins enemies, elites, portal, boss so the boss draws on top", () => {
    const p = createMinimapProjector();
    p.update(
      snapshot(
        [
          { x: 0, z: m(10), kind: MESH_KIND.BOSS_FINAL },
          { x: 0, z: m(12), kind: MESH_KIND.ELITE_STORMSHELL },
          { x: 0, z: m(14), kind: MESH_KIND.ENEMY_TANK },
        ],
        { portal: { x: 0, z: m(16) } },
      ),
      0,
      null,
      STEP,
    );
    expect(p.state?.pins.map((pin) => pin.kind)).toEqual(["enemy", "elite", "objective", "boss"]);
  });

  it("R-28.16: keeps the nearest MINIMAP_ENEMY_PINS_MAX enemies and ignores non-enemy rows", () => {
    const ents: Ent[] = [];
    for (let i = 0; i < MINIMAP_ENEMY_PINS_MAX + 10; i += 1) {
      ents.push({ x: 0, z: m(2 + i * 0.8), kind: MESH_KIND.ENEMY_FAST });
    }
    ents.push({ x: 0, z: m(1), kind: 0 });
    const p = createMinimapProjector();
    p.update(snapshot(ents), 0, null, STEP);
    const pins = p.state?.pins ?? [];
    expect(pins).toHaveLength(MINIMAP_ENEMY_PINS_MAX);
    const farthestKept = Math.max(...pins.map((pin) => 50 - pin.yPct));
    expect(farthestKept).toBeLessThanOrEqual(
      quantizePct(2 + (MINIMAP_ENEMY_PINS_MAX - 1) * 0.8) + 2,
    );
  });

  it("draws the current region's walls, and none without a region", () => {
    const key = "region_verdant_deep";
    const b = regionBounds(key);
    expect(b).not.toBeNull();
    expect(regionBounds("region_nowhere")).toBeNull();
    const p = createMinimapProjector();
    const cx = (b!.minX + b!.maxX) / 2;
    const cz = (b!.minZ + b!.maxZ) / 2;
    p.update(snapshot([], { px: cx, pz: cz }), 0, key, STEP);
    const w = p.state?.walls;
    expect(w).toHaveLength(8);
    // Centred in the region: the corners are symmetric about the face centre.
    expect(w![0]! + w![4]!).toBeCloseTo(100, 0);
    expect(w![1]! + w![5]!).toBeCloseTo(100, 0);
    const q = createMinimapProjector();
    q.update(snapshot([]), 0, null, STEP);
    expect(q.state?.walls).toBeNull();
  });
});

describe("R-28.16 minimap: publishing", () => {
  it("R-28.16: publishes at most once per MINIMAP_PUBLISH_S of frame time", () => {
    const p = createMinimapProjector();
    expect(p.update(snapshot([]), 0, null, STEP)).toBe(true);
    const moved = snapshot([{ x: 0, z: m(20), kind: MESH_KIND.ENEMY_BASIC }]);
    expect(p.update(moved, 0, null, STEP / 2)).toBe(false);
    expect(p.state?.pins).toEqual([]);
    expect(p.update(moved, 0, null, STEP / 2)).toBe(true);
    expect(p.state?.pins).toHaveLength(1);
  });

  it("keeps the same view object while the snapped picture is unchanged", () => {
    const p = createMinimapProjector();
    const s = snapshot([{ x: 0, z: m(20), kind: MESH_KIND.ENEMY_BASIC }]);
    p.update(s, 0, "region_verdant_deep", STEP);
    const first = p.state;
    // A move smaller than one snap step changes nothing on the face.
    const nudged = snapshot([{ x: 0.01, z: m(20) + 0.01, kind: MESH_KIND.ENEMY_BASIC }]);
    expect(p.update(nudged, 0.001, "region_verdant_deep", STEP)).toBe(false);
    expect(p.state).toBe(first);
    expect(p.update(snapshot([]), 0, "region_verdant_deep", STEP)).toBe(true);
    expect(p.state).not.toBe(first);
  });

  it("reset forgets the view", () => {
    const p = createMinimapProjector();
    p.update(snapshot([]), 0, null, STEP);
    p.reset();
    expect(p.state).toBeNull();
  });
});

describe("R-28.16 minimap: snapping", () => {
  it("R-28.16: snaps positions to MINIMAP_QUANTUM_PCT and angles to MINIMAP_ANGLE_QUANTUM_DEG, wrapping at 360", () => {
    expect(quantizePct(31)).toBe(32);
    expect(quantizePct(30.9)).toBe(30);
    expect(quantizeAngleDeg(359)).toBe(0);
    expect(quantizeAngleDeg(-90)).toBe(270);
    expect(quantizeAngleDeg(7)).toBe(6);
    expect(quantizeAngleDeg(90.4)).toBe(90);
  });

  it("sameMinimap compares every field", () => {
    const a = { headingDeg: 0, northDeg: 0, walls: [1, 2, 3, 4, 5, 6, 7, 8], pins: [] };
    expect(sameMinimap(a, { ...a, walls: [...a.walls] })).toBe(true);
    expect(sameMinimap(a, { ...a, northDeg: 4 })).toBe(false);
    expect(sameMinimap(a, { ...a, walls: null })).toBe(false);
    expect(sameMinimap(a, { ...a, pins: [{ kind: "enemy", xPct: 50, yPct: 50 }] })).toBe(false);
    expect(sameMinimap(null, a)).toBe(false);
  });
});
