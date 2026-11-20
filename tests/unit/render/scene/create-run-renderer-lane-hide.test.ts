import { Group, type Camera, type InstancedMesh, type Scene } from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MESH_KIND } from "@/core/contracts";
import { allocHandle } from "@/core/ecs";
import { IMPACT_KIND, VISUALS, createRunRenderer, type RunRenderer } from "@/render/scene";
import { fake2dContext } from "./fake-2d-context";
import { makeSnapshot } from "./snapshot-fixture";

/** `23` §8, `09` §11.9: while a class model is drawn, its lane's instanced copy of the player is not. */

const seen = vi.hoisted(() => ({ scene: null as null | Scene, camera: null as null | Camera }));
const actors = vi.hoisted(() => ({
  ready: true,
  awaiting: false,
  bossAwaiting: false,
  drawn: [] as number[],
  cued: [] as [string, number | undefined][],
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

vi.mock("@/render/scene/character-actors", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/render/scene/character-actors")>();
  return {
    ...actual,
    createCharacterActors: () => ({
      root: new Group(),
      get ready(): boolean {
        return actors.ready;
      },
      awaiting(): boolean {
        return actors.awaiting;
      },
      update(lane: number): boolean {
        actors.drawn.push(lane);
        return true;
      },
      cueHit(): void {},
      cueSkill(skillId: string, yaw?: number): void {
        actors.cued.push([skillId, yaw]);
      },
      glow(): void {},
      tint(): void {},
      dispose(): void {},
    }),
  };
});

vi.mock("@/render/scene/boss-actors", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/render/scene/boss-actors")>();
  return {
    ...actual,
    createBossActors: () => ({
      root: new Group(),
      ready: false,
      update(): void {},
      drawn: () => false,
      awaiting: () => actors.bossAwaiting,
      dispose(): void {},
    }),
  };
});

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

beforeEach(() => {
  actors.ready = true;
  actors.awaiting = false;
  actors.bossAwaiting = false;
  actors.drawn.length = 0;
  actors.cued.length = 0;
});

describe("the player lane while its class model is drawn — 23 §8", () => {
  const lane = MESH_KIND.PLAYER_AQUAFIN;
  const draw = (): InstancedMesh[] => {
    const renderer = mount();
    renderer.draw(
      makeSnapshot([{ index: 7, x: 0, z: 0, meshKind: lane }], {
        tick: 1,
        alpha: 0,
        player: { index: 7 },
      }),
      1 / 60,
      null,
    );
    const meshes = laneMeshes(seen.scene!, lane);
    renderer.dispose();
    return meshes;
  };

  it("draws the lane's instanced rows at zero size, keeping the row's position (body, hull and coarse)", () => {
    const meshes = draw();
    expect(actors.drawn).toEqual([lane]);
    expect(meshes.length).toBeGreaterThanOrEqual(2);
    const body = meshes[0]!;
    expect(body.count).toBe(1);
    const m = body.instanceMatrix.array;
    // Scale and rotation are zero, so nothing of the instanced copy shows.
    for (const k of [0, 1, 2, 4, 5, 6, 8, 9, 10]) expect(m[k]).toBe(0);
    // The translation stays: the uploaded row still says where the player is.
    expect(m[15]).toBe(1);
    for (const mesh of meshes.slice(1)) {
      // The hull shares the body's matrices; the coarse mesh draws nothing.
      expect(mesh.count).toBe(mesh.instanceMatrix === body.instanceMatrix ? 1 : 0);
    }
  });

  it("keeps a drawn row's position in the collapsed matrix", () => {
    const renderer = mount();
    renderer.draw(
      makeSnapshot([{ index: 7, x: 3, z: -2, meshKind: lane }], {
        tick: 1,
        alpha: 0,
        player: { index: 7 },
      }),
      1 / 60,
      null,
    );
    const body = laneMeshes(seen.scene!, lane)[0]!;
    renderer.dispose();
    const m = body.instanceMatrix.array;
    expect(m[0]).toBe(0);
    expect(m[12]).toBeCloseTo(3);
    expect(m[14]).toBeCloseTo(-2);
  });

  it("draws the lane at zero size from the first frame while its class model is still loading", () => {
    actors.ready = false;
    actors.awaiting = true;
    const meshes = draw();
    expect(actors.drawn).toEqual([]);
    const m = meshes[0]!.instanceMatrix.array;
    for (const k of [0, 1, 2, 4, 5, 6, 8, 9, 10]) expect(m[k]).toBe(0);
    expect(m[15]).toBe(1);
  });

  it("draws the instanced player as before when no model has loaded and none is loading (the fallback)", () => {
    actors.ready = false;
    const meshes = draw();
    expect(actors.drawn).toEqual([]);
    expect(meshes[0]!.count).toBe(1);
    expect(meshes[0]!.visible).toBe(true);
  });
});

describe("the boss lane while its model loads — 23 §8", () => {
  const drawBoss = (): InstancedMesh => {
    const renderer = mount();
    renderer.draw(
      makeSnapshot(
        [
          { index: 7, x: 0, z: 0, meshKind: MESH_KIND.PLAYER },
          { index: 9, x: 3, z: -2, meshKind: MESH_KIND.BOSS },
        ],
        { tick: 1, alpha: 0, player: { index: 7 } },
      ),
      1 / 60,
      null,
    );
    const body = laneMeshes(seen.scene!, MESH_KIND.BOSS)[0]!;
    renderer.dispose();
    return body;
  };

  it("draws the placeholder at zero size, keeping the row's position, while the model loads", () => {
    actors.bossAwaiting = true;
    const m = drawBoss().instanceMatrix.array;
    for (const k of [0, 1, 2, 4, 5, 6, 8, 9, 10]) expect(m[k]).toBe(0);
    expect(m[12]).toBeCloseTo(3);
    expect(m[14]).toBeCloseTo(-2);
  });

  it("draws the placeholder as before once the load has settled without a model (the fallback)", () => {
    actors.bossAwaiting = false;
    const m = drawBoss().instanceMatrix.array;
    expect(Math.abs(m[0]!)).toBeGreaterThan(0);
  });
});

describe("the renderer's count of demons drawn at their own size — 23 §8, 09 §11.9", () => {
  const drawnDemons = (): number => {
    const renderer = mount();
    renderer.draw(
      makeSnapshot(
        [
          { index: 7, x: 0, z: 0, meshKind: MESH_KIND.PLAYER },
          { index: 9, x: 3, z: -2, meshKind: MESH_KIND.BOSS },
          { index: 11, x: 1, z: 1, meshKind: MESH_KIND.UNSPECIFIED_OR_PROJECTILE },
        ],
        { tick: 1, alpha: 0, player: { index: 7 } },
      ),
      1 / 60,
      null,
    );
    const count = renderer.stats!.enemiesDrawn;
    renderer.dispose();
    return count;
  };

  it("counts an enemy-class row drawn at its own size, and no player or projectile row", () => {
    actors.bossAwaiting = false;
    expect(drawnDemons()).toBe(1);
  });

  it("leaves out a lane held at zero size while its model loads", () => {
    actors.bossAwaiting = true;
    expect(drawnDemons()).toBe(0);
  });
});

describe("the player model's facing cue from a cast — R-27.20", () => {
  const ENEMY = 3;
  const snap = (tick: number): ReturnType<typeof makeSnapshot> =>
    makeSnapshot(
      [
        { index: 7, x: 0, z: 0, meshKind: MESH_KIND.PLAYER },
        { index: ENEMY, x: 4, z: 4, meshKind: MESH_KIND.ENEMY_BASIC },
      ],
      { tick, alpha: 1, player: { index: 7, rotY: 0.25 } },
    );
  const cast = (skillId: string, targetHandle: number): [string, number | undefined] => {
    const renderer = mount();
    renderer.draw(snap(1), 1 / 60, null);
    renderer.skillCast?.({ skillId, x: 0, y: 0, z: 0, targetHandle });
    renderer.dispose();
    expect(actors.cued).toHaveLength(1);
    return actors.cued.pop()!;
  };

  it("R-27.20: a cast at a drawn target hands the model the yaw toward it", () => {
    expect(cast("cinder_bolt", allocHandle(ENEMY, 0))[1]).toBeCloseTo(Math.PI / 4, 9);
  });

  it("R-27.20: with no target, a cone fired along the aim hands the aim; a radial cast hands nothing", () => {
    expect(cast("sundering_arc", 0)[1]).toBeCloseTo(0.25, 9);
    expect(cast("flame_nova", 0)[1]).toBeUndefined();
  });

  it("R-27.20, R-28.8: held frames do not step the model, so its facing does not advance", () => {
    const renderer = mount();
    const enemy = allocHandle(ENEMY, 0);
    renderer.draw(snap(1), 1 / 60, null);
    renderer.draw(snap(2), 1 / 60, null);
    expect(actors.drawn).toHaveLength(2);
    renderer.flashHit!(enemy, { amount: 9, wasCrit: true, self: false, evaded: false });
    renderer.impact!({ cause: IMPACT_KIND.DIED, handle: enemy, self: false });
    for (let t = 3; t < 6; t += 1) {
      renderer.draw(snap(t), 1 / 60, null);
      expect(renderer.stats!.heldFrames).toBe(t - 2);
    }
    expect(actors.drawn).toHaveLength(2);
    renderer.dispose();
  });
});
