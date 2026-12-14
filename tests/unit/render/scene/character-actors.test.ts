import { DataTexture, Group } from "three";
import { describe, expect, it, vi } from "vitest";
import { MESH_KIND } from "@/core/contracts";
import {
  CHARACTER_FILES,
  CHARACTER_FILE_OF_MODEL_ID,
  createSnapshotBridge,
  VISUALS,
} from "@/render/scene";
import { createCharacterActors } from "@/render/scene/character-actors";
import type { CharacterModel } from "@/render/scene/character-model";
import { PLAYER_CLIPS, SLOT_COUNT, slotClip, slotIsUpper } from "@/render/scene/player-animation";
import { makeSnapshot } from "./snapshot-fixture";

/** `23` §8, `09` §3.3 path 1, `09` §11.9 (fallback): the in-run player model's state machine. */

interface Fake extends CharacterModel {
  weights: Float64Array;
  times: Float64Array;
  warp: { pelvis: number; spine: number[] };
  updates: number;
  disposed: boolean;
}

function fakeModel(withRig = true): Fake {
  const model: Fake = {
    root: new Group(),
    clips: [...PLAYER_CLIPS],
    current: "",
    clipSeconds: new Map(PLAYER_CLIPS.map((c) => [c, c === "hit" ? 0.3 : 1])),
    weights: new Float64Array(SLOT_COUNT),
    times: new Float64Array(SLOT_COUNT),
    warp: { pelvis: 0, spine: [] },
    updates: 0,
    disposed: false,
    play() {},
    update() {
      model.updates += 1;
    },
    dispose() {
      model.disposed = true;
    },
  };
  if (!withRig) return model;
  return Object.assign(model, {
    rig: {
      pose(weights: ArrayLike<number>, times: ArrayLike<number>) {
        model.weights.set(weights);
        model.times.set(times);
      },
      warp(pelvis: number, spine: ArrayLike<number>) {
        model.warp = { pelvis, spine: [...Array.from(spine)] };
      },
    },
  });
}

/** The summed weight of the slots playing `clip` (upper and lower body together, or one). */
function weightOf(model: Fake, clip: string, part: "lower" | "upper" | "both" = "both"): number {
  let total = 0;
  for (let i = 0; i < SLOT_COUNT; i += 1) {
    if (slotClip(i) !== clip) continue;
    if (part === "both" || (part === "upper") === slotIsUpper(i)) total += model.weights[i]!;
  }
  return total;
}

const slotClipIndex = (clip: string): number =>
  Array.from({ length: SLOT_COUNT }, (_, i) => slotClip(i)).indexOf(clip);

const GRADIENT = new DataTexture(new Uint8Array(3), 3, 1);
const FRAME = 1 / 60;
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe("D-704: the class models' load", () => {
  it("settles once every class file has loaded or failed", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    let finish!: () => void;
    const gate = new Promise<void>((r) => (finish = r));
    const files: string[] = [];
    const actors = createCharacterActors("/", GRADIENT, async (file) => {
      files.push(file);
      await gate;
      if (file === CHARACTER_FILES[MESH_KIND.PLAYER]) throw new Error("404");
      return fakeModel();
    });
    let settled = false;
    void actors.loaded.then(() => (settled = true));
    await Promise.resolve();
    expect(settled).toBe(false);
    finish();
    await actors.loaded;
    expect(new Set(files)).toEqual(new Set(Object.values(CHARACTER_FILES)));
    actors.dispose();
    warn.mockRestore();
  });
});

describe("character files — 09 §15.5", () => {
  it("maps every player lane to one class model and every creature id to the same class", () => {
    const playerLanes = VISUALS.filter((v) => v.cls === "player").map((v) => v.meshKind);
    expect(Object.keys(CHARACTER_FILES).map(Number).sort()).toEqual([...playerLanes].sort());
    expect(CHARACTER_FILES[MESH_KIND.PLAYER]).toBe("mage");
    expect(CHARACTER_FILES[MESH_KIND.PLAYER_AQUAFIN]).toBe("archer");
    expect(CHARACTER_FILES[MESH_KIND.PLAYER_THORNBACK]).toBe("warrior");
    expect(new Set(Object.values(CHARACTER_FILE_OF_MODEL_ID))).toEqual(
      new Set(Object.values(CHARACTER_FILES)),
    );
  });
});

describe("createCharacterActors — 23 §8", () => {
  it("draws nothing, and says so, with no host to load from (the lane keeps its fallback, 09 §11.9)", () => {
    const loader = vi.fn();
    const actors = createCharacterActors(null, GRADIENT, loader);
    expect(loader).not.toHaveBeenCalled();
    expect(actors.update(MESH_KIND.PLAYER, 0, 0, 0, 0, FRAME)).toBe(false);
    expect(actors.root.visible).toBe(false);
  });

  it("keeps the fallback when a model fails to load, and loads each class once", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const loader = vi.fn(() => Promise.reject(new Error("404")));
    const actors = createCharacterActors("/", GRADIENT, loader);
    await settle();
    expect(loader).toHaveBeenCalledTimes(3);
    expect(actors.update(MESH_KIND.PLAYER, 0, 0, 0, 0, FRAME)).toBe(false);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("poses the model: idle standing, the jog walking, an attack layer after a cast cue, a hit layer after a hit", async () => {
    const models = new Map<string, Fake>();
    const actors = createCharacterActors("/", GRADIENT, (file) => {
      const m = fakeModel();
      models.set(file, m);
      return Promise.resolve(m);
    });
    await settle();
    const mage = models.get("mage")!;
    // A standing player: drawn, placed, facing its yaw, idle.
    expect(actors.update(MESH_KIND.PLAYER, 2, 0, 3, 1.5, FRAME)).toBe(true);
    expect(mage.root.position.toArray()).toEqual([2, 0, 3]);
    expect(mage.root.rotation.y).toBe(1.5);
    expect(weightOf(mage, "idle", "lower")).toBe(1);
    // Walking 0.1 m a frame (6 m/s) along the facing: the jog, hips square.
    for (let i = 1; i <= 60; i += 1)
      actors.update(
        MESH_KIND.PLAYER,
        2 + 0.1 * Math.sin(1.5) * i,
        0,
        3 + 0.1 * Math.cos(1.5) * i,
        1.5,
        FRAME,
      );
    expect(weightOf(mage, "move", "lower")).toBeGreaterThan(0.99);
    expect(Math.abs(mage.warp.pelvis)).toBeLessThan(0.02);
    // A cast cue plays the skill's clip over the upper body; the legs keep the jog (R-3.13).
    actors.cueSkill("cinder_bolt");
    actors.update(MESH_KIND.PLAYER, 5, 0, 3.2, 1.5, FRAME);
    for (let i = 0; i < 10; i += 1)
      actors.update(MESH_KIND.PLAYER, 5 + i * 0.01, 0, 3.2, 1.5, FRAME);
    expect(weightOf(mage, "attack", "upper")).toBeGreaterThan(0.3);
    expect(weightOf(mage, "attack", "lower")).toBe(0);
    actors.cueSkill("flame_nova");
    for (let i = 0; i < 20; i += 1) actors.update(MESH_KIND.PLAYER, 5, 0, 3.2, 1.5, FRAME);
    expect(weightOf(mage, "cast", "upper")).toBeGreaterThan(0.3);
    actors.cueHit();
    for (let i = 0; i < 5; i += 1) actors.update(MESH_KIND.PLAYER, 5, 0, 3.2, 1.5, FRAME);
    expect(weightOf(mage, "hit", "upper")).toBeGreaterThan(0.3);
    expect(weightOf(mage, "hit", "lower")).toBe(0);
    expect(mage.updates).toBeGreaterThan(90);
    // A teleport is not a walk: standing at the new place plays idle again.
    for (let i = 0; i < 180; i += 1) actors.update(MESH_KIND.PLAYER, 80, 0, 80, 0, FRAME);
    expect(weightOf(mage, "idle", "lower")).toBeGreaterThan(0.99);
  });

  it("warps: strafing turns the hips and counter-turns the spine, backpedalling plays the gait backwards, and awaiting is true only while loading", async () => {
    const models = new Map<string, Fake>();
    let finish: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (finish = resolve));
    const actors = createCharacterActors("/", GRADIENT, async (file) => {
      await gate;
      const m = fakeModel();
      models.set(file, m);
      return m;
    });
    // Loading: the lane's instanced copy is held back, not shown (23 §8).
    expect(actors.awaiting(MESH_KIND.PLAYER)).toBe(true);
    expect(actors.awaiting(MESH_KIND.ENEMY_BASIC)).toBe(false);
    finish();
    await settle();
    expect(actors.awaiting(MESH_KIND.PLAYER)).toBe(false);
    const mage = models.get("mage")!;
    // Attacking along +Z holds the facing there (R-27.20): +X is a strafe to the right, -Z a
    // backpedal.
    const step = (x: number, z: number): void => {
      actors.cueSkill("cinder_bolt", 0);
      actors.update(MESH_KIND.PLAYER, x, 0, z, 0, FRAME);
    };
    step(0, 0);
    for (let i = 1; i <= 90; i += 1) step(i * 0.1, 0);
    expect(mage.root.rotation.y).toBeCloseTo(0, 6);
    expect(mage.warp.pelvis).toBeGreaterThan(1.2);
    expect(mage.warp.pelvis + mage.warp.spine.reduce((a, b) => a + b, 0)).toBeCloseTo(0, 9);
    const before = mage.times[slotClipIndex("move")]!;
    for (let i = 1; i <= 120; i += 1) step(9, -i * 0.1);
    expect(Math.abs(mage.warp.pelvis)).toBeLessThan(0.15);
    const t0 = mage.times[slotClipIndex("move")]!;
    step(9, -12.1);
    const t1 = mage.times[slotClipIndex("move")]!;
    expect(t1 < t0 || t0 - t1 < -0.5).toBe(true); // the jog's time ran down (or wrapped)
    expect(before).toBeGreaterThanOrEqual(0);
  });

  it("R-27.20: with no cast the model is drawn facing its heading, not the aim it is handed", async () => {
    const models = new Map<string, Fake>();
    const actors = createCharacterActors("/", GRADIENT, (file) => {
      const m = fakeModel();
      models.set(file, m);
      return Promise.resolve(m);
    });
    await settle();
    const mage = models.get("mage")!;
    for (let i = 0; i <= 90; i += 1) actors.update(MESH_KIND.PLAYER, i * 0.1, 0, 0, 0, FRAME);
    expect(mage.root.rotation.y).toBeCloseTo(Math.PI / 2, 3);
    // A cast at a target behind turns the drawn model to it.
    actors.cueSkill("cinder_bolt", Math.PI);
    for (let i = 0; i < 20; i += 1) actors.update(MESH_KIND.PLAYER, 9, 0, 0, 0, FRAME);
    expect(Math.abs(Math.cos(mage.root.rotation.y) + 1)).toBeLessThan(1e-3);
  });

  it("jumps from the snapshot's grounded flag, and plays the death clip after a death cue", async () => {
    const models = new Map<string, Fake>();
    const actors = createCharacterActors("/", GRADIENT, (file) => {
      const m = fakeModel();
      models.set(file, m);
      return Promise.resolve(m);
    });
    await settle();
    const warrior = models.get("warrior")!;
    for (let i = 0; i < 30; i += 1)
      actors.update(MESH_KIND.PLAYER_THORNBACK, 0, 0, 0, 0, FRAME, true);
    for (let i = 0; i < 20; i += 1)
      actors.update(MESH_KIND.PLAYER_THORNBACK, 0, 0.15 * i, 0, 0, FRAME, false);
    expect(weightOf(warrior, "jump_start") + weightOf(warrior, "jump_loop")).toBeGreaterThan(0.9);
    // A dash is a roll.
    for (let i = 0; i < 20; i += 1)
      actors.update(MESH_KIND.PLAYER_THORNBACK, 0, 0, 0, 0, FRAME, true);
    for (let i = 1; i <= 8; i += 1)
      actors.update(MESH_KIND.PLAYER_THORNBACK, 0, 0, i * 0.66, 0, FRAME, true);
    expect(weightOf(warrior, "roll")).toBeGreaterThan(0.5);
    actors.cueDeath();
    for (let i = 0; i < 40; i += 1)
      actors.update(MESH_KIND.PLAYER_THORNBACK, 5.3, 0, 0, 0, FRAME, true);
    expect(weightOf(warrior, "death", "lower")).toBeGreaterThan(0.99);
  });

  it("keeps the fallback for a model that carries no player clips (09 §11.9)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const actors = createCharacterActors("/", GRADIENT, () => Promise.resolve(fakeModel(false)));
    await settle();
    expect(actors.update(MESH_KIND.PLAYER, 0, 0, 0, 0, FRAME)).toBe(false);
    expect(actors.awaiting(MESH_KIND.PLAYER)).toBe(false);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("keeps awaiting false after a failed load, so the procedural model is the fallback (09 §11.9)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const actors = createCharacterActors("/", GRADIENT, () => Promise.reject(new Error("404")));
    expect(actors.awaiting(MESH_KIND.PLAYER)).toBe(true);
    await settle();
    expect(actors.awaiting(MESH_KIND.PLAYER)).toBe(false);
    warn.mockRestore();
  });

  it("switches model with the lane, and a lane with no model is not drawn", async () => {
    const models = new Map<string, Fake>();
    const actors = createCharacterActors("/", GRADIENT, (file) => {
      const m = fakeModel();
      models.set(file, m);
      return Promise.resolve(m);
    });
    await settle();
    expect(actors.update(MESH_KIND.PLAYER_AQUAFIN, 0, 0, 0, 0, FRAME)).toBe(true);
    expect(models.get("archer")!.root.parent).toBe(actors.root);
    expect(actors.update(MESH_KIND.PLAYER_THORNBACK, 0, 0, 0, 0, FRAME)).toBe(true);
    expect(models.get("archer")!.root.parent).toBeNull();
    expect(models.get("warrior")!.root.parent).toBe(actors.root);
    expect(actors.update(MESH_KIND.ENEMY_BASIC, 0, 0, 0, 0, FRAME)).toBe(false);
    expect(actors.root.visible).toBe(false);
  });

  it("disposes every model, including one that finishes loading after disposal", async () => {
    const models: Fake[] = [];
    let release: () => void = () => undefined;
    const late = new Promise<void>((resolve) => (release = resolve));
    const actors = createCharacterActors("/", GRADIENT, async (file) => {
      const m = fakeModel();
      models.push(m);
      if (file === "warrior") await late;
      return m;
    });
    await settle();
    actors.dispose();
    release();
    await settle();
    expect(models).toHaveLength(3);
    expect(models.every((m) => m.disposed)).toBe(true);
  });
});

describe("the bridge reports the player's lane — 23 §8", () => {
  it("names the lane the player row was drawn in", () => {
    const bridge = createSnapshotBridge();
    bridge.update(
      makeSnapshot([{ index: 7, x: 1, z: 2, meshKind: MESH_KIND.PLAYER_THORNBACK }], {
        tick: 1,
        alpha: 0,
        player: { index: 7 },
      }),
    );
    expect(bridge.player.lane).toBe(MESH_KIND.PLAYER_THORNBACK);
  });
});
