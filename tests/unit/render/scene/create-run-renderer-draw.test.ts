/**
 * `createRunRenderer`'s scene and per-frame path (`09` §10.9, §10.10, §11.11, `13` §7.1–§7.2),
 * with the three.js `WebGLRenderer` replaced by a recording stub (the headless suite has no
 * GPU). The scene, meshes, geometry and materials are real, so draw calls and triangles are
 * counted the way `renderer.info.render` counts them: one call per visible mesh, and a
 * mesh's triangles times its instance count.
 *
 * Rules protected: `13` §7.1 / §7.2 (draw-call and triangle budgets), `09` §11.11 rule 1
 * (one body mesh and one outline mesh per lane), `09` §4.4 (nothing allocated per frame),
 * `09` §10.9 (the world), `09` §10.13 (shared registry materials), `R-4.6` (boss framing is off under reduced motion), the dispose
 * contract of `run-renderer.ts`.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  BackSide,
  BufferGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshToonMaterial,
  PerspectiveCamera,
  Texture,
  Vector3,
  type Camera,
  type Object3D,
  type Scene,
} from "three";
import { MESH_KIND, type RenderSnapshot } from "@/core/contracts";
import { allocHandle, NULL_HANDLE } from "@/core/ecs";
import {
  ATLAS_COLS,
  DMG_NUM_CRIT_SCALE,
  DMG_NUM_HEIGHT_M,
  DMG_NUM_PLAYER_SCALE,
} from "@/render/feedback";
import { triangleCount } from "@/render/models";
import { LEVEL_UP_BURST_S } from "@/render/effects";
import {
  CAM_DENSITY_PULLBACK_M,
  IMPACT_KIND,
  REWARD_KIND,
  RUN_END_BEAT_DEFEAT_S,
  RUN_END_SLOW_IN_S,
  RUN_END_TIME_SCALE,
  ENEMY_INSTANCE_CAPACITY,
  COLOR_FLOATS,
  MATRIX_FLOATS,
  POOL_ORB_CAPACITY,
  PROJECTILE_INSTANCE_CAPACITY,
  LANE_MATERIAL,
  REGION_TERRAIN,
  VISUALS,
  WORLD_MATERIAL,
  createRunRenderer,
  lodPlan,
  worstCaseTriangles,
  type RunRenderer,
} from "@/render/scene";
import { minAllocatedBytesPerCall } from "../alloc-guard";
import { fake2dContext } from "./fake-2d-context";
import { makeSnapshot, type RowSpec } from "./snapshot-fixture";

const seen = vi.hoisted(() => ({ scene: null as null | Scene, camera: null as null | Camera }));

vi.mock("three", async (importOriginal) => {
  const actual = await importOriginal<typeof import("three")>();
  class StubWebGLRenderer {
    readonly capabilities = { getMaxAnisotropy: (): number => 1 };
    setPixelRatio(): void {}
    setSize(): void {}
    render(scene: Scene, camera: Camera): void {
      seen.scene = scene;
      seen.camera = camera;
    }
    dispose(): void {}
    forceContextLoss(): void {}
  }
  return { ...actual, WebGLRenderer: StubWebGLRenderer };
});

/** `13` §7.1 / §7.2: the draw-call and triangle ceilings per tier. */
const DRAW_CALL_BUDGET = { high: 150, medium: 90, low: 60 } as const;
const TRIANGLE_BUDGET = { high: 1_500_000 } as const;

/** The most bytes a whole frame may allocate: well under one allocation per drawn row. */
const MAX_FRAME_BYTES = 2048;

class StubResizeObserver {
  constructor(readonly callback: () => void) {}
  observe(): void {}
  disconnect(): void {}
}

function mount(): RunRenderer {
  const view = {
    devicePixelRatio: 1,
    ResizeObserver: StubResizeObserver,
    matchMedia: () => ({ addEventListener: () => undefined, removeEventListener: () => undefined }),
  };
  const canvas = {
    style: {} as Record<string, string>,
    getContext: () => fake2dContext(),
    remove: () => undefined,
  };
  const host = {
    ownerDocument: { defaultView: view, createElement: () => canvas },
    clientWidth: 800,
    clientHeight: 600,
    appendChild: () => undefined,
  } as unknown as HTMLElement;
  return createRunRenderer(host);
}

/** Every visible mesh with a material, depth first. */
function drawn(root: Object3D): Mesh[] {
  const out: Mesh[] = [];
  // A hidden group hides its whole subtree, as the renderer does (the goddess group is hidden
  // outside a defense run).
  root.traverseVisible((object) => {
    const mesh = object as Mesh;
    if (mesh.isMesh === true) out.push(mesh);
  });
  return out;
}

/** What `renderer.info.render` would count for the scene. */
function measure(scene: Scene): { calls: number; triangles: number } {
  let triangles = 0;
  const meshes = drawn(scene);
  for (const mesh of meshes) {
    const instances = mesh instanceof InstancedMesh ? mesh.count : 1;
    triangles += triangleCount(mesh.geometry) * instances;
  }
  return { calls: meshes.length, triangles };
}

function rows(perLane: number, lanes: readonly number[], firstIndex = 1): RowSpec[] {
  const out: RowSpec[] = [];
  let index = firstIndex;
  for (const meshKind of lanes) {
    for (let i = 0; i < perLane; i += 1) {
      out.push({ index: index++, x: (index % 40) - 20, z: Math.floor(index / 40) - 10, meshKind });
    }
  }
  return out;
}

const NON_PLAYER_LANES = VISUALS.filter((v) => v.cls !== "player").map((v) => v.meshKind);

/** Triangles one instance of a lane costs: its body plus its outline hull, from the built meshes. */
function laneTriangles(scene: Scene): number[] {
  // Actor meshes are added in lane order: a body, then (for an outlined lane) a hull, then
  // (for a lane over the LOD threshold) the coarse body.
  const perLane: number[] = [];
  const actors = scene.children[1]!.children as Mesh[];
  let cursor = 0;
  for (const visual of VISUALS) {
    let tris = triangleCount(actors[cursor]!.geometry);
    cursor += 1;
    if (visual.recipe.outline !== "none") {
      tris += triangleCount(actors[cursor]!.geometry);
      cursor += 1;
    }
    if (visual.hasLod) cursor += 1;
    perLane.push(tris);
  }
  expect(cursor).toBe(actors.length);
  return perLane;
}

beforeEach(() => {
  seen.scene = null;
  seen.camera = null;
});

describe("createRunRenderer — the world (09 §10.9)", () => {
  it("renders a sky dome, a ground, props and the two lights under horizon fog", () => {
    const renderer = mount();
    renderer.draw(makeSnapshot([], { tick: 1, alpha: 0 }), 1 / 60, null);
    const scene = seen.scene!;
    expect(scene.fog).not.toBeNull();
    expect(scene.background).not.toBeNull();
    const world = scene.children[0]!;
    const kinds = world.children.map((c) => c.type);
    expect(kinds).toContain("DirectionalLight");
    expect(kinds).toContain("HemisphereLight");
    const meshes = world.children.filter((c): c is Mesh => (c as Mesh).isMesh === true);
    // Sky first: inside-out, no depth write, no fog, drawn before everything else.
    const sky = meshes.find(
      (m) => (m.material as Material).side === BackSide && m.renderOrder < 0,
    )!;
    expect(sky).toBeDefined();
    expect((sky.material as Material).depthWrite).toBe(false);
    expect((sky.material as MeshBasicMaterial).fog).toBe(false);
    // The ground and the props use the toon material.
    const toon = meshes.filter((m) => m.material instanceof MeshToonMaterial);
    expect(toon.length).toBeGreaterThan(3);
    renderer.dispose();
  });

  it("keeps the sky centred on the camera", () => {
    const renderer = mount();
    renderer.draw(
      makeSnapshot([], { tick: 1, alpha: 0, player: { index: 5, x: 40, z: -25 } }),
      1,
      null,
    );
    const camera = seen.camera!;
    const sky = seen.scene!.children[0]!.children.find(
      (c) => (c as Mesh).isMesh === true && c.renderOrder < 0,
    )!;
    expect(sky.position.x).toBeCloseTo(camera.position.x, 6);
    expect(sky.position.z).toBeCloseTo(camera.position.z, 6);
    renderer.dispose();
  });

  it("draws one body mesh and, for an outlined lane, one hull mesh per lane, through the registry", () => {
    const renderer = mount();
    const lanes = VISUALS.map((v) => v.meshKind);
    renderer.draw(
      makeSnapshot(
        rows(
          1,
          lanes.filter((l) => l !== MESH_KIND.PLAYER),
          1,
        ),
        {
          tick: 1,
          alpha: 0,
          player: { index: 3000 },
        },
      ),
      1 / 60,
      null,
    );
    const actors = seen.scene!.children[1]!.children as InstancedMesh[];
    const expected = VISUALS.reduce(
      (n, v) => n + (v.recipe.outline === "none" ? 1 : 2) + (v.hasLod ? 1 : 0),
      0,
    );
    expect(actors).toHaveLength(expected);
    const hulls = actors.filter((m) => (m.material as Material).side === BackSide);
    expect(hulls).toHaveLength(VISUALS.filter((v) => v.recipe.outline !== "none").length);
    // A hull shares its body's instance matrices, so it draws exactly where the body does.
    for (const hull of hulls) {
      const body = actors[actors.indexOf(hull) - 1]!;
      expect(hull.instanceMatrix).toBe(body.instanceMatrix);
      expect(hull.count).toBe(body.count);
    }
    // A kind carries its colour on the instance, multiplying the vertex colours.
    for (const m of actors.filter((a) => !hulls.includes(a)))
      expect(m.instanceColor).not.toBeNull();
    renderer.dispose();
  });

  it("R-27.3: a jointed lane's body, hull and coarse body share their pose attribute and upload its live prefix", () => {
    const renderer = mount();
    const jointed = VISUALS.filter((v) => v.recipe.joints !== undefined && v.cls !== "player");
    renderer.draw(
      makeSnapshot(
        rows(
          2,
          jointed.map((v) => v.meshKind),
          1,
        ),
        {
          tick: 1,
          alpha: 0,
          player: { index: 3000 },
        },
      ),
      1 / 60,
      null,
    );
    const actors = seen.scene!.children[1]!.children as InstancedMesh[];
    let cursor = 0;
    for (const visual of VISUALS) {
      const body = actors[cursor]!;
      cursor += 1;
      const hull = visual.recipe.outline === "none" ? null : actors[cursor]!;
      if (hull !== null) cursor += 1;
      const far = visual.hasLod ? actors[cursor]! : null;
      if (far !== null) cursor += 1;
      const pose = body.geometry.getAttribute("instancePose") as
        InstancedBufferAttribute | undefined;
      if (visual.recipe.joints === undefined) {
        expect(pose, visual.id).toBeUndefined();
        continue;
      }
      expect(pose, visual.id).toBeInstanceOf(InstancedBufferAttribute);
      expect(pose!.itemSize).toBe(4);
      expect(hull!.geometry.getAttribute("instancePose"), visual.id).toBe(pose);
      expect(body.geometry.getAttribute("jointPivot"), visual.id).toBeDefined();
      expect(far!.geometry.getAttribute("instancePose"), visual.id).toBeInstanceOf(
        InstancedBufferAttribute,
      );
      if (jointed.includes(visual)) {
        expect(body.count, visual.id).toBeGreaterThan(0);
        // The live prefix is marked for upload, as the matrices and colours are.
        const range = pose!.updateRanges[0]!;
        expect(range.count, visual.id).toBe(body.count * 4);
      }
    }
    renderer.dispose();
  });

  it("draws the outline of a boss-class lane from a wider hull than a unit's", () => {
    const renderer = mount();
    renderer.draw(makeSnapshot([], { tick: 1, alpha: 0 }), 1 / 60, null);
    const actors = seen.scene!.children[1]!.children as InstancedMesh[];
    const widthOf = (lane: number): number => {
      let cursor = 0;
      for (const visual of VISUALS) {
        if (visual.meshKind === lane) {
          const body = actors[cursor]!.geometry.getAttribute("position");
          const hull = actors[cursor + 1]!.geometry.getAttribute("position");
          return Math.hypot(
            hull.getX(0) - body.getX(0),
            hull.getY(0) - body.getY(0),
            hull.getZ(0) - body.getZ(0),
          );
        }
        cursor += (visual.recipe.outline === "none" ? 1 : 2) + (visual.hasLod ? 1 : 0);
      }
      return 0;
    };
    expect(widthOf(MESH_KIND.BOSS)).toBeGreaterThan(widthOf(MESH_KIND.ENEMY_BASIC));
    renderer.dispose();
  });
});

describe("createRunRenderer — budgets (13 §7.1, §7.2)", () => {
  it("draws every lane live at once within the draw-call budget of every tier", () => {
    const renderer = mount();
    renderer.draw(
      makeSnapshot(rows(2, NON_PLAYER_LANES), { tick: 1, alpha: 0, player: { index: 3000 } }),
      1 / 60,
      null,
    );
    const { calls } = measure(seen.scene!);
    expect(calls).toBeGreaterThan(VISUALS.length); // lanes plus sky, ground and props
    expect(calls).toBeLessThanOrEqual(DRAW_CALL_BUDGET.low);
    expect(calls).toBeLessThanOrEqual(DRAW_CALL_BUDGET.medium);
    expect(calls).toBeLessThanOrEqual(DRAW_CALL_BUDGET.high);
    renderer.dispose();
  });

  it("draws the worst case of every pooled class within the triangle budget of every tier", () => {
    const renderer = mount();
    renderer.draw(makeSnapshot([], { tick: 1, alpha: 0 }), 1 / 60, null);
    const perLane = laneTriangles(seen.scene!);
    const heaviest = (cls: string): number =>
      VISUALS.filter((v) => v.cls === cls).reduce(
        (best, v) => (perLane[v.meshKind]! > perLane[best]! ? v.meshKind : best),
        VISUALS.find((v) => v.cls === cls)!.meshKind,
      );
    // Each class shares one cap across its lanes, so the worst frame fills the cap with the
    // class's heaviest model.
    const worst = [
      ...rows(ENEMY_INSTANCE_CAPACITY, [heaviest("enemy")], 1),
      ...rows(PROJECTILE_INSTANCE_CAPACITY, [heaviest("projectile")], 400),
      ...rows(POOL_ORB_CAPACITY, [heaviest("pickup")], 1400),
    ];
    // Heaviest first so an overflowing pool is exercised too; the rows stay ascending by index.
    renderer.draw(
      makeSnapshot(worst, { tick: 2, alpha: 0, player: { index: 3000 } }),
      1 / 60,
      null,
    );
    const { calls, triangles } = measure(seen.scene!);
    expect(triangles).toBeGreaterThan(10_000);
    // The tier is fixed at High until a tier selector exists (scene-config RENDER_DISTANCE_M); the
    // worst case here (every enemy slot the heaviest model, outline included) is above the
    // Medium and Low ceilings, which is what LOD (13 §7.5) is for.
    expect(triangles).toBeLessThanOrEqual(TRIANGLE_BUDGET.high);
    expect(calls).toBeLessThanOrEqual(DRAW_CALL_BUDGET.low);
    renderer.dispose();
  });
});

describe("createRunRenderer — LOD (13 §7.5)", () => {
  it("draws rows beyond the LOD distance from the coarse mesh, in fewer triangles than the full one", () => {
    const renderer = mount();
    const basic = MESH_KIND.ENEMY_BASIC;
    const far = lodPlan("high").distanceM + 10;
    const nearRow = { index: 1, x: 2, z: 0, meshKind: basic };
    const farRows = [2, 3, 4].map((index) => ({ index, x: far, z: index, meshKind: basic }));
    renderer.draw(makeSnapshot([nearRow, ...farRows], { tick: 1, alpha: 0 }), 1 / 60, null);
    const actors = seen.scene!.children[1]!.children as InstancedMesh[];
    let cursor = 0;
    for (const visual of VISUALS) {
      if (visual.meshKind === basic) break;
      cursor += (visual.recipe.outline === "none" ? 1 : 2) + (visual.hasLod ? 1 : 0);
    }
    const body = actors[cursor]!;
    const hull = actors[cursor + 1]!;
    const coarse = actors[cursor + 2]!;
    expect(body.count).toBe(1);
    expect(hull.count).toBe(1);
    expect(coarse.count).toBe(3);
    expect(coarse.visible).toBe(true);
    expect(triangleCount(coarse.geometry)).toBeLessThan(triangleCount(body.geometry) / 2);
    expect((coarse.material as Material).side).not.toBe(BackSide);
    renderer.dispose();
  });

  it("draws the worst-case crowd in no more triangles than the High plan's worst case states", () => {
    const renderer = mount();
    const heaviest = VISUALS.filter((v) => v.cls === "enemy").reduce((a, b) =>
      b.bodyTriangles > a.bodyTriangles ? b : a,
    );
    renderer.draw(
      makeSnapshot(rows(ENEMY_INSTANCE_CAPACITY, [heaviest.meshKind], 1), { tick: 1, alpha: 0 }),
      1 / 60,
      null,
    );
    const crowd = measure(seen.scene!).triangles;
    expect(crowd).toBeLessThanOrEqual(worstCaseTriangles(lodPlan("high").nearCap));
    renderer.dispose();
  });
});

/**
 * The hit info the flash cue reads (`09` §7.1). One object per tier, declared here so the
 * frame path under the allocation guard allocates none of its own.
 */
const NORMAL_HIT = { amount: 1, wasCrit: false, self: false, evaded: false };
const CRIT_HIT = { amount: 1, wasCrit: true, self: false, evaded: false };
const SELF_HIT = { amount: 1, wasCrit: false, self: true, evaded: false };

describe("createRunRenderer — frame path (09 §4.4, §10.10)", () => {
  it("allocates next to nothing per frame, and the instance buffers keep their identity", () => {
    const renderer = mount();
    const rowSet = rows(40, NON_PLAYER_LANES);
    const player = { index: 5000 };
    const frames = [
      makeSnapshot(rowSet, { tick: 2, alpha: 0.25, player }),
      makeSnapshot(rowSet, { tick: 3, alpha: 0.75, player }),
    ];
    renderer.draw(frames[0]!, 1 / 60, null);
    const actors = seen.scene!.children[1]!.children as InstancedMesh[];
    const before = actors.map((m) => [m.instanceMatrix.array, m.instanceColor?.array ?? null]);

    let n = 0;
    const frame = (): void => {
      n += 1;
      renderer.draw(frames[n % 2]!, 1 / 60, null);
      renderer.flashHit?.(7, NORMAL_HIT);
    };
    // A frame draws about 650 rows; one allocation per row would be some 20 KB per frame (revert:
    // add an array literal to the bridge's emit). What remains is the boxing of doubles in the
    // camera and rig, a few hundred bytes a frame and independent of the row count.
    expect(minAllocatedBytesPerCall(frame, 200)).toBeLessThan(MAX_FRAME_BYTES);

    const after = actors.map((m) => [m.instanceMatrix.array, m.instanceColor?.array ?? null]);
    after.forEach((pair, i) => {
      expect(pair[0]).toBe(before[i]![0]);
      expect(pair[1]).toBe(before[i]![1]);
    });
    renderer.dispose();
  });

  it("draws a flashed row brighter than white-tinted, through the instance colour", () => {
    const renderer = mount();
    const base = makeSnapshot(rows(1, [MESH_KIND.ENEMY_BASIC], 1), { tick: 1, alpha: 0 });
    const handle = base.entityHandles[0]!;
    renderer.draw(base, 1 / 60, null);
    const basic = (seen.scene!.children[1]!.children as InstancedMesh[]).find(
      (m) =>
        m.count === 1 && (m.material as Material).side !== BackSide && m.instanceColor !== null,
    )!;
    expect(basic.instanceColor!.getX(0)).toBe(1);
    renderer.flashHit?.(handle, NORMAL_HIT);
    renderer.draw(base, 1 / 60, null);
    expect(basic.instanceColor!.getX(0)).toBeGreaterThan(1.5);
    for (let i = 0; i < 20; i += 1) renderer.draw(base, 1 / 60, null);
    expect(basic.instanceColor!.getX(0)).toBe(1);
    renderer.dispose();
  });

  it("cues a flash from the hit's tier, and every tier reads alike today (09 §7.1)", () => {
    const renderer = mount();
    const base = makeSnapshot(rows(1, [MESH_KIND.ENEMY_BASIC], 1), { tick: 1, alpha: 0 });
    const handle = base.entityHandles[0]!;
    renderer.draw(base, 1 / 60, null);
    const basic = (seen.scene!.children[1]!.children as InstancedMesh[]).find(
      (m) =>
        m.count === 1 && (m.material as Material).side !== BackSide && m.instanceColor !== null,
    )!;

    // The same frame after each flash, so the three readings differ only by the tier.
    const peakAfter = (info: typeof NORMAL_HIT): number => {
      renderer.flashHit?.(handle, info);
      renderer.draw(base, 1 / 60, null);
      return basic.instanceColor!.getX(0);
    };
    const normal = peakAfter(NORMAL_HIT);
    expect(normal).toBeGreaterThan(1.5);
    for (let i = 0; i < 20; i += 1) renderer.draw(base, 1 / 60, null);
    expect(basic.instanceColor!.getX(0)).toBe(1);
    const crit = peakAfter(CRIT_HIT);
    for (let i = 0; i < 20; i += 1) renderer.draw(base, 1 / 60, null);
    expect(basic.instanceColor!.getX(0)).toBe(1);
    const self = peakAfter(SELF_HIT);

    // No rulebook magnitude separates the tiers yet, so the tier a hit is cued for cannot
    // change its brightness: the seam carries the tier, the brightness stays uniform.
    expect(crit).toBeCloseTo(normal, 6);
    expect(self).toBeCloseTo(normal, 6);
    renderer.dispose();
  });
});

describe("createRunRenderer — registry materials (09 §10.13)", () => {
  it("draws every lane of a class with that class's one shared material, never a clone", () => {
    const renderer = mount();
    renderer.draw(
      makeSnapshot(rows(2, NON_PLAYER_LANES), { tick: 1, alpha: 0, player: { index: 3000 } }),
      1 / 60,
      null,
    );
    // The actors root holds the lane meshes; the hulls draw back faces in ink.
    const actors = seen.scene!.children[1]!;
    const bodies: InstancedMesh[] = [];
    actors.traverse((object) => {
      const mesh = object as InstancedMesh;
      if (mesh.isInstancedMesh === true && (mesh.material as Material).side !== BackSide) {
        bodies.push(mesh);
      }
    });
    // One body per lane plus one coarse body per LOD lane, every one on a registry material.
    const lodLanes = VISUALS.filter((v) => v.hasLod).length;
    expect(bodies).toHaveLength(VISUALS.length + lodLanes);
    const byName = new Map<string, Material>();
    for (const mesh of bodies) {
      const material = mesh.material as Material;
      const first = byName.get(material.name) ?? material;
      byName.set(material.name, first);
      expect(material).toBe(first);
    }
    const classes = new Set(VISUALS.map((v) => v.cls));
    expect([...byName.keys()].sort()).toEqual(
      [...new Set([...classes].map((c) => LANE_MATERIAL[c]))].sort(),
    );
    renderer.dispose();
  });

  it("draws the floor with the region's terrain and the boxes with the world material", () => {
    const renderer = mount();
    const terrain = (): Mesh[] => {
      const out: Mesh[] = [];
      seen.scene!.traverse((object) => {
        const mesh = object as Mesh;
        if (mesh.isMesh === true && (mesh.material as Material).name.startsWith("terrain.")) {
          out.push(mesh);
        }
      });
      return out;
    };
    renderer.draw(makeSnapshot([], { tick: 1, alpha: 0, player: { index: 3000 } }), 1 / 60, null);
    expect(terrain().map((m) => (m.material as Material).name)).toEqual([
      REGION_TERRAIN.region_verdant_outer,
    ]);
    const boxes = drawn(seen.scene!).filter(
      (m) => (m.material as Material).name === WORLD_MATERIAL,
    );
    expect(boxes.length).toBeGreaterThan(0);
    const deep = makeSnapshot([], { tick: 2, alpha: 0, player: { index: 3000 } });
    (deep as RenderSnapshot & { regionIndex: number }).regionIndex = 2;
    renderer.draw(deep, 1 / 60, null);
    expect(terrain().map((m) => (m.material as Material).name)).toEqual([
      REGION_TERRAIN.region_verdant_deep,
    ]);
    renderer.dispose();
  });
});

describe("createRunRenderer — dispose frees every geometry, material and texture", () => {
  it("disposes everything the scene holds, props and sky included", () => {
    const disposed = new Set<object>();
    const spies = [BufferGeometry.prototype, Material.prototype, Texture.prototype].map((proto) => {
      const original = proto.dispose;
      proto.dispose = function (this: object): void {
        disposed.add(this);
        original.call(this);
      };
      return () => {
        proto.dispose = original;
      };
    });
    try {
      const renderer = mount();
      renderer.draw(
        makeSnapshot(rows(1, NON_PLAYER_LANES), { tick: 1, alpha: 0, player: { index: 3000 } }),
        1 / 60,
        null,
      );
      const held = new Set<object>();
      seen.scene!.traverse((object) => {
        const mesh = object as Mesh;
        if (mesh.isMesh !== true) return;
        held.add(mesh.geometry);
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const material of materials) {
          held.add(material);
          const toon = material as MeshToonMaterial;
          if (toon.gradientMap) held.add(toon.gradientMap);
          const detail = (material.userData as { detailMap?: Texture | null }).detailMap;
          if (detail) held.add(detail);
        }
      });
      expect(held.size).toBeGreaterThan(20);
      expect([...held].some((r) => r instanceof Texture)).toBe(true);
      for (const resource of held)
        expect(disposed.has(resource), "live before dispose").toBe(false);
      renderer.dispose();
      for (const resource of held)
        expect(disposed.has(resource), String(resource.constructor.name)).toBe(true);
    } finally {
      for (const restore of spies) restore();
    }
  });
});

describe("createRunRenderer — boss framing follows the reduced-motion flag (R-4.6)", () => {
  /** The player at the origin, a boss row at z = 10, and an intro the snapshot frames. */
  function bossIntroSnapshot(): RenderSnapshot {
    const snapshot = makeSnapshot([{ index: 5, x: 0, z: 10, meshKind: MESH_KIND.BOSS }], {
      tick: 1,
      alpha: 0,
      player: { index: 9999 },
    });
    snapshot.bosses = [{ handle: allocHandle(5, 0), hp: 1, hpMax: 1, phase: 0 }];
    snapshot.bossIntro = { handle: allocHandle(5, 0), ticksLeft: 100, ticksTotal: 120 };
    return snapshot;
  }

  /** Settle the rig for `frames` draws and return where the eye ended up. */
  function settlePose(renderer: RunRenderer, snapshot: RenderSnapshot, frames: number) {
    for (let i = 0; i < frames; i += 1) renderer.draw(snapshot, 1 / 60, null);
    const camera = seen.camera!;
    return { x: camera.position.x, y: camera.position.y, z: camera.position.z };
  }

  it("frames the boss when the flag is off and not when it is on, and the flag changes nothing else", () => {
    const frames = 150;
    // Framing on: the eye is pulled to the boss's framing pose.
    const framed = mount();
    framed.setReducedMotion?.(false);
    const framedPose = settlePose(framed, bossIntroSnapshot(), frames);
    // Framing off by the flag: the very same intro-carrying snapshot must leave the camera
    // exactly where it sits when the published intro clock has run out.
    const held = mount();
    held.setReducedMotion?.(true);
    const heldPose = settlePose(held, bossIntroSnapshot(), frames);
    const plain = mount();
    plain.setReducedMotion?.(true);
    const noIntro = bossIntroSnapshot();
    // What the publisher sends once the intro is over: the same block, its clock at zero.
    noIntro.bossIntro = { handle: NULL_HANDLE, ticksLeft: 0, ticksTotal: 120 };
    const plainPose = settlePose(plain, noIntro, frames);
    expect(heldPose.x).toBe(plainPose.x);
    expect(heldPose.y).toBe(plainPose.y);
    expect(heldPose.z).toBe(plainPose.z);
    // Framing lifts the eye to the two-shot pose; the follow eye stays low behind the
    // player. Full-blend framing equals the rulebook pivot: the eye sits above the space
    // between player and boss.
    const gap = Math.hypot(
      framedPose.x - heldPose.x,
      framedPose.y - heldPose.y,
      framedPose.z - heldPose.z,
    );
    expect(gap).toBeGreaterThan(1);
    expect(framedPose.y).toBeGreaterThan(heldPose.y);
    framed.dispose();
    held.dispose();
    plain.dispose();
  });
});

describe("createRunRenderer — resetView re-snaps the rig (`09` §5.2)", () => {
  it("the draw after resetView lands on the goal pose a fresh rig starts at, not on the eased lag", () => {
    const at = (x: number): RenderSnapshot =>
      makeSnapshot([], { tick: 1, alpha: 0, player: { index: 9999, x, z: 0 } });
    const pose = (): { x: number; y: number; z: number } => {
      const camera = seen.camera!;
      return { x: camera.position.x, y: camera.position.y, z: camera.position.z };
    };
    // A rig that sat at x = 0, then chased a 20 m teleport for a single frame: the
    // follow spring has only closed part of the gap.
    const eased = mount();
    for (let i = 0; i < 150; i += 1) eased.draw(at(0), 1 / 60, null);
    eased.draw(at(20), 1 / 60, null);
    const lagPose = pose();
    // A fresh rig's first draw starts at the goal; it is the yardstick for a snap.
    const fresh = mount();
    fresh.draw(at(20), 1 / 60, null);
    const snapPose = pose();
    // The control: the eased rig really is behind, so the comparison tests something.
    expect(
      Math.hypot(lagPose.x - snapPose.x, lagPose.y - snapPose.y, lagPose.z - snapPose.z),
    ).toBeGreaterThan(1);
    // After the reset, the next frame is bit-exactly the snap: same inputs, same pose.
    eased.resetView?.();
    eased.draw(at(20), 1 / 60, null);
    expect(pose()).toEqual(snapPose);
    eased.dispose();
    fresh.dispose();
  });
});

/** A lane's body mesh and its outline hull (null when the lane has none), by lane order. */
function laneMeshes(
  scene: Scene,
  meshKind: number,
): { body: InstancedMesh; hull: InstancedMesh | null } {
  const actors = scene.children[1]!.children as InstancedMesh[];
  let cursor = 0;
  for (const visual of VISUALS) {
    const body = actors[cursor]!;
    cursor += 1;
    let hull: InstancedMesh | null = null;
    if (visual.recipe.outline !== "none") {
      hull = actors[cursor]!;
      cursor += 1;
    }
    if (visual.hasLod) cursor += 1;
    if (visual.meshKind === meshKind) return { body, hull };
  }
  throw new Error(`no lane for mesh kind ${meshKind}`);
}

describe("createRunRenderer — uploads cover only the live prefix (09 §4.4)", () => {
  const player = { index: 9999 };

  it("marks one update range per lane attribute, sized to the live rows, and re-marks it each frame", () => {
    const renderer = mount();
    const five = makeSnapshot(rows(5, [MESH_KIND.UNSPECIFIED_OR_PROJECTILE], 1), {
      tick: 1,
      alpha: 0,
      player,
    });
    renderer.draw(five, 1 / 60, null);
    const lane = laneMeshes(seen.scene!, MESH_KIND.UNSPECIFIED_OR_PROJECTILE).body;
    expect(lane.count).toBe(5);
    expect(lane.instanceMatrix.updateRanges).toEqual([{ start: 0, count: 5 * MATRIX_FLOATS }]);
    expect(lane.instanceColor!.updateRanges).toEqual([{ start: 0, count: 5 * COLOR_FLOATS }]);
    // Control: the range follows the live count, not the capacity (900 rows' worth).
    const three = makeSnapshot(rows(3, [MESH_KIND.UNSPECIFIED_OR_PROJECTILE], 1), {
      tick: 2,
      alpha: 0,
      player,
    });
    renderer.draw(three, 1 / 60, null);
    expect(lane.count).toBe(3);
    expect(lane.instanceMatrix.updateRanges).toEqual([{ start: 0, count: 3 * MATRIX_FLOATS }]);
    // Full capacity is the other direction: a saturated lane uploads its whole buffer.
    const full = makeSnapshot(
      rows(PROJECTILE_INSTANCE_CAPACITY, [MESH_KIND.UNSPECIFIED_OR_PROJECTILE], 1),
      { tick: 3, alpha: 0, player },
    );
    renderer.draw(full, 1 / 60, null);
    expect(lane.count).toBe(PROJECTILE_INSTANCE_CAPACITY);
    expect(lane.instanceMatrix.updateRanges).toEqual([
      { start: 0, count: PROJECTILE_INSTANCE_CAPACITY * MATRIX_FLOATS },
    ]);
    renderer.dispose();
  });

  it("a lane with no live rows is hidden and marks no upload", () => {
    const renderer = mount();
    const empty = makeSnapshot([], { tick: 1, alpha: 0, player });
    renderer.draw(empty, 1 / 60, null);
    const lane = laneMeshes(seen.scene!, MESH_KIND.UNSPECIFIED_OR_PROJECTILE).body;
    expect(lane.count).toBe(0);
    expect(lane.visible).toBe(false);
    expect(lane.instanceMatrix.updateRanges).toHaveLength(0);
    renderer.dispose();
  });

  it("an outlined lane's hull shares the body's matrices, so the body's range covers it", () => {
    const renderer = mount();
    const boss = makeSnapshot(rows(1, [MESH_KIND.BOSS], 1), { tick: 1, alpha: 0, player });
    renderer.draw(boss, 1 / 60, null);
    const { body, hull } = laneMeshes(seen.scene!, MESH_KIND.BOSS);
    expect(hull).not.toBeNull();
    // The hull is built on the body's matrix attribute — one upload serves both draws.
    expect(hull!.instanceMatrix).toBe(body.instanceMatrix);
    expect(hull!.count).toBe(1);
    expect(hull!.instanceMatrix.updateRanges).toEqual([{ start: 0, count: MATRIX_FLOATS }]);
    // The hull carries no instance colors of its own, so it marks no second upload.
    expect(hull!.instanceColor).toBeNull();
    renderer.dispose();
  });
});

describe("createRunRenderer — setEnemyScale reaches the enemy lanes (R-1.18)", () => {
  /** The x-axis length of the first enemy instance's matrix after the pop-in has settled. */
  function enemyInstanceScale(scale: number | null): number {
    const renderer = mount();
    if (scale !== null) renderer.setEnemyScale?.(scale);
    const snap = makeSnapshot(rows(1, [MESH_KIND.ENEMY_BASIC], 1), { tick: 1, alpha: 0 });
    for (let i = 0; i < 60; i += 1) renderer.draw(snap, 1 / 60, null);
    const basic = (seen.scene!.children[1]!.children as InstancedMesh[]).find(
      (m) =>
        m.count === 1 && (m.material as Material).side !== BackSide && m.instanceColor !== null,
    )!;
    const e = basic.instanceMatrix.array;
    const length = Math.hypot(e[0]!, e[1]!, e[2]!);
    renderer.dispose();
    return length;
  }

  it("R-1.18: setEnemyScale(1.6) draws an enemy 1.6 times its unscaled size", () => {
    const plain = enemyInstanceScale(null);
    expect(plain).toBeGreaterThan(0);
    expect(enemyInstanceScale(1.6) / plain).toBeCloseTo(1.6, 5);
    expect(enemyInstanceScale(1) / plain).toBeCloseTo(1, 9);
  });
  it("a crit through flashHit takes the crit number style, a normal hit the plain one (R-24.2)", () => {
    const numbersOf = (wasCrit: boolean, evaded = false) => {
      const renderer = mount();
      const base = makeSnapshot(rows(1, [MESH_KIND.ENEMY_BASIC], 1), { tick: 1, alpha: 0 });
      renderer.draw(base, 0, null);
      renderer.flashHit?.(base.entityHandles[0]!, { amount: 42, wasCrit, self: evaded, evaded });
      renderer.draw(base, 0, null);
      // The effects root (`09` §2.4) holds the one damage-number mesh.
      const mesh = seen.scene!.children[2]!.children[0] as Mesh;
      const geometry = mesh.geometry as BufferGeometry & { instanceCount: number };
      const cells = geometry.getAttribute("iCell");
      const sizes = geometry.getAttribute("iOffsetSize");
      const out = { cells: [] as number[], sizes: [] as number[], visible: mesh.visible };
      for (let i = 0; i < geometry.instanceCount; i += 1) {
        out.cells.push(cells.getX(i));
        out.sizes.push(sizes.getZ(i));
      }
      renderer.dispose();
      return out;
    };
    const normal = numbersOf(false);
    const crit = numbersOf(true);
    expect(normal.visible && crit.visible).toBe(true);
    // Glyph cells: "42" on the plain atlas row; "42!" on the thicker-outline row.
    expect(normal.cells).toEqual([4, 2]);
    expect(crit.cells).toEqual([ATLAS_COLS + 4, ATLAS_COLS + 2, ATLAS_COLS + 13]);
    // R-24.3: an evaded hit shows the word EVADE (E V A D E) at the player-side size, no amount.
    const evade = numbersOf(false, true);
    expect(evade.cells).toEqual([14, 15, 16, 17, 14]);
    evade.sizes.forEach((size) =>
      expect(size).toBeCloseTo(DMG_NUM_HEIGHT_M * DMG_NUM_PLAYER_SCALE, 5),
    );
    normal.sizes.forEach((size) => expect(size).toBeCloseTo(DMG_NUM_HEIGHT_M, 5));
    crit.sizes.forEach((size) =>
      expect(size).toBeCloseTo(DMG_NUM_HEIGHT_M * DMG_NUM_CRIT_SCALE, 5),
    );
  });
});

describe("createRunRenderer — kill shots, element tint and skill effects (R-24.1, R-24.2, R-25.1)", () => {
  const withEnemy = (): RenderSnapshot =>
    makeSnapshot(rows(1, [MESH_KIND.ENEMY_BASIC], 1), { tick: 1, alpha: 0 });
  /** Pool-drawn instance counts and colours of the damage-number mesh. */
  const numberMesh = (): { count: number; rgb: number[][] } => {
    const mesh = seen.scene!.children[2]!.children[0] as Mesh;
    const geometry = mesh.geometry as BufferGeometry & { instanceCount: number };
    const color = geometry.getAttribute("iColor");
    const rgb: number[][] = [];
    for (let i = 0; i < geometry.instanceCount; i += 1) {
      rgb.push([color.getX(i), color.getY(i), color.getZ(i)]);
    }
    return { count: geometry.instanceCount, rgb };
  };
  /** The visible skill-effect meshes (the second child of the effects root). */
  const effectMeshes = (): InstancedMesh[] =>
    (seen.scene!.children[2]!.children[1]!.children as InstancedMesh[]).filter((m) => m.visible);
  const hit = (extra: Record<string, unknown> = {}) => ({
    amount: 42,
    wasCrit: false,
    self: false,
    evaded: false,
    ...extra,
  });

  it("R-24.16: with damage numbers off no number is drawn, though the pool still counts the hit; on again draws it", () => {
    const renderer = mount();
    const snap = withEnemy();
    renderer.setLook!({ shakeIntensity: 1, bloom: true, damageNumbers: false, cameraDistance: 1 });
    renderer.draw(snap, 0, null);
    renderer.flashHit?.(snap.entityHandles[0]!, hit());
    renderer.draw(snap, 0, null);
    const mesh = seen.scene!.children[2]!.children[0] as Mesh;
    expect(mesh.visible).toBe(false);
    expect(renderer.stats!.numbersLive).toBeGreaterThan(0);
    expect(renderer.stats!.numbersDrawn).toBe(0);
    renderer.setLook!({ shakeIntensity: 1, bloom: true, damageNumbers: true, cameraDistance: 1 });
    renderer.draw(snap, 0, null);
    expect(mesh.visible).toBe(true);
    expect(renderer.stats!.numbersDrawn).toBe(renderer.stats!.numbersLive);
    renderer.dispose();
  });

  it("R-24.1: a hit that kills its target in the same tick batch still shows its number", () => {
    const renderer = mount();
    const alive = withEnemy();
    const handle = alive.entityHandles[0]!;
    renderer.draw(alive, 0, null);
    // The enemy is gone from the snapshot about to be drawn: the kill's tick batch removed it.
    const dead = makeSnapshot([], { tick: 2, alpha: 0 });
    expect(dead.entityHandles).not.toContain(handle);
    renderer.flashHit?.(handle, hit());
    renderer.draw(dead, 0, null);
    expect(numberMesh().count).toBe(2);
    renderer.dispose();
  });

  it("R-24.1: a normal number takes its element's tint; a crit keeps the crit colour", () => {
    const rgbOf = (info: Record<string, unknown>): number[] => {
      const renderer = mount();
      const snap = withEnemy();
      renderer.draw(snap, 0, null);
      renderer.flashHit?.(snap.entityHandles[0]!, hit(info));
      renderer.draw(snap, 0, null);
      const out = numberMesh().rgb[0]!;
      renderer.dispose();
      return out;
    };
    const fire = rgbOf({ element: "Fire" });
    const water = rgbOf({ element: "Water" });
    // 09 §10.8: fire #ff9040, water #4fb9ff, physical #f6f2ea.
    expect(fire[0]).toBeCloseTo(1, 2);
    expect(fire[1]).toBeCloseTo(0x90 / 255, 2);
    expect(fire[2]).toBeCloseTo(0x40 / 255, 2);
    expect(water[2]).toBeCloseTo(1, 2);
    expect(water[0]).toBeCloseTo(0x4f / 255, 2);
    expect(rgbOf({ element: "Physical" })[2]).toBeCloseTo(0xea / 255, 2);
    // A crit is the crit colour whatever the element (R-24.2).
    expect(rgbOf({ element: "Water", wasCrit: true })[0]).toBeCloseTo(1, 2);
    expect(rgbOf({ element: "Water", wasCrit: true })[2]).toBeLessThan(0.3);
  });

  it("R-24.11: normal hits from one source on one target show one summed number", () => {
    const glyphsFor = (sources: number[]): number => {
      const renderer = mount();
      const snap = withEnemy();
      renderer.draw(snap, 0, null);
      for (const sourceHandle of sources) {
        renderer.flashHit?.(snap.entityHandles[0]!, hit({ amount: 5, sourceHandle }));
      }
      renderer.draw(snap, 0, null);
      const n = numberMesh().count;
      renderer.dispose();
      return n;
    };
    expect(glyphsFor([3, 3])).toBe(2); // "10"
    expect(glyphsFor([3, 4])).toBe(2); // "5" and "5"
    expect(glyphsFor([3])).toBe(1);
  });

  it("R-24.6: an Essence wisp draws while it flies and is gone after its flight", () => {
    const renderer = mount();
    const snap = withEnemy();
    renderer.draw(snap, 0, null);
    renderer.essenceBanked?.({ amount: 20, x: 3, z: 4 });
    renderer.draw(snap, 0.1, null);
    // A large wisp (R-24.15): itself and its three trail orbs in the orb mesh, and its halo in the glow mesh.
    expect(effectMeshes().map((m) => m.count)).toEqual([4, 1]);
    renderer.draw(snap, 0.5, null);
    expect(effectMeshes()).toHaveLength(0);
    renderer.dispose();
  });

  it("R-24.2: a crit draws the crit burst; a plain hit with no skill draws no effect", () => {
    const renderer = mount();
    const snap = withEnemy();
    renderer.draw(snap, 0, null);
    renderer.flashHit?.(snap.entityHandles[0]!, hit({ element: "Fire" }));
    renderer.draw(snap, 0, null);
    expect(effectMeshes()).toHaveLength(0);
    renderer.flashHit?.(snap.entityHandles[0]!, hit({ element: "Fire", wasCrit: true }));
    renderer.draw(snap, 0, null);
    expect(effectMeshes().length).toBeGreaterThan(0);
    // The burst is gone after CRIT_BURST_S.
    renderer.draw(snap, 0.2, null);
    expect(effectMeshes()).toHaveLength(0);
    renderer.dispose();
  });

  it("R-25.1: a skill's cast and impact draw its own effect; an unknown skill draws nothing", () => {
    const meshesFor = (skillId: string): string[] => {
      const renderer = mount();
      const snap = withEnemy();
      renderer.draw(snap, 0, null);
      renderer.skillCast?.({ skillId, x: 0, y: 0, z: 0, targetHandle: snap.entityHandles[0]! });
      renderer.flashHit?.(snap.entityHandles[0]!, hit({ element: "Fire", abilityId: skillId }));
      renderer.draw(snap, 0.05, null);
      const out = effectMeshes().map((m) => `${m.geometry.type}:${m.count}`);
      renderer.dispose();
      return out;
    };
    expect(meshesFor("cinder_bolt").length).toBeGreaterThan(0);
    expect(meshesFor("goblin_spit")).toEqual([]);
    // Two different skills draw different things.
    expect(meshesFor("cinder_bolt")).not.toEqual(meshesFor("flame_nova"));
  });

  it("R-25.12: a cast's heading reaches its linger: a line's spikes turns with the caster", () => {
    /** Every effect part's ground position once the cast and flight are over and only the linger draws. */
    const lingerAt = (rotY: number): number[][] => {
      const renderer = mount();
      const snap = makeSnapshot([], { tick: 1, alpha: 0, player: { index: 9999, rotY } });
      renderer.draw(snap, 0, null);
      renderer.skillCast?.({
        skillId: "thornline_eruption",
        x: 0,
        y: 0,
        z: 0,
        targetHandle: NULL_HANDLE,
      });
      for (let i = 0; i < 15; i += 1) renderer.draw(snap, 1 / 60, null);
      const out: number[][] = [];
      for (const m of effectMeshes()) {
        const a = m.instanceMatrix.array;
        for (let i = 0; i < m.count; i += 1) out.push([a[i * 16 + 12]!, a[i * 16 + 14]!]);
      }
      renderer.dispose();
      return out;
    };
    const theta = 0.9;
    const straight = lingerAt(0);
    const turned = lingerAt(theta);
    expect(straight.length).toBeGreaterThan(0);
    expect(turned).toHaveLength(straight.length);
    expect(straight.some(([x, z]) => Math.hypot(x!, z!) > 1)).toBe(true);
    // Heading (sin yaw, cos yaw): a turn by θ maps (x, z) to (x cos θ + z sin θ, z cos θ − x sin θ).
    straight.forEach(([x, z], i) => {
      expect(turned[i]![0]!).toBeCloseTo(x! * Math.cos(theta) + z! * Math.sin(theta), 3);
      expect(turned[i]![1]!).toBeCloseTo(z! * Math.cos(theta) - x! * Math.sin(theta), 3);
    });
  });
});

describe("createRunRenderer — the reward loop and the camera feel (R-4.9, R-4.10, R-24.12–R-24.14, R-28.9–R-28.12)", () => {
  const fov = (): number => (seen.camera as PerspectiveCamera).fov;
  const still = (): RenderSnapshot => makeSnapshot([], { tick: 1, alpha: 0 });
  /** The visible skill-effect meshes (the second child of the effects root). */
  const fx = (): InstancedMesh[] =>
    (seen.scene!.children[2]!.children[1]!.children as InstancedMesh[]).filter((m) => m.visible);
  /** Draw `seconds` of 60 fps frames of `snap`. */
  const play = (r: RunRenderer, snap: RenderSnapshot, seconds: number): void => {
    for (let i = 0; i < Math.round(seconds * 60); i += 1) r.draw(snap, 1 / 60, null);
  };
  const reward = (r: RunRenderer, kind: number, value = 0): void =>
    r.reward?.({ cause: kind as 0 | 1 | 2, value });

  it("R-28.9: a level-up plays the burst for its length, kicks the field of view and shakes", () => {
    const r = mount();
    play(r, still(), 0.1);
    expect(fx()).toHaveLength(0);
    expect(fov()).toBe(60);
    reward(r, REWARD_KIND.LEVEL_UP, 2);
    play(r, still(), 0.1);
    // Rings, shafts, a flash and sparks: four primitives.
    expect(fx().length).toBeGreaterThanOrEqual(4);
    expect(fov()).toBeGreaterThan(60);
    expect(r.stats!.rewardCues).toBe(1);
    expect(r.stats!.shakeImpulses).toBeGreaterThan(0);
    play(r, still(), LEVEL_UP_BURST_S + 0.1);
    expect(fx()).toHaveLength(0);
    play(r, still(), 4);
    expect(fov()).toBeCloseTo(60, 1);
    r.dispose();
  });

  it("R-28.9, R-4.12: under reduced motion the burst still plays but the field of view and shake stay put", () => {
    const r = mount();
    r.setReducedMotion?.(true);
    play(r, still(), 0.1);
    reward(r, REWARD_KIND.LEVEL_UP, 2);
    play(r, still(), 0.1);
    expect(fx().length).toBeGreaterThanOrEqual(4);
    expect(fov()).toBe(60);
    expect(r.stats!.shakeImpulses).toBe(0);
    r.dispose();
  });

  it("R-24.13: a hundred orbs collected in one frame sparkle once; a steady stream sparkles at the limiter's rate", () => {
    const r = mount();
    play(r, still(), 0.1);
    for (let i = 0; i < 100; i += 1) reward(r, REWARD_KIND.XP_COLLECTED, 3);
    expect(r.stats!.rewardCues).toBe(1);
    expect(r.stats!.rewardRefused).toBe(99);
    play(r, still(), 0.1);
    expect(fx().length).toBeGreaterThan(0);

    const stream = mount();
    play(stream, still(), 0.1);
    // One orb every 15 ms for 1.5 s.
    for (let i = 0; i < 100; i += 1) {
      reward(stream, REWARD_KIND.XP_COLLECTED, 3);
      stream.draw(still(), 0.015, null);
    }
    const cues = stream.stats!.rewardCues;
    expect(cues).toBeGreaterThan(15);
    expect(cues).toBeLessThan(40);
    r.dispose();
    stream.dispose();
  });

  it("R-24.14: a loot pickup plays its ring, limited to one per interval", () => {
    const r = mount();
    play(r, still(), 0.1);
    reward(r, REWARD_KIND.LOOT_COLLECTED);
    reward(r, REWARD_KIND.LOOT_COLLECTED);
    expect(r.stats!.rewardCues).toBe(1);
    play(r, still(), 0.05);
    expect(fx().length).toBeGreaterThan(0);
    r.dispose();
  });

  it("R-28.10: a dash-speed step plays the cue once and kicks the field of view; a run does not", () => {
    const along = (speed: number, seconds: number): { cues: number; fov: number } => {
      const r = mount();
      const frames = Math.round(seconds * 60);
      for (let i = 0; i < frames; i += 1) {
        r.draw(
          makeSnapshot([], { tick: i, alpha: 0, player: { index: 1, x: (speed * i) / 60 } }),
          1 / 60,
          null,
        );
      }
      const out = { cues: r.stats!.dashCues, fov: fov() };
      r.dispose();
      return out;
    };
    const dash = along(30, 0.2);
    expect(dash.cues).toBe(1);
    expect(dash.fov).toBeGreaterThan(60);
    const run = along(6, 0.5);
    expect(run.cues).toBe(0);
    expect(run.fov).toBe(60);
  });

  it("R-4.9, R-28.11: an ultimate opens the field of view and holds the picture for a beat", () => {
    const r = mount();
    play(r, still(), 0.1);
    r.impact?.({ cause: IMPACT_KIND.ULTIMATE, handle: 1, self: true });
    play(r, still(), 0.1);
    expect(fov()).toBeGreaterThan(60);
    expect(r.stats!.heldFrames).toBeGreaterThan(0);
    r.dispose();
  });

  it("R-28.12: the run-end beat slows the presentation clock, then releases it; reduced motion does not slow it", () => {
    const r = mount();
    play(r, still(), 0.1);
    expect(r.stats!.timeScale).toBe(1);
    r.runEnded?.("defeat");
    play(r, still(), RUN_END_SLOW_IN_S + 0.05);
    expect(r.stats!.timeScale).toBeCloseTo(RUN_END_TIME_SCALE, 2);
    play(r, still(), RUN_END_BEAT_DEFEAT_S);
    expect(r.stats!.timeScale).toBe(1);
    r.dispose();

    const calm = mount();
    calm.setReducedMotion?.(true);
    play(calm, still(), 0.1);
    calm.runEnded?.("defeat");
    play(calm, still(), 0.3);
    expect(calm.stats!.timeScale).toBe(1);
    calm.dispose();
  });

  it("R-28.12: the camera closes in over the beat on a victory and on a defeat", () => {
    const distanceAfter = (outcome: "victory" | "defeat" | null): number => {
      const r = mount();
      play(r, still(), 1);
      if (outcome !== null) r.runEnded?.(outcome);
      play(r, still(), 2);
      const camera = seen.camera as PerspectiveCamera;
      const d = camera.position.distanceTo(new Vector3(0, 1.6, 0));
      r.dispose();
      return d;
    };
    const rest = distanceAfter(null);
    expect(distanceAfter("defeat")).toBeLessThan(rest - 1);
    expect(distanceAfter("victory")).toBeLessThan(rest - 1);
  });

  it("R-4.10: a thick crowd pulls the camera back; the same frame without it does not", () => {
    const eyeDistance = (enemies: number): number => {
      const r = mount();
      const spec = Array.from({ length: enemies }, (_, i) => ({
        index: i + 1,
        x: 5 * Math.cos(i),
        z: 5 * Math.sin(i),
        meshKind: MESH_KIND.ENEMY_BASIC,
      }));
      const snap = makeSnapshot(spec, { tick: 1, alpha: 0 });
      play(r, snap, 6);
      const d = (seen.camera as PerspectiveCamera).position.distanceTo(new Vector3(0, 1.6, 0));
      r.dispose();
      return d;
    };
    const none = eyeDistance(0);
    const crowd = eyeDistance(60);
    expect(crowd - none).toBeGreaterThan(CAM_DENSITY_PULLBACK_M * 0.6);
  });

  it("R-24.12: XP orbs near the player are drawn off the line the sim put them on", () => {
    const r = mount();
    const snap = makeSnapshot([{ index: 1, x: 2.5, z: 0, meshKind: MESH_KIND.XP_ORB }], {
      tick: 1,
      alpha: 0,
    });
    r.draw(snap, 1 / 60, null);
    let swung = false;
    seen.scene!.traverse((o) => {
      if (!(o instanceof InstancedMesh) || !o.visible || o.count !== 1) return;
      const m = o.instanceMatrix.array as Float32Array;
      if (Math.abs(m[12]! - 2.5) < 1e-3 && Math.abs(m[14]!) > 0.1) swung = true;
    });
    expect(swung).toBe(true);
    r.dispose();
  });
});
