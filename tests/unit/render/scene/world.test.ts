import { describe, expect, it } from "vitest";
import { MeshToonMaterial, type BufferGeometry } from "three";
import { MESH_KIND } from "@/core/contracts";
import { PALETTE_LINEAR, PRES_GRASS_TUFT_MAX, createAnimator } from "@/render/models";
import {
  ANIM_PROFILES,
  ARENA_HALF_EXTENT_M,
  GROUND_CONFIG,
  PROP_CONFIG,
  SKY_CONFIG,
  buildGroundGeometry,
  createGradientMap,
  createOutlineMaterial,
  createProps,
  createSky,
  createSnapshotBridge,
  createToonMaterial,
  groundColorAt,
  patchNoise,
  placeProps,
} from "@/render/scene";
import { makeSnapshot, translationOf } from "./snapshot-fixture";

/** 09 §10.9 (sky, ground, props), 09 §10.10 (animation through the bridge), 16 §12.4 (props). */
const close = (a: readonly number[], b: readonly number[]): void => {
  for (let i = 0; i < 3; i += 1) expect(a[i]).toBeCloseTo(b[i]!, 5);
};

describe("sky dome — 09 §10.9", () => {
  it("runs sky_horizon at the horizon to sky_top overhead, over the upper hemisphere only, with no texture", () => {
    const sky = createSky();
    const position = sky.geometry.getAttribute("position");
    const color = sky.geometry.getAttribute("color");
    let top = -1;
    let horizon = -1;
    for (let i = 0; i < position.count; i += 1) {
      if (top < 0 && position.getY(i) > SKY_CONFIG.radiusM * 0.999) top = i;
      if (horizon < 0 && Math.abs(position.getY(i)) < 1e-3) horizon = i;
      expect(position.getY(i)).toBeGreaterThanOrEqual(-1e-3); // an upper hemisphere
    }
    close([color.getX(top), color.getY(top), color.getZ(top)], PALETTE_LINEAR.sky_top);
    close(
      [color.getX(horizon), color.getY(horizon), color.getZ(horizon)],
      PALETTE_LINEAR.sky_horizon,
    );
    expect(sky.material.map).toBeNull();
    expect(sky.material.depthWrite).toBe(false);
    expect(sky.material.fog).toBe(false);
  });

  it("fits inside the camera's far plane", () => {
    expect(SKY_CONFIG.radiusM).toBeLessThan(400);
  });
});

describe("ground — 09 §10.9", () => {
  it("is a pure function of position: the same point gives the same patch, with no random draw", () => {
    for (const [x, z] of [
      [0, 0],
      [13.7, -42.1],
      [-90, 55],
    ] as const) {
      expect(groundColorAt(x, z)).toEqual(groundColorAt(x, z));
      expect(patchNoise(x, z)).toBe(patchNoise(x, z));
    }
    const g = buildGroundGeometry();
    const h = buildGroundGeometry();
    expect(Array.from(g.getAttribute("color").array)).toEqual(
      Array.from(h.getAttribute("color").array),
    );
  });

  it("uses only the grass tokens inside the arena, all three of them, and sand at the edge band", () => {
    const grass = new Set(
      [PALETTE_LINEAR.grass_light, PALETTE_LINEAR.grass_mid, PALETTE_LINEAR.grass_dark].map((c) =>
        c.join(","),
      ),
    );
    const seen = new Set<string>();
    for (let x = -ARENA_HALF_EXTENT_M; x <= ARENA_HALF_EXTENT_M; x += 3) {
      for (let z = -ARENA_HALF_EXTENT_M; z <= ARENA_HALF_EXTENT_M; z += 3) {
        const key = groundColorAt(x, z).join(",");
        expect(grass.has(key), `${x},${z}`).toBe(true);
        seen.add(key);
      }
    }
    expect(seen.size).toBe(3);
    expect(groundColorAt(ARENA_HALF_EXTENT_M + 1, 0)).toEqual(PALETTE_LINEAR.path_sand);
    expect(groundColorAt(0, -(ARENA_HALF_EXTENT_M + 1))).toEqual(PALETTE_LINEAR.path_sand);
  });

  it("is one plane under the whole arena with an upward normal and a colour per vertex", () => {
    const g: BufferGeometry = buildGroundGeometry();
    const side = GROUND_CONFIG.cells + 1;
    expect(g.getAttribute("position").count).toBe(side * side);
    expect(g.getAttribute("color").count).toBe(side * side);
    g.computeBoundingBox();
    expect(g.boundingBox!.max.x).toBeGreaterThan(ARENA_HALF_EXTENT_M);
    expect(g.boundingBox!.max.y - g.boundingBox!.min.y).toBeCloseTo(0, 6);
    const normal = g.getAttribute("normal");
    expect(normal.getY(0)).toBeCloseTo(1, 6);
  });
});

describe("props — 09 §10.9, 16 §12.4", () => {
  const place = (kind: number): Float32Array => {
    const out = new Float32Array(16 * 20);
    placeProps(out, kind, 20, 1, 2, PROP_CONFIG.spreadM, PROP_CONFIG.clearRadiusM);
    return out;
  };

  it("places the same instances every time and different kinds differently (a hash, not a draw)", () => {
    expect(Array.from(place(2))).toEqual(Array.from(place(2)));
    expect(Array.from(place(2))).not.toEqual(Array.from(place(3)));
  });

  it("keeps the origin clear, stays inside the spread and scales within the range", () => {
    const m = place(1);
    for (let i = 0; i < 20; i += 1) {
      const x = m[i * 16 + 12]!;
      const z = m[i * 16 + 14]!;
      expect(Math.hypot(x, z)).toBeGreaterThanOrEqual(PROP_CONFIG.clearRadiusM);
      expect(Math.abs(x)).toBeLessThanOrEqual(PROP_CONFIG.spreadM);
      expect(Math.abs(z)).toBeLessThanOrEqual(PROP_CONFIG.spreadM);
      const scaleY = m[i * 16 + 5]!;
      expect(scaleY).toBeGreaterThanOrEqual(1);
      expect(scaleY).toBeLessThanOrEqual(2);
    }
  });

  it("instances each configured kind once, outlining only what the recipe outlines, and caps the tufts", () => {
    const body = createToonMaterial(createGradientMap());
    const field = createProps(body, createOutlineMaterial());
    expect(field.meshes.length).toBeGreaterThan(0);
    for (const mesh of field.meshes) expect(mesh.count).toBeGreaterThan(0);
    // trees, rocks and bushes are outlined (2 meshes each), the flowers and tuft are not (1 each).
    expect(field.meshes).toHaveLength(3 * 2 + 4);
    const bodies = field.meshes.filter((m) => m.material instanceof MeshToonMaterial);
    const tufts = field.meshes.filter(
      (m) => m.count === Math.min(PROP_CONFIG.kinds.grass_tuft.count, PRES_GRASS_TUFT_MAX),
    );
    expect(tufts.length).toBeGreaterThan(0);
    expect(PROP_CONFIG.kinds.grass_tuft.count).toBeLessThanOrEqual(PRES_GRASS_TUFT_MAX);
    expect(bodies.length).toBe(7);
  });
});

describe("snapshot bridge with the animator — 09 §10.10", () => {
  it("draws the player row in the lane of its creature, and an enemy row in an enemy lane", () => {
    const bridge = createSnapshotBridge(undefined, createAnimator(ANIM_PROFILES));
    bridge.update(
      makeSnapshot(
        [
          { index: 1, x: 0, z: 0, meshKind: MESH_KIND.ENEMY_TANK },
          { index: 7, x: 2, z: 0, meshKind: MESH_KIND.PLAYER_AQUAFIN },
        ],
        { tick: 1, alpha: 0, player: { index: 7 } },
      ),
    );
    expect(bridge.pools[MESH_KIND.PLAYER_AQUAFIN]!.live).toBe(1);
    expect(bridge.pools[MESH_KIND.PLAYER]!.live).toBe(0);
    expect(bridge.pools[MESH_KIND.ENEMY_TANK]!.live).toBe(1);
    expect(translationOf(bridge.pools[MESH_KIND.PLAYER_AQUAFIN]!, 0)[0]).toBeCloseTo(2, 5);
  });

  it("writes an animated matrix: a new row pops in, then bobs about its ground position", () => {
    const animator = createAnimator(ANIM_PROFILES);
    const bridge = createSnapshotBridge(undefined, animator);
    const snapshot = makeSnapshot([{ index: 1, x: 3, z: 4, meshKind: MESH_KIND.ENEMY_BASIC }], {
      tick: 1,
      alpha: 0,
    });
    animator.begin(1 / 60);
    bridge.update(snapshot);
    const m = bridge.pools[MESH_KIND.ENEMY_BASIC]!.matrices;
    expect(m[0]).toBeLessThan(0.5); // popping in
    for (let i = 0; i < 40; i += 1) {
      animator.begin(1 / 60);
      bridge.update(snapshot);
    }
    expect(m[0]).toBeCloseTo(1, 6);
    expect(m[12]).toBe(3);
    expect(m[14]).toBe(4);
    expect(Math.abs(m[13]!)).toBeLessThan(0.1);
  });

  it("flashes a row's instance colour through the animator and clears it after", () => {
    const animator = createAnimator(ANIM_PROFILES);
    const bridge = createSnapshotBridge(undefined, animator);
    const snapshot = makeSnapshot([{ index: 1, x: 3, z: 4, meshKind: MESH_KIND.ENEMY_BASIC }], {
      tick: 1,
      alpha: 0,
    });
    animator.begin(1 / 60);
    bridge.update(snapshot);
    animator.flash(snapshot.entityHandles[0]!);
    bridge.update(snapshot);
    const colors = bridge.pools[MESH_KIND.ENEMY_BASIC]!.colors;
    expect(colors[0]).toBeGreaterThan(1);
    for (let i = 0; i < 30; i += 1) {
      animator.begin(1 / 60);
      bridge.update(snapshot);
    }
    expect(colors[0]).toBe(1);
  });
});
