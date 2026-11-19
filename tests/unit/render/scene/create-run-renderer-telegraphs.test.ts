/**
 * The run renderer with attacks in their wind-up and statuses on the horde (`R-30.2`, `R-30.7`):
 * the telegraph decals and the status sprites reach the scene, and a frame that draws them still
 * allocates next to nothing (`AGENTS.md` §4). Its own file, so the optimising compiler sees only
 * this frame path (the count is the interpreter's boxing until it has run).
 */
import { describe, expect, it, vi } from "vitest";
import type { Camera, InstancedMesh, Scene } from "three";
import { VISUALS, createRunRenderer, type RunRenderer } from "@/render/scene";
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

describe("createRunRenderer — telegraphs and statuses (R-30)", () => {
  it("draws telegraphs and statuses and still allocates next to nothing (R-30.2, R-30.7)", () => {
    const renderer = mount();
    const rowSet = rows(40, NON_PLAYER_LANES);
    const player = { index: 5000 };
    const frames = [
      makeSnapshot(rowSet, { tick: 2, alpha: 0.25, player }),
      makeSnapshot(rowSet, { tick: 3, alpha: 0.75, player }),
    ];
    const attackers = 24;
    const attackRows = new Float32Array(attackers * 8);
    const attackKeys: string[] = [];
    for (let i = 0; i < attackers; i += 1) {
      attackRows.set(
        [i, 0, 40, frames[0]!.entities[i * 7 + 1]!, frames[0]!.entities[i * 7 + 3]!, 0, 3, 0],
        i * 8,
      );
      attackKeys.push("tlg_melee_slam");
    }
    for (const f of frames) Object.assign(f, { attackRows, attackKeys, attackCount: attackers });
    for (let i = 0; i < 100; i += 1) {
      renderer.statusChanged?.({
        handle: frames[0]!.entityHandles[i]!,
        statusKind: "Burn",
        applied: true,
      });
    }
    renderer.draw(frames[0]!, 1 / 60, null);
    const instanced: InstancedMesh[] = [];
    seen.scene!.traverse((o) => {
      if ((o as InstancedMesh).isInstancedMesh === true) instanced.push(o as InstancedMesh);
    });
    const countWith = (name: string, absent?: string): number =>
      instanced
        .filter(
          (m) =>
            m.geometry.getAttribute(name) !== undefined &&
            (absent === undefined || m.geometry.getAttribute(absent) === undefined),
        )
        .reduce((n, m) => n + m.count, 0);
    // The telegraph decals carry `aParams`; the status sprites only `aFx`.
    expect(countWith("aParams")).toBe(attackers);
    expect(countWith("aFx", "aParams")).toBeGreaterThan(0);
    expect(countWith("aFx", "aParams")).toBeLessThanOrEqual(96);

    let n = 0;
    const frame = (): void => {
      n += 1;
      renderer.draw(frames[n % 2]!, 1 / 60, null);
    };
    // The draw is one large function: until the optimising compiler has run it the count is the
    // interpreter's boxing, not the frame's, so the warm-up is long.
    for (let i = 0; i < 3000; i += 1) frame();
    expect(minAllocatedBytesPerCall(frame, 200)).toBeLessThan(MAX_FRAME_BYTES);
    renderer.dispose();
  });
});
