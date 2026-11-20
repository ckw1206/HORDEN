/**
 * The grounding and impact layer through `createRunRenderer` (`R-28`), with the WebGL renderer
 * replaced by a recording stub as in `create-run-renderer-draw.test.ts`: shadows are drawn
 * (R-28.1), a death plays a ghost and a puff (R-28.2, R-28.3), the shake moves the camera and
 * is off under reduced motion (R-28.4), a critical kill holds the picture (R-28.8), and the
 * whole frame still allocates nothing.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { InstancedMesh, type Camera, type Scene } from "three";
import { allocHandle } from "@/core/ecs";
import {
  IMPACT_KIND,
  MESH_KIND,
  SHADOW_LIFT_M,
  VISUALS,
  createRunRenderer,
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

const BASIC = MESH_KIND.ENEMY_BASIC;
const FRAME = 1 / 60;

/** The body mesh of lane `lane`: actor meshes are added in lane order, body then hull then coarse. */
function laneBody(scene: Scene, lane: number): InstancedMesh {
  const actors = scene.children[1]!.children as InstancedMesh[];
  let cursor = 0;
  for (let i = 0; i < lane; i += 1) {
    cursor += 1;
    if (VISUALS[i]!.recipe.outline !== "none") cursor += 1;
    if (VISUALS[i]!.hasLod) cursor += 1;
  }
  return actors[cursor]!;
}

/** The shadow mesh: the last child of the scene. */
function shadowMesh(scene: Scene): InstancedMesh {
  return scene.children[scene.children.length - 1] as InstancedMesh;
}

const handleOf = (index: number): number => allocHandle(index, 0);

const row = (index: number, x: number): RowSpec => ({ index, x, z: 0, meshKind: BASIC });

beforeEach(() => {
  seen.scene = null;
  seen.camera = null;
});

describe("R-28.1 the shadow mesh draws", () => {
  it("R-28.1: one instanced draw call lies under the player and every enemy, depth writes off", () => {
    const renderer = mount();
    renderer.draw(
      makeSnapshot([row(1, 3), row(2, 6)], { tick: 1, alpha: 0, player: { index: 9, y: 1.5 } }),
      FRAME,
      null,
    );
    const mesh = shadowMesh(seen.scene!);
    expect(mesh.isInstancedMesh).toBe(true);
    expect(mesh.visible).toBe(true);
    expect(mesh.count).toBe(3);
    expect((mesh.material as { depthWrite: boolean }).depthWrite).toBe(false);
    expect((mesh.material as { transparent: boolean }).transparent).toBe(true);
    // The disc under the first enemy lies on the ground at its feet.
    const m = mesh.instanceMatrix.array;
    expect(m[12]).toBeCloseTo(3, 4);
    expect(m[13]).toBeCloseTo(SHADOW_LIFT_M, 4);
    expect(renderer.stats!.shadows).toBe(3);
    renderer.dispose();
  });

  it("R-28.1: no disc without a row to stand under", () => {
    const renderer = mount();
    renderer.draw(makeSnapshot([], { tick: 1, alpha: 0 }), FRAME, null);
    expect(renderer.stats!.shadows).toBe(1); // the player
    expect(shadowMesh(seen.scene!).count).toBe(1);
    renderer.dispose();
  });
});

describe("R-28.2, R-28.3 a death plays out", () => {
  it("R-28.2: a killed enemy is drawn as a ghost after it leaves the snapshot, then is gone", () => {
    const renderer = mount();
    const both = makeSnapshot([row(1, 3), row(2, 6)], { tick: 1, alpha: 0 });
    renderer.draw(both, FRAME, null);
    const lane = laneBody(seen.scene!, BASIC);
    expect(lane.count).toBe(2);
    renderer.impact!({ cause: IMPACT_KIND.DIED, handle: handleOf(1), self: false });
    expect(renderer.stats!.ghostsSpawned).toBe(1);
    // The enemy is gone from the next snapshot; its ghost keeps the lane at two rows.
    renderer.draw(makeSnapshot([row(2, 6)], { tick: 2, alpha: 0 }), FRAME, null);
    expect(lane.count).toBe(2);
    expect(renderer.stats!.ghosts).toBe(1);
    // After DEATH_GHOST_S of frames the ghost has gone.
    for (let i = 0; i < 30; i += 1) {
      renderer.draw(makeSnapshot([row(2, 6)], { tick: 3 + i, alpha: 0 }), FRAME, null);
    }
    expect(lane.count).toBe(1);
    expect(renderer.stats!.ghosts).toBe(0);
    renderer.dispose();
  });

  it("R-28.3: the death starts one puff; an undrawn handle and the player's own death start none", () => {
    const renderer = mount();
    renderer.draw(makeSnapshot([row(1, 3)], { tick: 1, alpha: 0 }), FRAME, null);
    renderer.impact!({ cause: IMPACT_KIND.DIED, handle: handleOf(77), self: false });
    renderer.impact!({ cause: IMPACT_KIND.DIED, handle: handleOf(9999), self: true });
    expect(renderer.stats!.puffs).toBe(0);
    expect(renderer.stats!.ghostsSpawned).toBe(0);
    renderer.impact!({ cause: IMPACT_KIND.DIED, handle: handleOf(1), self: false });
    expect(renderer.stats!.puffs).toBe(1);
    expect(renderer.stats!.ghostsSpawned).toBe(1);
    renderer.dispose();
  });
});

describe("R-28.4 shake", () => {
  /** The camera's position after the same four frames, with `cue` applied before the last. */
  function cameraAfter(cue: (r: RunRenderer) => void, reduced: boolean): number[] {
    const renderer = mount();
    renderer.setReducedMotion!(reduced);
    const snap = (tick: number) => makeSnapshot([row(1, 3)], { tick, alpha: 0 });
    for (let t = 1; t <= 3; t += 1) renderer.draw(snap(t), FRAME, null);
    cue(renderer);
    renderer.draw(snap(4), FRAME, null);
    renderer.draw(snap(5), FRAME, null);
    const p = seen.camera!.position;
    renderer.dispose();
    return [p.x, p.y, p.z];
  }
  const ultimate = (r: RunRenderer): void => {
    r.impact!({ cause: IMPACT_KIND.ULTIMATE, handle: handleOf(9999), self: true });
  };

  it("R-28.4: an ultimate moves the camera, within the shake budget", () => {
    const still = cameraAfter(() => undefined, false);
    const shaken = cameraAfter(ultimate, false);
    const d = Math.hypot(shaken[0]! - still[0]!, shaken[1]! - still[1]!, shaken[2]! - still[2]!);
    expect(d).toBeGreaterThan(1e-4);
    expect(d).toBeLessThanOrEqual(0.36); // R-4.5 SHAKE_MAX_AMPLITUDE_M
  });

  it("R-4.5, R-28.4: reduced motion leaves the camera exactly where it was", () => {
    const still = cameraAfter(() => undefined, true);
    const shaken = cameraAfter(ultimate, true);
    expect(shaken).toEqual(still);
  });

  const LOOK = { shakeIntensity: 1, bloom: true, damageNumbers: true, cameraDistance: 1 };

  it("R-28.4, R-28.15: the player being hurt shakes, and shake intensity off turns it off", () => {
    const hurt = (r: RunRenderer): void => {
      r.flashHit!(handleOf(9999), { amount: 30, wasCrit: false, self: true, evaded: false });
    };
    const still = cameraAfter(() => undefined, false);
    const shaken = cameraAfter(hurt, false);
    expect(shaken).not.toEqual(still);
    const off = cameraAfter((r) => {
      r.setLook!({ ...LOOK, shakeIntensity: 0 });
      hurt(r);
    }, false);
    expect(off).toEqual(still);
  });
});

describe("R-28.8 hit pause", () => {
  /** The x of the lane's first row, as drawn. */
  const firstX = (scene: Scene): number => laneBody(scene, BASIC).instanceMatrix.array[12]!;

  it("R-28.8: a critical kill holds the drawn rows still while the sim moves on, then releases them", () => {
    const renderer = mount();
    const at = (tick: number, x: number): ReturnType<typeof makeSnapshot> =>
      makeSnapshot([row(1, 3), row(2, x)], { tick, alpha: 1 });
    renderer.draw(at(1, 10), FRAME, null);
    renderer.draw(at(2, 11), FRAME, null);
    const before = firstX(seen.scene!);
    expect(before).toBeCloseTo(3, 4);
    // Enemy 2 is killed by a critical hit.
    renderer.flashHit!(handleOf(2), { amount: 9, wasCrit: true, self: false, evaded: false });
    renderer.impact!({ cause: IMPACT_KIND.DIED, handle: handleOf(2), self: false });
    // Enemy 1 walks on in the sim; the picture holds it where it was.
    const rowsOf = (x: number, tick: number) => makeSnapshot([row(1, x)], { tick, alpha: 1 });
    renderer.draw(rowsOf(4, 3), FRAME, null);
    expect(renderer.stats!.heldFrames).toBe(1);
    expect(firstX(seen.scene!)).toBeCloseTo(before, 4);
    // The pause ends; the picture catches up to the sim.
    for (let t = 4; t < 14; t += 1) renderer.draw(rowsOf(4 + (t - 3), t), FRAME, null);
    expect(renderer.stats!.heldFrames).toBeLessThan(8);
    expect(firstX(seen.scene!)).toBeGreaterThan(before + 0.5);
    renderer.dispose();
  });

  it("R-28.8: a death that no critical hit caused does not pause the picture", () => {
    const renderer = mount();
    renderer.draw(makeSnapshot([row(1, 3), row(2, 9)], { tick: 1, alpha: 0 }), FRAME, null);
    renderer.impact!({ cause: IMPACT_KIND.DIED, handle: handleOf(2), self: false });
    renderer.draw(makeSnapshot([row(1, 4)], { tick: 2, alpha: 1 }), FRAME, null);
    expect(renderer.stats!.heldFrames).toBe(0);
    renderer.dispose();
  });

  it("R-28.8: a boss defeat holds the picture, and reduced motion does not", () => {
    for (const reduced of [false, true]) {
      const renderer = mount();
      renderer.setReducedMotion!(reduced);
      renderer.draw(makeSnapshot([row(1, 3)], { tick: 1, alpha: 0 }), FRAME, null);
      renderer.impact!({ cause: IMPACT_KIND.BOSS_DEFEATED, handle: handleOf(1), self: false });
      renderer.draw(makeSnapshot([row(1, 4)], { tick: 2, alpha: 1 }), FRAME, null);
      expect(renderer.stats!.heldFrames).toBe(reduced ? 0 : 1);
      renderer.dispose();
    }
  });
});

describe("AGENTS §4: the layer allocates nothing per frame", () => {
  it("allocates less than a row's worth of bytes a frame with ghosts, shadows and shake live", () => {
    const renderer = mount();
    const rows: RowSpec[] = [];
    for (let i = 1; i <= 120; i += 1)
      rows.push({ index: i, x: (i % 20) - 10, z: Math.floor(i / 20), meshKind: BASIC });
    renderer.draw(makeSnapshot(rows, { tick: 1, alpha: 0 }), FRAME, null);
    // Built outside the measured call: the fixture itself allocates.
    const fixed = makeSnapshot(rows, { tick: 2, alpha: 0.5 });
    const measured = (): void => {
      renderer.impact!({ cause: IMPACT_KIND.ULTIMATE, handle: handleOf(9999), self: true });
      renderer.draw(fixed, FRAME, null);
    };
    expect(minAllocatedBytesPerCall(measured, 200)).toBeLessThan(2048);
    renderer.dispose();
  });
});

describe("look-and-feel settings through setLook (R-28.15, R-4.14)", () => {
  const LOOK = { shakeIntensity: 1, bloom: true, damageNumbers: true, cameraDistance: 1 };
  const hurt = (r: RunRenderer): void => {
    r.flashHit!(handleOf(9999), { amount: 30, wasCrit: false, self: true, evaded: false });
  };
  /** Distance the camera moved when the player was hurt, at shake intensity `shakeIntensity`. */
  function shakeMetres(shakeIntensity: number): number {
    const move = (cue: boolean): number[] => {
      const renderer = mount();
      renderer.setLook!({ ...LOOK, shakeIntensity });
      const snap = (tick: number) => makeSnapshot([row(1, 3)], { tick, alpha: 0 });
      for (let t = 1; t <= 3; t += 1) renderer.draw(snap(t), FRAME, null);
      if (cue) hurt(renderer);
      renderer.draw(snap(4), FRAME, null);
      renderer.draw(snap(5), FRAME, null);
      const p = seen.camera!.position;
      renderer.dispose();
      return [p.x, p.y, p.z];
    };
    const still = move(false);
    const shaken = move(true);
    return Math.hypot(shaken[0]! - still[0]!, shaken[1]! - still[1]!, shaken[2]! - still[2]!);
  }

  it("R-28.15: low shake moves the camera less than normal, and off not at all", () => {
    const normal = shakeMetres(1);
    const low = shakeMetres(0.5);
    expect(normal).toBeGreaterThan(1e-4);
    expect(low).toBeGreaterThan(0);
    expect(low).toBeLessThan(normal);
    expect(shakeMetres(0)).toBe(0);
  });

  it("R-4.14: the camera distance setting moves the eye to its multiple of the base distance", () => {
    const eyeAt = (cameraDistance: number): number => {
      const renderer = mount();
      renderer.setLook!({ ...LOOK, cameraDistance });
      const snap = (tick: number) => makeSnapshot([row(1, 3)], { tick, alpha: 0 });
      for (let t = 1; t <= 6; t += 1) renderer.draw(snap(t), FRAME, null);
      const d = renderer.stats!.eyeDistance;
      renderer.dispose();
      return d;
    };
    const base = eyeAt(1);
    expect(eyeAt(0.8)).toBeCloseTo(base * 0.8, 3);
    expect(eyeAt(1.25)).toBeCloseTo(base * 1.25, 3);
  });
});

describe("R-28.8 a held frame redraws the loot as it was", () => {
  const EPIC = MESH_KIND.LOOT_GEAR_EPIC;
  /** Every loot-lane body matrix and every additive loot set, as drawn. */
  const lootDraw = (scene: Scene): number[] => {
    const out: number[] = [];
    const m = laneBody(scene, EPIC);
    out.push(m.count, ...Array.from(m.instanceMatrix.array.subarray(0, m.count * 16)));
    scene.traverse((node) => {
      const mesh = node as InstancedMesh;
      if (mesh.isInstancedMesh !== true || !mesh.visible) return;
      const mat = mesh.material as { blending?: number };
      if (mat.blending !== 2) return; // AdditiveBlending: the loot beams, rings and sparkles
      out.push(mesh.count, ...Array.from(mesh.instanceMatrix.array.subarray(0, mesh.count * 16)));
    });
    return out;
  };

  it("R-28.8: across consecutive held frames the loot rows and beams do not move or grow", () => {
    const renderer = mount();
    const loot: RowSpec = { index: 5, x: 2, z: 1, meshKind: EPIC };
    const at = (tick: number, rows: RowSpec[]): ReturnType<typeof makeSnapshot> =>
      makeSnapshot(rows, { tick, alpha: 1 });
    renderer.draw(at(1, [loot, row(2, 6)]), FRAME, null);
    renderer.draw(at(2, [loot, row(2, 6)]), FRAME, null);
    const before = lootDraw(seen.scene!);
    renderer.flashHit!(handleOf(2), { amount: 9, wasCrit: true, self: false, evaded: false });
    renderer.impact!({ cause: IMPACT_KIND.DIED, handle: handleOf(2), self: false });
    for (let t = 3; t < 6; t += 1) {
      renderer.draw(at(t, [loot]), FRAME, null);
      expect(renderer.stats!.heldFrames).toBe(t - 2);
      expect(lootDraw(seen.scene!)).toEqual(before);
    }
    renderer.dispose();
  });
});
