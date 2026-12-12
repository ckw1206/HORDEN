import { readFileSync } from "node:fs";
import {
  BufferAttribute,
  BufferGeometry,
  Material,
  MeshToonMaterial,
  type Camera,
  type InstancedMesh,
  type Scene,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MESH_KIND } from "@/core/contracts";
import {
  ENEMY_MODEL_FILES,
  bakeEnemy,
  enemyColliderWidthM,
  summarizeGltf,
  type BakedEnemy,
} from "@/render/models";
import { VISUALS, createRunRenderer, type RunRenderer } from "@/render/scene";
import { minAllocatedBytesPerCall } from "../alloc-guard";
import { fake2dContext } from "./fake-2d-context";
import { makeSnapshot } from "./snapshot-fixture";

/**
 * R-27.17, R-27.18: a horde lane drawn from its rigged model is still one instanced mesh per
 * level, whatever the crowd; a lane whose model never binds keeps its recipe; a lane waiting for
 * its model draws nothing; and the frame path allocates next to nothing with the model bound.
 */

const seen = vi.hoisted(() => ({ scene: null as null | Scene, camera: null as null | Camera }));
const loader = vi.hoisted(() => ({
  bind: null as null | ((lane: number, baked: unknown) => void),
  awaiting: false,
}));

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

vi.mock("@/render/scene/enemy-actors", () => ({
  createEnemyActors: (
    _base: string | null,
    laneCount: number,
    onBaked: (lane: number, baked: unknown) => void,
  ) => {
    const baked = new Uint8Array(laneCount);
    // The real loader marks a lane after it has bound it.
    loader.bind = (lane, model): void => {
      onBaked(lane, model);
      baked[lane] = 1;
    };
    return { baked, awaiting: (): boolean => loader.awaiting, dispose(): void {} };
  },
}));

class StubResizeObserver {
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

/** The body, hull and coarse meshes of one lane, in the order the renderer adds them. */
function laneMeshes(scene: Scene, meshKind: number): InstancedMesh[] {
  const all = scene.children[1]!.children as InstancedMesh[];
  let cursor = 0;
  for (const v of VISUALS) {
    const n = (v.recipe.outline === "none" ? 1 : 2) + (v.hasLod ? 1 : 0);
    if (v.meshKind === meshKind) return all.slice(cursor, cursor + n);
    cursor += n;
  }
  throw new Error("no such lane");
}

const LANE = MESH_KIND.ENEMY_BASIC;

/** Fresh mounts the frame-allocation comparison may take before its bound must hold. */
const ALLOC_ROUNDS = 3;

async function bake(): Promise<BakedEnemy> {
  const file = `public/assets/models/enemies/${ENEMY_MODEL_FILES[LANE]!.file}.glb`;
  const bytes = readFileSync(file);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buffer, "");
  return bakeEnemy(
    { gltf, summary: summarizeGltf(gltf) },
    file,
    undefined,
    enemyColliderWidthM(ENEMY_MODEL_FILES[LANE]!.file)!,
  );
}

function crowd(n: number) {
  return Array.from({ length: n }, (_, i) => ({
    index: i + 1,
    x: ((i % 20) - 10) * 1.1,
    z: 4 + Math.floor(i / 20) * 1.1,
    meshKind: LANE,
  }));
}

beforeEach(() => {
  loader.bind = null;
  loader.awaiting = false;
});

describe("a rigged horde lane — R-27.17, R-27.18", () => {
  it("binds the model's geometry and skin material to the lane's body, hull and coarse meshes", async () => {
    const renderer = mount();
    const baked = await bake();
    loader.bind!(LANE, baked);
    renderer.draw(
      makeSnapshot(crowd(30), { tick: 1, alpha: 0, player: { index: 9000 } }),
      1 / 60,
      null,
    );
    const meshes = laneMeshes(seen.scene!, LANE);
    expect(meshes).toHaveLength(3);
    for (const mesh of meshes) {
      expect(mesh.geometry.getAttribute("bakeBones")).toBeDefined();
      expect(mesh.geometry.getAttribute("bakeWeights")).toBeDefined();
      expect(mesh.geometry.getAttribute("instancePose")).toBeDefined();
      expect(mesh.geometry.getAttribute("instanceAct")).toBeDefined();
    }
    expect(meshes[0]!.geometry).toBe(baked.body);
    expect(meshes[2]!.geometry).toBe(baked.coarse);
    expect((meshes[0]!.material as MeshToonMaterial).customProgramCacheKey!()).toBe(
      "horden-toon-baked-skin",
    );
    renderer.dispose();
  });

  it("draws any crowd of the lane as the same three instanced meshes, never one mesh per enemy", async () => {
    const renderer = mount();
    loader.bind!(LANE, await bake());
    const counts: number[] = [];
    const drawn: number[] = [];
    for (const n of [4, 40, 250]) {
      renderer.draw(
        makeSnapshot(crowd(n), { tick: n, alpha: 0, player: { index: 9000 } }),
        1 / 60,
        null,
      );
      const all = seen.scene!.children[1]!.children as InstancedMesh[];
      counts.push(all.length);
      const meshes = laneMeshes(seen.scene!, LANE);
      drawn.push(meshes.filter((m) => m.visible).length);
      // Every row is drawn, split between the near and the coarse body only.
      expect(meshes[0]!.count + meshes[2]!.count).toBe(n);
      expect(meshes[1]!.count).toBe(meshes[0]!.count);
    }
    expect(new Set(counts).size).toBe(1);
    for (const visible of drawn) expect(visible).toBeLessThanOrEqual(3);
    // An absolute bound too: a lane is at most body, hull and coarse body, so the scene holds
    // exactly the lanes' meshes whatever the crowd (R-27.18).
    const laneMeshCount = VISUALS.reduce(
      (sum, v) => sum + (v.recipe.outline === "none" ? 1 : 2) + (v.hasLod ? 1 : 0),
      0,
    );
    expect(laneMeshes(seen.scene!, LANE)).toHaveLength(3);
    for (const total of counts) expect(total).toBe(laneMeshCount);
    renderer.dispose();
  });

  it("a lane whose model never binds keeps its recipe: instancing and the model path are separate (bypass control)", () => {
    const renderer = mount();
    renderer.draw(
      makeSnapshot(crowd(30), { tick: 1, alpha: 0, player: { index: 9000 } }),
      1 / 60,
      null,
    );
    const meshes = laneMeshes(seen.scene!, LANE);
    for (const mesh of meshes) expect(mesh.geometry.getAttribute("bakeBones")).toBeUndefined();
    expect(meshes[0]!.count + meshes[2]!.count).toBe(30);
    renderer.dispose();
  });

  it("draws nothing for a lane still waiting for its model, keeping each row's position", () => {
    loader.awaiting = true;
    const renderer = mount();
    renderer.draw(
      makeSnapshot(crowd(5), { tick: 1, alpha: 0, player: { index: 9000 } }),
      1 / 60,
      null,
    );
    const body = laneMeshes(seen.scene!, LANE)[0]!;
    expect(body.count).toBe(5);
    for (let i = 0; i < 5; i += 1) {
      const m = body.instanceMatrix.array;
      expect(m[i * 16]).toBe(0);
      expect(m[i * 16 + 5]).toBe(0);
      expect(m[i * 16 + 10]).toBe(0);
      expect(m[i * 16 + 15]).toBe(1);
    }
    renderer.dispose();
  });

  it("allocates no more per frame with the model bound than the recipe lane does, and the act buffer keeps its identity", async () => {
    const perFrame = async (
      bound: boolean,
    ): Promise<{ bytes: number; act: unknown; after: unknown }> => {
      const renderer = mount();
      if (bound) loader.bind!(LANE, await bake());
      const rows = crowd(250);
      const frames = [
        makeSnapshot(rows, { tick: 2, alpha: 0.25, player: { index: 9000 } }),
        makeSnapshot(rows, { tick: 3, alpha: 0.75, player: { index: 9000 } }),
      ];
      renderer.draw(frames[0]!, 1 / 60, null);
      const act = laneMeshes(seen.scene!, LANE)[0]!.geometry.getAttribute("instanceAct")?.array;
      let n = 0;
      const bytes = minAllocatedBytesPerCall((): void => {
        n += 1;
        renderer.draw(frames[n % 2]!, 1 / 60, null);
      }, 200);
      const after = laneMeshes(seen.scene!, LANE)[0]!.geometry.getAttribute("instanceAct")?.array;
      renderer.dispose();
      return { bytes, act, after };
    };
    // A per-row allocation in the animator's act path would add some 20 bytes a row (5 KB for 250
    // rows) to the recipe lane's own frame cost, which the model must not exceed. Each lane's
    // cost is the least over up to ALLOC_ROUNDS fresh mounts, stopping once the bound holds: a
    // mount whose frame path the optimising compiler reached late measures above its floor, and
    // the next mount reuses the compiled code. A per-row allocation adds its bytes in every
    // round, so it still fails.
    let recipe = Number.POSITIVE_INFINITY;
    let model = Number.POSITIVE_INFINITY;
    for (let round = 0; round < ALLOC_ROUNDS && !(model < recipe + 1024); round += 1) {
      recipe = Math.min(recipe, (await perFrame(false)).bytes);
      const bound = await perFrame(true);
      model = Math.min(model, bound.bytes);
      expect(bound.after).toBe(bound.act);
    }
    expect(model).toBeLessThan(recipe + 1024);
  });

  it("hands the lane to the animator on bind: the procedural squash is off while the walk phase still runs (R-27.19)", async () => {
    const squashRange = async (bound: boolean): Promise<number> => {
      const renderer = mount();
      if (bound) loader.bind!(LANE, await bake());
      const y: number[] = [];
      for (let i = 0; i < 150; i += 1) {
        const rows = crowd(3).map((r) => ({ ...r, x: r.x + i * 0.05 }));
        renderer.draw(
          makeSnapshot(rows, { tick: i + 1, alpha: 0, player: { index: 9000 } }),
          1 / 60,
          null,
        );
        if (i >= 90) y.push(laneMeshes(seen.scene!, LANE)[0]!.instanceMatrix.array[5]!);
      }
      renderer.dispose();
      return Math.max(...y) - Math.min(...y);
    };
    // The recipe lane squashes with its walk; a baked lane holds one scale, so setLaneBaked ran.
    expect(await squashRange(false)).toBeGreaterThan(0.01);
    expect(await squashRange(true)).toBeLessThan(1e-4);
  });

  it("uploads the act rows of a baked lane every frame, near and coarse (R-27.18)", async () => {
    const renderer = mount();
    loader.bind!(LANE, await bake());
    // Rows near the player and rows past the coarse switch, so both bodies are drawn.
    const rows = [...crowd(6), ...crowd(6).map((r, i) => ({ ...r, index: 100 + i, z: 90 + i }))];
    const frame = (tick: number) =>
      renderer.draw(makeSnapshot(rows, { tick, alpha: 0, player: { index: 9000 } }), 1 / 60, null);
    frame(1);
    const meshes = laneMeshes(seen.scene!, LANE);
    const near = meshes[0]!.geometry.getAttribute("instanceAct") as BufferAttribute;
    const far = meshes[2]!.geometry.getAttribute("instanceAct") as BufferAttribute;
    expect(meshes[0]!.count).toBe(6);
    expect(meshes[2]!.count).toBe(6);
    const before = [near.version, far.version];
    frame(2);
    expect(near.version).toBeGreaterThan(before[0]!);
    expect(far.version).toBeGreaterThan(before[1]!);
    renderer.dispose();
  });

  it("binds atomically: a bind that throws leaves the lane on its recipe, geometry, material and animation (R-27.17)", async () => {
    const renderer = mount();
    const good = await bake();
    renderer.draw(
      makeSnapshot(crowd(3), { tick: 1, alpha: 0, player: { index: 9000 } }),
      1 / 60,
      null,
    );
    const before = laneMeshes(seen.scene!, LANE).map((m) => [m.geometry, m.material]);
    const materialDispose = vi.spyOn(Material.prototype, "dispose");
    const bodyDispose = vi.spyOn(good.body, "dispose");
    const coarseDispose = vi.spyOn(good.coarse, "dispose");
    // A coarse level with no position makes the hull build throw after the materials exist.
    const broken = { ...good, coarse: new BufferGeometry() };
    expect(() => loader.bind!(LANE, broken)).toThrow();
    const meshes = laneMeshes(seen.scene!, LANE);
    meshes.forEach((m, i) => {
      expect(m.geometry).toBe(before[i]![0]);
      expect(m.material).toBe(before[i]![1]);
      expect(m.geometry.getAttribute("bakeBones")).toBeUndefined();
    });
    expect(broken.body.getAttribute("instanceAct")).toBeUndefined();
    // The animator was not handed the lane either: its recipe squash still runs.
    const y: number[] = [];
    for (let i = 0; i < 150; i += 1) {
      const rows = crowd(3).map((r) => ({ ...r, x: r.x + i * 0.05 }));
      renderer.draw(
        makeSnapshot(rows, { tick: i + 2, alpha: 0, player: { index: 9000 } }),
        1 / 60,
        null,
      );
      if (i >= 90) y.push(laneMeshes(seen.scene!, LANE)[0]!.instanceMatrix.array[5]!);
    }
    expect(Math.max(...y) - Math.min(...y)).toBeGreaterThan(0.01);
    // A second failure, after the materials exist, before anything is bound.
    // Both materials read the clip table once each; the animator's idle rate is the third read.
    let reads = 0;
    const clips = {
      ...good.clips,
      get idle() {
        reads += 1;
        if (reads > 2) throw new Error("no idle clip");
        return good.clips.idle;
      },
    };
    const noClips = { ...good, clips } as BakedEnemy;
    expect(() => loader.bind!(LANE, noClips)).toThrow();
    // Each failed bind disposed its two materials, and recorded nothing for the renderer to
    // dispose later.
    expect(materialDispose).toHaveBeenCalledTimes(4);
    renderer.dispose();
    expect(bodyDispose).not.toHaveBeenCalled();
    expect(coarseDispose).not.toHaveBeenCalled();
  });
});
