import { DataTexture, Group } from "three";
import { describe, expect, it, vi } from "vitest";
import { MESH_KIND } from "@/core/contracts";
import type { EntityHandle } from "@/core/ecs";
import { BOSS_FILES, VISUALS } from "@/render/scene";
import { createBossActors, type BossActors } from "@/render/scene/boss-actors";
import type { CharacterModel } from "@/render/scene/character-model";

/** `23` §8, `23` §10, `09` §3.3 path 1, `09` §11.9 (fallback): the in-run boss models' clip state machine. */

interface Fake extends CharacterModel {
  played: string[];
}

function fakeModel(): Fake {
  const model: Fake = {
    root: new Group(),
    clips: [],
    current: "",
    played: [],
    play(clip) {
      if (clip !== model.current) model.played.push(clip);
      (model as { current: string }).current = clip;
    },
    update() {},
    dispose() {},
  };
  return model;
}

const GRADIENT = new DataTexture(new Uint8Array(3), 3, 1);
const FRAME = 1 / 60;
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

interface Spec {
  x?: number;
  z?: number;
  hp?: number;
  phase?: number;
  tick?: number;
  introTicks?: number;
  telegraph?: [number, number, number, number, number];
  gone?: boolean;
  lane?: number;
  player?: [number, number];
}

/** One boss (handle 7) frame. */
function frame(s: Spec): Parameters<BossActors["update"]>[0] {
  const lane = s.lane ?? MESH_KIND.BOSS;
  return {
    entities: s.gone
      ? new Float32Array(0)
      : Float32Array.from([1, s.x ?? 0, 0, s.z ?? 0, 0.5, lane, 0]),
    entityHandles: s.gone ? new Float64Array(0) : Float64Array.from([7]),
    bosses: s.gone
      ? []
      : [
          {
            handle: 7 as unknown as EntityHandle,
            hp: s.hp ?? 100,
            hpMax: 100,
            phase: s.phase ?? 1,
          },
        ],
    player: {
      handle: 0 as unknown as EntityHandle,
      x: s.player?.[0] ?? 0,
      y: 0,
      z: s.player?.[1] ?? 0,
      rotY: 0,
      grounded: true,
      stunned: false,
    },
    telegraphs: Float32Array.from(s.telegraph ?? [0, 0, 0, 0, 0]),
    telegraphCount: s.telegraph === undefined ? 0 : 1,
    tick: s.tick ?? 0,
    bossIntro: {
      handle: (s.introTicks ? 7 : 0) as unknown as EntityHandle,
      ticksLeft: s.introTicks ?? 0,
      ticksTotal: 100,
    },
  };
}

async function make(): Promise<{ actors: BossActors; models: Map<string, Fake> }> {
  const models = new Map<string, Fake>();
  const actors = createBossActors("/", GRADIENT, (file) => {
    const m = fakeModel();
    models.set(file, m);
    return Promise.resolve(m);
  });
  await settle();
  return { actors, models };
}

function run(actors: BossActors, s: Spec, seconds: number): void {
  for (let i = 0; i < Math.round(seconds / FRAME); i += 1) actors.update(frame(s), FRAME);
}

describe("boss files — 16 §6", () => {
  it("maps each boss lane to its own model file", () => {
    const bossLanes = [MESH_KIND.BOSS, MESH_KIND.BOSS_FINAL];
    expect(Object.keys(BOSS_FILES).map(Number).sort()).toEqual([...bossLanes].sort());
    for (const lane of bossLanes) expect(VISUALS.some((v) => v.meshKind === lane)).toBe(true);
    expect(BOSS_FILES[MESH_KIND.BOSS]).toBe("guardian_rootbeast");
    expect(BOSS_FILES[MESH_KIND.BOSS_FINAL]).toBe("finalboss_rootheart");
  });
});

describe("createBossActors — 23 §8, 23 §10", () => {
  it("loads nothing without a host, and keeps the lane's placeholder when a model fails (09 §11.9)", async () => {
    const none = vi.fn();
    expect(createBossActors(null, GRADIENT, none).ready).toBe(false);
    expect(none).not.toHaveBeenCalled();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const failing = createBossActors("/", GRADIENT, () => Promise.reject(new Error("404")));
    await settle();
    failing.update(frame({}), FRAME);
    expect(failing.drawn(MESH_KIND.BOSS)).toBe(false);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("awaiting is true only while a boss model loads: not with no host, not after a failure", async () => {
    expect(createBossActors(null, GRADIENT, vi.fn()).awaiting(MESH_KIND.BOSS)).toBe(false);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const failing = createBossActors("/", GRADIENT, () => Promise.reject(new Error("404")));
    expect(failing.awaiting(MESH_KIND.BOSS)).toBe(true);
    expect(failing.awaiting(MESH_KIND.PLAYER)).toBe(false);
    await settle();
    expect(failing.awaiting(MESH_KIND.BOSS)).toBe(false);
    warn.mockRestore();
    const { actors } = await make();
    expect(actors.awaiting(MESH_KIND.BOSS)).toBe(false);
  });

  it("faces its heading while walking and the player while standing, never the unwritten row yaw", async () => {
    const { actors, models } = await make();
    const beast = models.get("guardian_rootbeast")!;
    actors.update(frame({ x: 0, z: 0, player: [10, 0] }), FRAME);
    expect(beast.root.rotation.y).toBeCloseTo(Math.PI / 2, 5);
    for (let i = 1; i <= 60; i += 1)
      actors.update(frame({ x: 0, z: -i * 0.1, player: [10, 0] }), FRAME);
    expect(Math.abs(beast.root.rotation.y)).toBeCloseTo(Math.PI, 1);
  });

  it("places the model on its row, hides only that lane's instances, and plays idle then move", async () => {
    const { actors, models } = await make();
    const beast = models.get("guardian_rootbeast")!;
    actors.update(frame({ x: 4, z: 5 }), FRAME);
    expect(actors.drawn(MESH_KIND.BOSS)).toBe(true);
    expect(actors.drawn(MESH_KIND.BOSS_FINAL)).toBe(false);
    expect(beast.root.position.toArray()).toEqual([4, 0, 5]);
    expect(beast.root.rotation.y).not.toBe(0.5);
    expect(beast.current).toBe("idle");
    for (let i = 1; i <= 30; i += 1) actors.update(frame({ x: 4 + i * 0.1, z: 5 }), FRAME);
    expect(beast.current).toBe("move");
    expect(models.get("finalboss_rootheart")!.root.visible).toBe(false);
  });

  it("plays windup while a telegraph near the boss fills, attack after it, and ignores a far one", async () => {
    const { actors, models } = await make();
    const beast = models.get("guardian_rootbeast")!;
    actors.update(frame({}), FRAME);
    actors.update(frame({ tick: 1, telegraph: [2, 2, 5, 0, 30] }), FRAME);
    expect(beast.current).toBe("windup");
    actors.update(frame({ tick: 31 }), FRAME);
    expect(beast.current).toBe("attack");
    run(actors, { tick: 40 }, 1.2);
    expect(beast.current).toBe("idle");
    actors.update(frame({ tick: 41, telegraph: [90, 90, 5, 0, 100] }), FRAME);
    expect(beast.current).toBe("idle");
  });

  it("plays hit on an HP drop (not again inside the cooldown), phase_break on a phase rise and in the intro", async () => {
    const { actors, models } = await make();
    const beast = models.get("guardian_rootbeast")!;
    actors.update(frame({ hp: 100 }), FRAME);
    actors.update(frame({ hp: 90 }), FRAME);
    expect(beast.current).toBe("hit");
    run(actors, { hp: 90 }, 0.7);
    expect(beast.current).toBe("idle");
    actors.update(frame({ hp: 80 }), FRAME);
    expect(beast.current).toBe("idle");
    actors.update(frame({ hp: 70, phase: 2 }), FRAME);
    expect(beast.current).toBe("phase_break");
    const second = await make();
    second.actors.update(frame({ introTicks: 50 }), FRAME);
    expect(second.models.get("guardian_rootbeast")!.current).toBe("phase_break");
  });

  it("plays death where the boss fell when its row leaves nearly dead, then lets the lane go; a healthy boss just vanishes", async () => {
    const { actors, models } = await make();
    const beast = models.get("guardian_rootbeast")!;
    actors.update(frame({ x: 3, z: 3, hp: 5 }), FRAME);
    actors.update(frame({ gone: true }), FRAME);
    expect(beast.current).toBe("death");
    expect(actors.drawn(MESH_KIND.BOSS)).toBe(true);
    expect(beast.root.position.toArray()).toEqual([3, 0, 3]);
    run(actors, { gone: true }, 3.2);
    expect(actors.drawn(MESH_KIND.BOSS)).toBe(false);
    const other = await make();
    other.actors.update(frame({ hp: 80 }), FRAME);
    other.actors.update(frame({ gone: true }), FRAME);
    expect(other.actors.drawn(MESH_KIND.BOSS)).toBe(false);
  });

  it("each boss lane has its own model", async () => {
    const { actors, models } = await make();
    actors.update(frame({ lane: MESH_KIND.BOSS_FINAL }), FRAME);
    expect(actors.drawn(MESH_KIND.BOSS_FINAL)).toBe(true);
    expect(models.get("finalboss_rootheart")!.root.visible).toBe(true);
    expect(models.get("guardian_rootbeast")!.root.visible).toBe(false);
  });
});

describe("createBossActors — lane ownership, overlaps and edge frames", () => {
  /** A frame with several bosses on one lane (handles 7, 8, ...). */
  function many(hps: number[], tick = 0): Parameters<BossActors["update"]>[0] {
    const rows = hps.flatMap((_, i) => [i + 1, i * 3, 0, 0, 0, MESH_KIND.BOSS, 0]);
    return {
      entities: Float32Array.from(rows),
      entityHandles: Float64Array.from(hps.map((_, i) => 7 + i)),
      player: {
        handle: 0 as unknown as EntityHandle,
        x: 0,
        y: 0,
        z: 0,
        rotY: 0,
        grounded: true,
        stunned: false,
      },
      bosses: hps.map((hp, i) => ({
        handle: (7 + i) as unknown as EntityHandle,
        hp,
        hpMax: 100,
        phase: 1,
      })),
      telegraphs: new Float32Array(5),
      telegraphCount: 0,
      tick,
      bossIntro: { handle: 0 as unknown as EntityHandle, ticksLeft: 0, ticksTotal: 0 },
    };
  }

  it("two live bosses on one lane keep the placeholder, and a nearly dead one does not leave a ghost over them", async () => {
    const { actors } = await make();
    actors.update(many([100, 100]), FRAME);
    expect(actors.drawn(MESH_KIND.BOSS)).toBe(false);
    const lone = await make();
    lone.actors.update(many([5]), FRAME);
    expect(lone.actors.drawn(MESH_KIND.BOSS)).toBe(true);
    lone.actors.update(many([5, 100]), FRAME);
    expect(lone.actors.drawn(MESH_KIND.BOSS)).toBe(false);
    lone.actors.update(many([5, 100]), FRAME);
    expect(lone.models.get("guardian_rootbeast")!.played).not.toContain("death");
  });

  it("a kill from above the nearly-dead range still plays death; a boss with no row yet is no ghost", async () => {
    const { actors, models } = await make();
    actors.update(frame({ hp: 40 }), FRAME);
    actors.update(frame({ hp: 20 }), FRAME);
    actors.update(frame({ gone: true }), FRAME);
    expect(models.get("guardian_rootbeast")!.current).toBe("death");
    const bound = await make();
    bound.actors.update(frame({ hp: 5 }), FRAME);
    const noRow = frame({ hp: 5 });
    bound.actors.update(
      { ...noRow, entities: new Float32Array(0), entityHandles: new Float64Array(0) },
      FRAME,
    );
    expect(bound.models.get("guardian_rootbeast")!.played).not.toContain("death");
  });

  it("a new boss in the lane starts from idle; an ended telegraph is not a windup; a zero-length frame moves no clip", async () => {
    const { actors, models } = await make();
    const beast = models.get("guardian_rootbeast")!;
    actors.update(frame({ hp: 50 }), FRAME);
    actors.update(frame({ hp: 40 }), FRAME);
    expect(beast.current).toBe("hit");
    const fresh = { ...many([100], 0), entityHandles: Float64Array.from([9]) };
    fresh.bosses = [{ ...fresh.bosses[0]!, handle: 9 as unknown as EntityHandle }];
    actors.update(fresh, FRAME);
    expect(beast.current).toBe("idle");
    actors.update(frame({ tick: 50, telegraph: [0, 0, 5, 0, 30] }), FRAME);
    expect(beast.current).toBe("idle");
    const before = beast.played.length;
    for (let i = 0; i < 5; i += 1) actors.update(frame({ tick: 51 }), 0);
    expect(beast.played.length).toBe(before);
  });

  it("a phase rise outranks a hit", async () => {
    const { actors, models } = await make();
    actors.update(frame({ hp: 100 }), FRAME);
    actors.update(frame({ hp: 60, phase: 2 }), FRAME);
    expect(models.get("guardian_rootbeast")!.current).toBe("phase_break");
  });
});
