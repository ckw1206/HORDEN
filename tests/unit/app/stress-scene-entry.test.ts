/**
 * The page's `?scene=stress` entry (`DECISIONS.md` D-557, `13` §10): the URL gate, the scripted
 * run it drives through the run driver, and the saves it must not touch.
 *
 * Protects:
 * - the gate: only `scene=stress` asks for the scene, so a page without it builds a normal run
 *   (the control that makes the gate mean something);
 * - the scene's definition is the one the headless fixture steps: the same sim, loadout, load
 *   drivers and seed, reaching `MAX_ENEMIES_ALIVE` (`R-11.14`) from fixed ticks;
 * - the scenario's input, not the input service's, reaches every tick;
 * - a scripted run writes no progress and settles nothing, even when the profile is writable, and
 *   the app controller reports the profile as not writable for it;
 * - the scene says so: the results state it and offer no Keep progress, the HUD carries a marker;
 * - leaving the scene reloads the page without the parameter;
 * - settings are not progress: a setting changed during the scene is saved as usual;
 * - a Retry rebuilds the scene from fresh driver state, so it replays the same ticks;
 * - the run-start floor (`R-1.22`) does not apply to the scene, which is tooling.
 */
import { describe, expect, it, vi } from "vitest";
import { createAppController, type AppSave } from "@/app/shell";
import { runStartFloorNotice } from "@/ui";
import {
  createRunLifecycle,
  createStressScenario,
  setRunModified,
  stressSceneRequested,
} from "@/app/run";
import type { RunLifecycleDeps } from "@/app/run/run-lifecycle";
import { stepSimulation } from "@/sim";
import { stateHash } from "@/sim/hash/state-hash";
import { defaultCharacter, defaultProfile, defaultSettings } from "@/services/save/defaults";
import { createCampSeam } from "./hub/camp-seam";
import { STRESS_CREATURE_ID, STRESS_SETUP, syntheticFrame } from "@/app/run/stress-scene";
import { MAX_ENEMIES_ALIVE } from "@/content/balance";
import type { SettingsModel } from "@/core/contracts";
import type { InputFrame } from "@/core/input";
import type { RunRenderer } from "@/render/scene";
import type { InputService } from "@/services/input";
import type { Sim } from "@/sim";
import { enemiesAlive } from "@/sim/spawn";
import { buildStressScene, stepStress, loadStressTape } from "../../fixtures/replays/stress.scene";

const FRAME_MS = 1000 / 60;

/** The deps the last run lifecycle was built with, so a test can read the controller's seams. */
const built: { deps: RunLifecycleDeps | null } = { deps: null };
vi.mock("@/app/run/run-lifecycle", async (importActual) => {
  const actual = await importActual<typeof import("@/app/run/run-lifecycle")>();
  return {
    ...actual,
    createRunLifecycle: (host: HTMLElement, deps: RunLifecycleDeps) => {
      built.deps = deps;
      return actual.createRunLifecycle(host, deps);
    },
  };
});

function createEnv(withScenario = true) {
  const pending = new Map<number, (nowMs: number) => void>();
  let next = 1;
  let clock = 0;
  const liveInput: InputFrame = {
    move: { x: 1, y: 0 },
    aimYaw: 0,
    aimPitch: 0,
    buttons: 0,
    pressed: 0,
    seq: 0,
  };
  const save = {
    getCharacter: vi.fn(() => Promise.resolve({ load: { notice: null }, doc: {} } as never)),
    settleCharacterRank: vi.fn(() => Promise.resolve({ written: true } as never)),
    settleRun: vi.fn(() =>
      Promise.resolve({ alreadySettled: false, newBalance: 1, loot: undefined } as never),
    ),
    appendRunHistory: vi.fn(() => Promise.resolve(true)),
  };
  const scenario = createStressScenario();
  const seen: { sim: Sim | null; ticks: number[] } = { sim: null, ticks: [] };
  const wrapped = {
    ...scenario,
    buildSim: (events: Parameters<typeof scenario.buildSim>[0]) => {
      seen.sim = scenario.buildSim(events);
      return seen.sim;
    },
    inputAt: (tick: number) => {
      seen.ticks.push(tick);
      return scenario.inputAt(tick);
    },
  };
  const lifecycle = createRunLifecycle({ focus() {} } as unknown as HTMLElement, {
    createRenderer: () =>
      ({
        canvas: {} as HTMLCanvasElement,
        draw() {},
        setReducedMotion() {},
        setEnemyScale() {},
        resetView() {},
        resize() {},
        dispose() {},
      }) as unknown as RunRenderer,
    createInput: () =>
      ({
        sampleFrame: () => ((liveInput.seq += 1), liveInput),
        noteTicksStepped() {},
        setSessionPhase() {},
        setCamSensitivity() {},
        setInvertY() {},
        requestPointerLock: () => Promise.resolve(),
        releasePointerLock() {},
        dispose() {},
      }) as unknown as InputService,
    newSeed: () => 0x1234_5678,
    requestFrame: (cb) => (pending.set(next, cb), next++),
    cancelFrame: (token) => void pending.delete(token),
    save,
    saveWritable: () => true,
    saveRefusalNotice: () => null,
    settings: () =>
      ({
        difficulty: "Normal",
        reducedMotion: false,
        shakeIntensity: 1,
        bloom: true,
        damageNumbers: true,
        cameraDistance: 1,
      }) as unknown as SettingsModel,
    onNotice() {},
    onQuitToMenu() {},
    ...(withScenario ? { scenario: wrapped } : {}),
  });
  const frames = (n: number): void => {
    for (let i = 0; i < n; i += 1) {
      clock += FRAME_MS;
      const due = [...pending.entries()];
      pending.clear();
      for (const [, cb] of due) cb(clock);
    }
  };
  /** Abandon the live run and play until its results are in the store. */
  const endRun = (): void => {
    lifecycle.bridge.abandonRun();
    frames(120);
  };
  return { lifecycle, frames, save, seen, endRun };
}

describe("the ?scene=stress URL gate (D-557)", () => {
  it("asks for the scene only when scene=stress is present", () => {
    expect(stressSceneRequested("?scene=stress")).toBe(true);
    expect(stressSceneRequested("?post=on&scene=stress")).toBe(true);
    expect(stressSceneRequested("")).toBe(false);
    expect(stressSceneRequested("?post=on")).toBe(false);
    expect(stressSceneRequested("?scene=other")).toBe(false);
    expect(stressSceneRequested("?scene=")).toBe(false);
    expect(stressSceneRequested("?gputime=1")).toBe(false);
    expect(stressSceneRequested("?scene=stress2")).toBe(false);
    expect(stressSceneRequested("?xscene=stress")).toBe(false);
    expect(stressSceneRequested("?scene=Stress")).toBe(false);
  });
});

describe("the stress scene as a scripted run (D-557)", () => {
  it("runs the headless scene's sim and reaches the enemy cap from fixed ticks", () => {
    const { lifecycle, frames, seen } = createEnv();
    lifecycle.start(STRESS_SETUP, [STRESS_CREATURE_ID]);
    let peak = 0;
    for (let i = 0; i < 900; i += 1) {
      frames(1);
      peak = Math.max(peak, enemiesAlive(seen.sim!.world as never));
    }
    const sim = seen.sim!;
    expect(sim.world.tick).toBeGreaterThan(600);
    expect(peak).toBeGreaterThanOrEqual(MAX_ENEMIES_ALIVE);

    // The same definition, stepped headless for the same ticks, holds the same population.
    const { tape } = loadStressTape();
    const headless = buildStressScene();
    for (let i = 0; i < sim.world.tick; i += 1) stepStress(headless, tape);
    expect(headless.sim.world.tick).toBe(sim.world.tick);
    expect(enemiesAlive(headless.sim.world as never)).toBe(enemiesAlive(sim.world as never));
    lifecycle.dispose();
  });

  it("feeds the scenario's input to every tick, not the input service's", () => {
    const { lifecycle, frames, seen } = createEnv();
    lifecycle.start(STRESS_SETUP, [STRESS_CREATURE_ID]);
    frames(120);
    expect(seen.ticks.length).toBeGreaterThan(60);
    seen.ticks.forEach((tick, index) => expect(tick).toBe(index));
    expect(syntheticFrame(0).move).toEqual({ x: 1, y: 0 });
    lifecycle.dispose();
  });

  it("writes no progress and settles nothing, even asked to keep progress after the run ended", async () => {
    const { lifecycle, frames, save, endRun } = createEnv();
    lifecycle.start(STRESS_SETUP, [STRESS_CREATURE_ID]);
    frames(30);
    endRun();
    // The run reached its results, so a refusal below is the scene's and not "nothing to keep".
    expect(lifecycle.store.getState().result).not.toBeNull();
    lifecycle.bridge.keepProgress();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(save.getCharacter).not.toHaveBeenCalled();
    expect(save.settleCharacterRank).not.toHaveBeenCalled();
    expect(save.settleRun).not.toHaveBeenCalled();
    lifecycle.dispose();
  });

  it("control: the same sequence without a scenario does settle the rank and keep progress", async () => {
    const { lifecycle, frames, save, endRun } = createEnv(false);
    lifecycle.start(STRESS_SETUP, [STRESS_CREATURE_ID]);
    frames(30);
    endRun();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(save.getCharacter).toHaveBeenCalled();
    lifecycle.bridge.keepProgress();
    expect(save.settleRun).toHaveBeenCalled();
    lifecycle.dispose();
  });

  it("publishes the stress-scene persistence from the start and keeps it through the results", () => {
    const { lifecycle, frames, endRun } = createEnv();
    expect(lifecycle.persistence().stressScene).toBe(true);
    lifecycle.start(STRESS_SETUP, [STRESS_CREATURE_ID]);
    frames(30);
    endRun();
    expect(lifecycle.persistence()).toMatchObject({ guest: true, kept: false, stressScene: true });
    lifecycle.dispose();
    expect(createEnv(false).lifecycle.persistence().stressScene).toBeUndefined();
  });

  it("keeps the stress-scene flag when the run is also marked modified (D-557, D-541)", () => {
    const { lifecycle } = createEnv();
    try {
      setRunModified(true);
      expect(lifecycle.persistence()).toMatchObject({ stressScene: true });
      expect(lifecycle.persistence().modifiedNotice).toBeDefined();
    } finally {
      setRunModified(false);
      lifecycle.dispose();
    }
  });

  it("a Retry replays the same scene: two builds of one scenario step to the same hash", () => {
    const scenario = createStressScenario();
    const play = (): bigint => {
      const sim = scenario.buildSim({ emit() {} } as never);
      for (let i = 0; i < 300; i += 1) {
        scenario.beforeTick(sim);
        stepSimulation(sim, 1, scenario.inputAt(sim.world.tick));
        scenario.afterTick(sim);
      }
      return stateHash(sim.world);
    };
    const first = play();
    expect(play()).toBe(first);
    expect(first).not.toBe(0n);
  });
});

function createControllerEnv(
  scenario: boolean,
  viewport: { width: number; height: number } = { width: 1280, height: 720 },
) {
  const profile = defaultProfile();
  const calls = { saveSettings: 0, rank: 0, settle: 0, character: 0 };
  const save = {
    load: () =>
      Promise.resolve({
        doc: profile,
        load: { class: "loaded" as const, notice: null, writeBack: false },
      }),
    peekProfile: () => profile,
    purchase: () => Promise.reject(new Error("unused")),
    ...createCampSeam(
      () => profile,
      (doc) => Object.assign(profile, doc),
    ),
    loadSettings: () =>
      Promise.resolve({
        doc: defaultSettings(),
        load: { class: "loaded" as const, notice: null, writeBack: false },
      }),
    saveSettings: () => {
      calls.saveSettings += 1;
      return Promise.resolve();
    },
    flushSettings: () => Promise.resolve(),
    getCharacter: () => {
      calls.character += 1;
      return Promise.resolve({
        doc: defaultCharacter(),
        load: { class: "loaded" as const, notice: null, writeBack: false },
      });
    },
    settleCharacterRank: () => {
      calls.rank += 1;
      return Promise.resolve({ written: true });
    },
    settleRun: () => {
      calls.settle += 1;
      return Promise.resolve({ alreadySettled: true });
    },
  } as unknown as AppSave;
  const left = vi.fn(() => true);
  const notices: string[] = [];
  const controller = createAppController({
    save,
    createRenderer: () =>
      ({
        canvas: {} as HTMLCanvasElement,
        draw() {},
        setReducedMotion() {},
        setEnemyScale() {},
        resetView() {},
        resize() {},
        dispose() {},
      }) as unknown as RunRenderer,
    createInput: () =>
      ({
        sampleFrame: () => ({}) as InputFrame,
        noteTicksStepped() {},
        setSessionPhase() {},
        setCamSensitivity() {},
        setInvertY() {},
        requestPointerLock: () => Promise.resolve(),
        releasePointerLock() {},
        dispose() {},
      }) as unknown as InputService,
    newSeed: () => 1,
    requestFrame: () => 1,
    cancelFrame() {},
    createRunSurface: () => ({
      host: { focus() {} } as unknown as HTMLElement,
      attach() {},
      dispose() {},
    }),
    // The window the run-start floor reads (`R-1.22`); a scripted run never reads it.
    readViewport: () => viewport,
    onNotice: (text: string) => void notices.push(text),
    onError() {},
    validateContent() {},
    initPhysics: () => Promise.resolve(),
    ...(scenario ? { scenario: createStressScenario(), leaveScene: left } : {}),
  });
  return { controller, calls, left, notices };
}

describe("the app controller under the stress scene (D-557)", () => {
  it("reads the profile as writable normally and as not writable while a scenario is set", async () => {
    const normal = createControllerEnv(false);
    await normal.controller.loadContent();
    normal.controller.beginRun(STRESS_SETUP);
    expect(built.deps!.saveWritable()).toBe(true);
    normal.controller.dispose();

    const scene = createControllerEnv(true);
    await scene.controller.loadContent();
    scene.controller.beginRun(STRESS_SETUP);
    expect(built.deps!.scenario).toBeDefined();
    expect(built.deps!.saveWritable()).toBe(false);
    scene.controller.dispose();
  });

  it("leaves the scene by reloading without the parameter, not by showing a hub that was never painted", async () => {
    const { controller, left } = createControllerEnv(true);
    await controller.loadContent();
    controller.beginRun(STRESS_SETUP);
    built.deps!.onQuitToMenu();
    expect(left).toHaveBeenCalledTimes(1);
    expect(controller.activeRun()).toBeNull();
  });

  it("falls back to the menu return when the scene cannot be left, and does not when it can", async () => {
    for (const canLeave of [false, true]) {
      const { controller, left } = createControllerEnv(true);
      left.mockReturnValueOnce(canLeave);
      await controller.loadContent();
      const readProfile = vi.spyOn(controller.port, "readProfile");
      controller.beginRun(STRESS_SETUP);
      built.deps!.onQuitToMenu();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(left).toHaveBeenCalledTimes(1);
      expect(controller.activeRun()).toBeNull();
      expect(readProfile.mock.calls.length > 0).toBe(!canLeave);
      controller.dispose();
    }
  });

  it("starts the scene below the run-start floor: a scripted run is tooling, never refused (R-1.22)", async () => {
    const below = { width: 900, height: 500 };
    const scene = createControllerEnv(true, below);
    await scene.controller.loadContent();
    scene.controller.beginRun(STRESS_SETUP);
    expect(scene.controller.activeRun()).not.toBeNull();
    expect(scene.notices).toEqual([]);
    scene.controller.dispose();

    // The control: the same window without a scenario is refused.
    const normal = createControllerEnv(false, below);
    await normal.controller.loadContent();
    normal.controller.beginRun(STRESS_SETUP);
    expect(normal.controller.activeRun()).toBeNull();
    expect(normal.notices).toEqual([runStartFloorNotice("en-US", below)]);
    normal.controller.dispose();
  });

  it("saves a setting changed during the scene as usual, and still writes no progress", async () => {
    const { controller, calls } = createControllerEnv(true);
    await controller.loadContent();
    controller.beginRun(STRESS_SETUP);
    controller.settings.write({ reducedMotion: true });
    expect(controller.settings.read().reducedMotion).toBe(true);
    await controller.settings.flush();
    expect(calls.saveSettings).toBeGreaterThan(0);
    expect(calls.rank + calls.settle + calls.character).toBe(0);
    controller.dispose();
  });
});
