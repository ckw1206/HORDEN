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
import { makeSnapshot } from "./snapshot-fixture";

/** `23` §8, `09` §3.3 path 1, `09` §11.9 (fallback): the in-run player model's state machine. */

interface Fake extends CharacterModel {
  played: string[];
  updates: number;
  disposed: boolean;
}

function fakeModel(): Fake {
  const model: Fake = {
    root: new Group(),
    clips: ["idle", "move", "hit"],
    current: "",
    played: [],
    updates: 0,
    disposed: false,
    play(clip) {
      if (clip !== model.current) model.played.push(clip);
      (model as { current: string }).current = clip;
    },
    update() {
      model.updates += 1;
    },
    dispose() {
      model.disposed = true;
    },
  };
  return model;
}

const GRADIENT = new DataTexture(new Uint8Array(3), 3, 1);
const FRAME = 1 / 60;
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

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

  it("poses the model, plays idle standing and move walking, and hit after a cue", async () => {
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
    expect(mage.played).toEqual(["idle"]);
    // Walking 0.1 m a frame (6 m/s): the move clip.
    for (let i = 1; i <= 30; i += 1) actors.update(MESH_KIND.PLAYER, 2 + i * 0.1, 0, 3, 0, FRAME);
    expect(mage.current).toBe("move");
    // A hit plays the hit clip, then the walk resumes.
    actors.cueHit();
    actors.update(MESH_KIND.PLAYER, 5.5, 0, 3, 0, FRAME);
    expect(mage.current).toBe("hit");
    for (let i = 0; i < 60; i += 1) actors.update(MESH_KIND.PLAYER, 5.5 + i * 0.1, 0, 3, 0, FRAME);
    expect(mage.current).toBe("move");
    expect(mage.updates).toBeGreaterThan(90);
    // A teleport is not a walk: standing at the new place plays idle again.
    for (let i = 0; i < 90; i += 1) actors.update(MESH_KIND.PLAYER, 80, 0, 80, 0, FRAME);
    expect(mage.current).toBe("idle");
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
