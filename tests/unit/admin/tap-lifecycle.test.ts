/**
 * The run driver's dev tap and the run lifecycle's modified-run block (`DECISIONS.md` D-541
 * decisions 2 and 3a). Protects:
 * - R-14.2 / R-14.6: the sim still sees whole ticks; time scale scales the frame delta, hold
 *   (pause while open) steps none, and a single step runs exactly one tick;
 * - R-14.9: losing the pointer lock while the panel is open is not a pause request, and is one
 *   when it is closed;
 * - the tick boundary: a queued command runs before the frame's ticks, never inside one;
 * - the modified-run flag blocks the rank write and Keep progress (no save, no unlocks), and an
 *   unmodified run writes both (the control that makes the block mean something);
 * - D-541 decision 2: a `next run` value is written when the next run is built, not before.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createRunLifecycle,
  createRunSim,
  installRunDevTap,
  isRunModified,
  P1_RUN_SETUP,
  setRunModified,
} from "@/app/run";
import { stepSimulation } from "@/sim";
import { TransformStore } from "@/sim/combat";
import { createAdminHost } from "@/app/dev/admin";
import { restoreDefaults } from "@/app/dev/admin/overrides";
import { LIVE_TUNING } from "@/content/tuning";
import type { InputFrame } from "@/core/input";
import type { InputService, InputServiceDeps } from "@/services/input";
import { CAMERA_CONFIG, type RunRenderer } from "@/render/scene";
import { TICKS_PER_SECOND } from "@/core/time";
import type { SettingsModel } from "@/core/contracts";

const FRAME_MS = 1000 / 60;
/** Let the lifecycle's microtask and its awaited save calls run. */
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

function createEnv() {
  const pending = new Map<number, (nowMs: number) => void>();
  let next = 1;
  let clock = 0;
  const inputs: { deps: InputServiceDeps }[] = [];
  const renderer = (): RunRenderer =>
    ({
      canvas: {} as HTMLCanvasElement,
      draw() {},
      setReducedMotion() {},
      setEnemyScale() {},
      resetView() {},
      resize() {},
      dispose() {},
    }) as unknown as RunRenderer;
  const input = (deps: InputServiceDeps): InputService => {
    const frame: InputFrame = {
      move: { x: 0, y: 0 },
      aimYaw: 0,
      aimPitch: 0,
      buttons: 0,
      pressed: 0,
      seq: 0,
    };
    inputs.push({ deps });
    return {
      sampleFrame: () => ((frame.seq += 1), frame),
      noteTicksStepped() {},
      setSessionPhase() {},
      setCamSensitivity() {},
      setInvertY() {},
      requestPointerLock: () => Promise.resolve(),
      releasePointerLock() {},
      dispose() {},
    } as unknown as InputService;
  };
  const save = {
    getCharacter: vi.fn(() => Promise.resolve({ load: { notice: null }, doc: {} } as never)),
    settleCharacterRank: vi.fn(() => Promise.resolve({ written: true } as never)),
    settleRun: vi.fn(() =>
      Promise.resolve({ alreadySettled: false, newBalance: 1, loot: undefined } as never),
    ),
    appendRunHistory: vi.fn(() => Promise.resolve(true)),
  };
  const notices: string[] = [];
  const lifecycle = createRunLifecycle({ focus() {} } as unknown as HTMLElement, {
    createRenderer: renderer,
    createInput: input,
    newSeed: () => 0x1234_5678,
    requestFrame: (cb) => (pending.set(next, cb), next++),
    cancelFrame: (t) => void pending.delete(t),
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
    onNotice: (t) => notices.push(t),
    onQuitToMenu() {},
  });
  const frames = (n: number, frameMs = FRAME_MS): void => {
    for (let i = 0; i < n; i += 1) {
      clock += frameMs;
      const due = [...pending.entries()];
      pending.clear();
      for (const [, cb] of due) cb(clock);
    }
  };
  const begin = (): void =>
    lifecycle.start({ mode: "classic", creatureId: "emberling", difficulty: "Normal" }, [
      "emberling",
    ]);
  return { lifecycle, frames, begin, save, notices, inputs };
}

function setup() {
  const env = createEnv();
  const released = vi.fn();
  const host = createAdminHost({ releasePointerLock: released, download: () => {} });
  installRunDevTap(host.tap);
  return { ...env, host, released };
}

afterEach(() => {
  installRunDevTap(null);
  setRunModified(false);
  restoreDefaults();
});

describe("run driver tap", () => {
  it("scales the frame delta, holds while the panel is open and single-steps", () => {
    const t = setup();
    t.begin();
    const ticks = (): number => t.host.testState().readout.tick;
    t.frames(30);
    const base = ticks();
    expect(base).toBeGreaterThan(20);
    t.host.actions.setTimeScale(2);
    t.frames(30);
    const fast = ticks() - base;
    expect(fast).toBeGreaterThan(base * 1.6);
    t.host.actions.setTimeScale(1);
    t.host.actions.setOpen(true);
    const held = ticks();
    t.frames(30);
    expect(ticks()).toBe(held);
    t.host.actions.step(1);
    t.frames(1);
    expect(ticks()).toBe(held + 1);
    t.host.actions.setFlag("pauseWhileOpen", false);
    t.frames(10);
    expect(ticks()).toBeGreaterThan(held + 1);
  });

  it("does not pause on pointer-lock loss while the panel is open, and does when closed", () => {
    const t = setup();
    t.begin();
    t.frames(5);
    const requestPause = (): void => t.inputs.at(-1)!.deps.onPauseRequest();
    const phase = (): string => t.host.getSnapshot().readout.phase;
    t.host.actions.setOpen(true);
    requestPause();
    t.frames(2);
    expect(t.released).toHaveBeenCalled();
    expect(phase()).not.toBe("PAUSED");
    t.host.actions.setOpen(false);
    requestPause();
    // The readout refreshes every 250 ms of frame time.
    t.frames(20);
    expect(phase()).toBe("PAUSED");
  });

  it("runs a queued command at the tick boundary, before the frame's ticks", () => {
    const t = setup();
    t.begin();
    t.frames(2);
    t.host.actions.spawn("basic_crawler", 5, 20);
    expect(t.host.testState().enemies.length).toBe(0);
    t.frames(1);
    expect(t.host.testState().enemies.length).toBeGreaterThanOrEqual(5);
    expect(t.host.getSnapshot().log.at(-1)).toMatch(/Spawned 5/);
  });

  it("writes a 'next run' value only when the next run is built", () => {
    const t = setup();
    t.begin();
    t.frames(2);
    const base = LIVE_TUNING.waveDurationS;
    t.host.actions.setValue("timing.waveDurationS", base + 10);
    t.frames(2);
    expect(LIVE_TUNING.waveDurationS).toBe(base);
    expect(t.host.getSnapshot().needsRestart).toBe(true);
    t.lifecycle.bridge.restartRun();
    expect(LIVE_TUNING.waveDurationS).toBe(base + 10);
    expect(t.host.getSnapshot().needsRestart).toBe(false);
  });

  it("runs the beat clock on ticks while live and on capped frame time in a held phase, and the held time from the frame the phase opens (R-14.2, R-28.9, R-28.12)", () => {
    const t = setup();
    t.begin();
    const clock = (): number => t.host.testState().readout.beatClockS;
    const tick = (): number => t.host.testState().readout.tick;
    const tick0 = tick();
    t.frames(30);
    // A stalled live frame steps only the sub-step clamp's ticks (`R-14.2`), and so does the clock.
    t.frames(1, 2000);
    expect(clock()).toBeCloseTo((tick() - tick0) / TICKS_PER_SECOND, 9);
    expect(clock()).toBeLessThan(CAMERA_CONFIG.maxDrawDtS + 30 / 60);
    const held = (): number => t.host.testState().readout.heldPhaseS;
    expect(held(), "a live run holds nothing").toBe(0);
    t.lifecycle.bridge.abandonRun();
    // The frame that enters the held phase counts in the held time and, by the larger of its
    // ticks and its time, in the clock.
    let entered = 0;
    while (held() === 0 && entered < 120) {
      const before = { clock: clock(), tick: tick() };
      t.frames(1);
      entered += 1;
      if (held() > 0) {
        expect(held()).toBeCloseTo(FRAME_MS / 1000, 9);
        expect(clock() - before.clock).toBeCloseTo(
          Math.max((tick() - before.tick) / TICKS_PER_SECOND, FRAME_MS / 1000),
          9,
        );
      }
    }
    expect(held(), "the run's end is a held phase").toBeGreaterThan(0);
    t.frames(6);
    expect(held()).toBeCloseTo((7 * FRAME_MS) / 1000, 9);
    const atEnd = clock();
    t.frames(6);
    expect(clock() - atEnd).toBeCloseTo((6 * FRAME_MS) / 1000, 9);
    // A stalled held frame adds the presentation's cap (`09` §5.2), as the hold's own step does.
    t.frames(1, 2000);
    expect(clock() - atEnd).toBeCloseTo((6 * FRAME_MS) / 1000 + CAMERA_CONFIG.maxDrawDtS, 9);
    t.lifecycle.bridge.restartRun();
    expect(clock(), "a new run starts from zero").toBe(0);
  });

  it("counts a long frame that enters a level-up or the run's end in the held time, and in the clock by the larger of its ticks and its capped time (R-14.2, R-28.9, R-28.12)", () => {
    // A 260 ms frame steps the sub-step clamp's 5 ticks (`R-14.2`) and the hold its capped
    // 0.25 s (`09` §5.2), and it is over the panel's 250 ms refresh, so each one publishes the
    // phase it ends in.
    const LONG_MS = 260;
    const drawS = Math.min(CAMERA_CONFIG.maxDrawDtS, LONG_MS / 1000);
    for (const enter of ["level-up", "run end"] as const) {
      const t = setup();
      t.begin();
      // The panel publishes its readout only while open; open, it must not hold the run.
      t.host.actions.setFlag("pauseWhileOpen", false);
      t.host.actions.setOpen(true);
      t.frames(30);
      const read = (): { tick: number; beatClockS: number; heldPhaseS: number } =>
        t.host.testState().readout;
      const phase = (): string => t.host.getSnapshot().readout.phase;
      const heldPhase = enter === "level-up" ? "LEVEL_UP" : "RUN_RESULTS";
      if (enter === "level-up") t.host.actions.grantLevels(1);
      else t.lifecycle.bridge.abandonRun();
      let before = read();
      for (let n = 0; phase() !== heldPhase && n < 120; n += 1) {
        expect(read().heldPhaseS, `${enter}: nothing held before the phase opens`).toBe(0);
        before = read();
        t.frames(1, LONG_MS);
      }
      expect(phase()).toBe(heldPhase);
      const after = read();
      const tickS = (after.tick - before.tick) / TICKS_PER_SECOND;
      expect(after.heldPhaseS, `${enter}: the entering frame is held time`).toBeCloseTo(drawS, 9);
      expect(
        after.beatClockS - before.beatClockS,
        `${enter}: the entering frame on the clock`,
      ).toBeCloseTo(Math.max(tickS, drawS), 9);
      t.frames(1, LONG_MS);
      expect(read().heldPhaseS, `${enter}: held time goes on`).toBeCloseTo(2 * drawS, 9);
    }
  });

  it("uses the asked seed and class for one run, then draws fresh again", () => {
    const t = setup();
    t.begin();
    t.host.actions.setNextRun({ seed: 4242, creatureId: "aquafin" });
    t.lifecycle.bridge.restartRun();
    expect(t.host.getSnapshot().readout.seed).toBe(4242);
    expect(t.host.getSnapshot().nextRun.seed).toBeNull();
    t.lifecycle.bridge.restartRun();
    expect(t.host.getSnapshot().readout.seed).not.toBe(4242);
  });
});

describe("modified run", () => {
  it("is set by an override and by a debug command, and a new unmodified run clears it", () => {
    const t = setup();
    t.begin();
    expect(isRunModified()).toBe(false);
    t.host.actions.setValue("spawn.baseRate", 3);
    expect(isRunModified()).toBe(true);
    t.host.actions.resetAll();
    expect(isRunModified()).toBe(false);
    t.host.actions.killAll();
    expect(isRunModified()).toBe(true);
    t.lifecycle.bridge.restartRun();
    expect(isRunModified()).toBe(false);
    t.host.actions.setFlag("godMode", true);
    expect(t.host.getSnapshot().modifiedReasons).toContain("god mode");
  });

  it("blocks the rank write and Keep progress, and an unmodified run writes both", async () => {
    const modified = setup();
    modified.begin();
    modified.host.actions.setValue("spawn.baseRate", 3);
    modified.lifecycle.bridge.abandonRun();
    modified.frames(120);
    await settle();
    expect(
      modified.lifecycle.store.getState().result,
      "the run reached its results",
    ).not.toBeNull();
    expect(modified.save.getCharacter).not.toHaveBeenCalled();
    modified.lifecycle.bridge.keepProgress?.();
    expect(modified.save.settleRun).not.toHaveBeenCalled();
    expect(modified.notices).toContain("Modified run: progress was not saved.");
    expect(modified.lifecycle.persistence().modifiedNotice).toBeDefined();
    modified.lifecycle.dispose();

    installRunDevTap(null);
    setRunModified(false);
    restoreDefaults();
    const clean = createEnv();
    clean.begin();
    clean.lifecycle.bridge.abandonRun();
    clean.frames(120);
    await settle();
    expect(clean.save.getCharacter).toHaveBeenCalled();
    clean.lifecycle.bridge.keepProgress?.();
    expect(clean.save.settleRun).toHaveBeenCalled();
    expect(clean.lifecycle.persistence().modifiedNotice).toBeUndefined();
  });
});

describe("freeze enemies", () => {
  /** Spawn crawlers through the tap, then step `ticks` with the flag set; the enemies' XZ moves. */
  function enemyMoves(freeze: boolean, ticks: number): number[] {
    const sim = createRunSim({ ...P1_RUN_SETUP, runSeed: 0x5eed_f2ee });
    const host = createAdminHost({ releasePointerLock: () => {}, download: () => {} });
    host.tap.runStarted({
      sim,
      renderer: {} as never,
      restart() {},
      requestPointerLock() {},
    });
    const transform = sim.world.stores.byName.get("Transform") as TransformStore;
    expect(transform).toBeInstanceOf(TransformStore);
    const enemy = sim.world.stores.byName.get("Enemy") as { slots(): Iterable<number> };
    const frame: InputFrame = {
      move: { x: 0, y: 0 },
      aimYaw: 0,
      aimPitch: 0,
      buttons: 0,
      pressed: 0,
      seq: 0,
    };
    const step = (): void => {
      host.tap.beforeTick(sim);
      frame.seq += 1;
      stepSimulation(sim, 1, frame);
    };
    host.actions.spawn("basic_crawler", 6, 20);
    host.tap.beforeFrame(sim);
    for (let i = 0; i < 5; i += 1) step();
    host.actions.setFlag("freezeEnemies", freeze);
    step();
    const start = new Map<number, { x: number; z: number }>();
    for (const slot of enemy.slots()) {
      const row = transform.get(slot)!;
      start.set(slot, { x: row.x, z: row.z });
    }
    expect(start.size).toBeGreaterThanOrEqual(6);
    for (let i = 0; i < ticks; i += 1) step();
    const moves: number[] = [];
    for (const [slot, at] of start) {
      const row = transform.get(slot)!;
      moves.push(Math.hypot(row.x - at.x, row.z - at.z));
    }
    host.actions.setFlag("freezeEnemies", false);
    return moves;
  }

  it("a frozen enemy does not move, and the same enemies move without the flag (R-8.9)", () => {
    expect(Math.max(...enemyMoves(true, 60))).toBe(0);
    expect(Math.max(...enemyMoves(false, 60))).toBeGreaterThan(0.5);
  });
});

describe("R-23.37, R-23.38: the run's setup reaches the settle", () => {
  it("R-23.38: the Proving Grounds starts on Hard over a Normal setting, and the settle gets that setup for its seals", async () => {
    const env = createEnv();
    env.lifecycle.start(
      {
        mode: "classic",
        creatureId: "emberling",
        difficulty: "Normal",
        challengeId: "proving_grounds",
      },
      ["emberling"],
    );
    expect(env.lifecycle.setup()?.difficulty).toBe("Hard");
    env.lifecycle.bridge.abandonRun();
    env.frames(120);
    await settle();
    env.lifecycle.bridge.keepProgress?.();
    expect(env.save.settleRun).toHaveBeenCalledWith(
      expect.objectContaining({ setup: { difficulty: "Hard", challengeId: "proving_grounds" } }),
    );
    env.lifecycle.dispose();
  });

  it("R-23.37: a run with no forced difficulty keeps the setting's and settles with it", async () => {
    const env = createEnv();
    env.begin();
    expect(env.lifecycle.setup()?.difficulty).toBe("Normal");
    env.lifecycle.bridge.abandonRun();
    env.frames(120);
    await settle();
    env.lifecycle.bridge.keepProgress?.();
    expect(env.save.settleRun).toHaveBeenCalledWith(
      expect.objectContaining({ setup: { difficulty: "Normal" } }),
    );
    env.lifecycle.dispose();
  });
});
