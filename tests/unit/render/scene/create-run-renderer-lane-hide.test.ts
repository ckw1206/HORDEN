import { Group, type Camera, type InstancedMesh, type Scene } from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MESH_KIND } from "@/core/contracts";
import { VISUALS, createRunRenderer, type RunRenderer } from "@/render/scene";
import { fake2dContext } from "./fake-2d-context";
import { makeSnapshot } from "./snapshot-fixture";

/** `23` §8, `09` §11.9: while a class model is drawn, its lane's instanced copy of the player is not. */

const seen = vi.hoisted(() => ({ scene: null as null | Scene, camera: null as null | Camera }));
const actors = vi.hoisted(() => ({ ready: true, drawn: [] as number[] }));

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
      update(lane: number): boolean {
        actors.drawn.push(lane);
        return true;
      },
      cueHit(): void {},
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
  actors.drawn.length = 0;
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

  it("hides every instanced mesh of the lane (body, hull and coarse) and still draws other lanes", () => {
    const meshes = draw();
    expect(actors.drawn).toEqual([lane]);
    expect(meshes.length).toBeGreaterThanOrEqual(2);
    for (const m of meshes) {
      expect(m.count).toBe(0);
      expect(m.visible).toBe(false);
    }
  });

  it("draws the instanced player as before when no model has loaded (the fallback)", () => {
    actors.ready = false;
    const meshes = draw();
    expect(actors.drawn).toEqual([]);
    expect(meshes[0]!.count).toBe(1);
    expect(meshes[0]!.visible).toBe(true);
  });
});
