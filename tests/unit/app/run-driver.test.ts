/**
 * `app/run/run-driver` with a real sim and fake browser seams (renderer, input, frame
 * scheduling). Rules: R-14.6 (one latched input frame per rendered frame, reaching every
 * tick), R-2.12 (the snapshot is published with the loop's alpha and drawn each frame), R-4.6
 * (the render reduced-motion flag is read from the live settings every frame), R-14.5
 * (a hidden page pauses), R-14.9 (a pointer-lock exit pauses), R-1.11 (the frozen result
 * reaches the store), R-1.2 (Retry builds a new seeded run), and the module-global-velocity
 * constraint: never two sims stepping at once.
 */
import { PUFFED_UP_RENDER_SCALE } from "@/content/challenges";
import { requireRegion } from "@/content/maps";
import { describe, expect, it, vi } from "vitest";
import {
  createRunDriver,
  createRunSim,
  MODELS_LOAD_WAIT_MS,
  loadRunContent,
  P1_RUN_SETUP,
  type AudioPort,
  type RunDriverDeps,
} from "@/app/run";
import { EVENT_BINDINGS, type Mixer } from "@/services/audio";
import type { EventSink, RenderSnapshot } from "@/core/contracts";
import type { GameEvent } from "@/core/events";
import type { EntityHandle } from "@/core/ids";
import { playerHandleOf } from "@/sim/player";
import type { InputFrame } from "@/core/input";
import type { InputService, InputServiceDeps } from "@/services/input";
import type { LookSettings, RunRenderer } from "@/render/scene";
import { CAMERA_CONFIG } from "@/render/scene";
import { MAX_SUB_STEPS, TICK_DURATION } from "@/services/clock";
import type { Sim } from "@/sim";
import { createRunUiStore } from "@/ui";
import { selectHurtSeq, selectLevelSeq, selectLevelUpOpen, selectResultsOpen } from "@/ui/store";
import { LEVEL_UP_BEAT_S, REWARD_KIND, RUN_END_BEAT_DEFEAT_S } from "@/render/scene";

const FRAME_MS = 1000 / 60;

/** A hand-driven frame scheduler: one pending callback per token. */
function createScheduler() {
  let next = 1;
  const pending = new Map<number, (nowMs: number) => void>();
  return {
    request(callback: (nowMs: number) => void): number {
      const token = next;
      next += 1;
      pending.set(token, callback);
      return token;
    },
    cancel(token: number): void {
      pending.delete(token);
    },
    get pendingCount(): number {
      return pending.size;
    },
    /** Run every pending callback once at `nowMs` (callbacks may schedule the next). */
    flush(nowMs: number): void {
      const due = [...pending.entries()];
      pending.clear();
      for (const [, callback] of due) callback(nowMs);
    },
    /** The callbacks pending now, kept so a test can fire a stale one after a cancel. */
    snapshotCallbacks(): Array<(nowMs: number) => void> {
      return [...pending.values()];
    },
  };
}

interface FakeInput extends InputService {
  readonly deps: InputServiceDeps;
  move: { x: number; y: number };
  /** The stepped-tick counts the driver reported after each `loop.frame` (R-18.2). */
  ticksStepped: number[];
  disposed: boolean;
  phases: string[];
}

function createHarness(
  options: {
    reportRestartFailure?: boolean;
    challengeId?: string;
    audio?: AudioPort;
    record?: boolean;
    /** D-704: the renderer reports its models as loaded when this settles; absent, it has none. */
    modelsLoaded?: Promise<void>;
  } = {},
) {
  /** The map ids the renderer was asked to load models for (D-704). */
  const modelMaps: string[] = [];
  const scheduler = createScheduler();
  const renderers: Array<
    RunRenderer & {
      draws: RenderSnapshot[];
      disposed: boolean;
      reducedMotionCalls: boolean[];
      lookCalls: LookSettings[];
      enemyScaleCalls: number[];
      drawDts: number[];
      resetViewCalls: number;
      frozenCalls: boolean[];
      runEndedCalls: string[];
      rewards: Array<[number, number]>;
    }
  > = [];
  const inputs: FakeInput[] = [];
  const sims: Sim[] = [];
  const sinks: EventSink[] = [];
  /** Every callback ever handed to `requestFrame`, in order. */
  const requested: Array<(nowMs: number) => void> = [];
  let failNextRenderer: Error | null = null;
  const seeds = [0xc1a5_51c0, 0x1234_5678, 0x0bad_f00d];
  let seedIndex = 0;
  /** The live settings' reduced-motion flag, as the harness's `reduceMotion()` getter reads it. */
  let reduceMotion = false;
  /** The live settings' look-and-feel part, as the `look` getter reads it. */
  let look: LookSettings = {
    shakeIntensity: 1,
    bloom: true,
    damageNumbers: true,
    cameraDistance: 1,
  };

  const deps: RunDriverDeps = {
    createRenderer: () => {
      if (failNextRenderer !== null) {
        const error = failNextRenderer;
        failNextRenderer = null;
        throw error;
      }
      const draws: RenderSnapshot[] = [];
      const reducedMotionCalls: boolean[] = [];
      const lookCalls: LookSettings[] = [];
      const enemyScaleCalls: number[] = [];
      const drawDts: number[] = [];
      const renderer = {
        canvas: {} as HTMLCanvasElement,
        draws,
        reducedMotionCalls,
        lookCalls,
        enemyScaleCalls,
        drawDts,
        resetViewCalls: 0,
        frozenCalls: [] as boolean[],
        setPresentationFrozen(frozen: boolean) {
          renderer.frozenCalls.push(frozen);
        },
        runEndedCalls: [] as string[],
        rewards: [] as Array<[number, number]>,
        runEnded(outcome: string) {
          renderer.runEndedCalls.push(outcome);
        },
        reward(info: { cause: number; value: number }) {
          renderer.rewards.push([info.cause, info.value]);
        },
        disposed: false,
        draw(snapshot: Readonly<RenderSnapshot>, dtSeconds: number) {
          draws.push({ ...snapshot, entities: snapshot.entities.slice() });
          drawDts.push(dtSeconds);
        },
        setReducedMotion(on: boolean) {
          reducedMotionCalls.push(on);
        },
        setLook(look: LookSettings) {
          lookCalls.push(look);
        },
        setEnemyScale(scale: number) {
          enemyScaleCalls.push(scale);
        },
        resetView() {
          renderer.resetViewCalls += 1;
        },
        resize() {},
        dispose() {
          renderer.disposed = true;
        },
        ...(options.modelsLoaded === undefined
          ? {}
          : {
              modelsLoaded(mapId: string) {
                modelMaps.push(mapId);
                return options.modelsLoaded!;
              },
            }),
      };
      renderers.push(renderer);
      return renderer;
    },
    createInput: (inputDeps) => {
      const frame: InputFrame = {
        move: { x: 0, y: 0 },
        aimYaw: 0,
        aimPitch: 0,
        buttons: 0,
        pressed: 0,
        seq: 0,
      };
      const input: FakeInput = {
        deps: inputDeps,
        move: { x: 0, y: 0 },
        disposed: false,
        phases: [],
        ticksStepped: [],
        sampleFrame() {
          frame.move.x = input.move.x;
          frame.move.y = input.move.y;
          frame.seq += 1;
          return frame;
        },
        noteTicksStepped(count) {
          input.ticksStepped.push(count);
        },
        setSessionPhase(phase) {
          input.phases.push(phase);
        },
        setCamSensitivity() {},
        setInvertY() {},
        requestPointerLock: () => Promise.resolve(),
        releasePointerLock() {},
        dispose() {
          input.disposed = true;
        },
      };
      inputs.push(input);
      return input;
    },
    newSeed: () => seeds[seedIndex++]!,
    buildSim: (runSeed, events) => {
      const sim = createRunSim({
        ...P1_RUN_SETUP,
        runSeed,
        ...(options.challengeId === undefined ? {} : { challengeId: options.challengeId }),
      });
      sims.push(sim);
      sinks.push(events);
      return sim;
    },
    requestFrame: (callback) => {
      requested.push(callback);
      return scheduler.request(callback);
    },
    cancelFrame: (token) => scheduler.cancel(token),
    reduceMotion: () => reduceMotion,
    look: () => look,
  };

  const store = createRunUiStore();
  const restartFailures: unknown[] = [];
  const driver = createRunDriver({ focus: vi.fn() } as unknown as HTMLElement, store, {
    ...deps,
    ...(options.reportRestartFailure
      ? { onRestartFailure: (error: unknown) => void restartFailures.push(error) }
      : {}),
    ...(options.audio === undefined ? {} : { audio: options.audio }),
    ...(options.record === true
      ? {
          recordRun: (runSeed: number) => ({
            contentVersion: loadRunContent().contentVersion,
            build: "test",
            runSeed,
            mode: P1_RUN_SETUP.mode,
            difficulty: P1_RUN_SETUP.difficulty,
            creatureId: P1_RUN_SETUP.creatureId,
            reduceMotion: false,
            gear: [],
            nodes: {},
          }),
        }
      : {}),
  });
  let clock = 0;
  /** Advance `frames` rendered frames of real time. */
  const run = (frames: number): void => {
    for (let i = 0; i < frames; i += 1) {
      clock += FRAME_MS;
      scheduler.flush(clock);
    }
  };
  /** One rendered frame whose wall-clock delta is `seconds`, not a frame's worth. */
  const jump = (seconds: number): void => {
    clock += seconds * 1000;
    scheduler.flush(clock);
  };
  return {
    driver,
    jump,
    store,
    scheduler,
    renderers,
    inputs,
    sims,
    sinks,
    run,
    requested,
    restartFailures,
    modelMaps,
    setReduceMotion(on: boolean): void {
      reduceMotion = on;
    },
    setLook(next: LookSettings): void {
      look = next;
    },
    failNextRenderer(error: Error): void {
      failNextRenderer = error;
    },
  };
}

describe("RunDriver — the run's Challenge reaches the renderer", () => {
  it("R-1.18: a run's enemyRenderScale is handed to the renderer once, before the first draw", () => {
    const plain = createHarness();
    plain.driver.start();
    plain.run(2);
    expect(plain.renderers[0]!.enemyScaleCalls).toEqual([1]);
    plain.driver.dispose();

    const carnival = createHarness({ challengeId: "carnival" });
    carnival.driver.start();
    carnival.run(2);
    expect(carnival.renderers[0]!.enemyScaleCalls).toEqual([PUFFED_UP_RENDER_SCALE]);
    carnival.driver.dispose();
  });
});

describe("RunDriver — the models gate (D-704)", () => {
  it("draws no frame and steps no tick until the models have loaded, with the loading hold up", async () => {
    let loaded!: () => void;
    const h = createHarness({ modelsLoaded: new Promise<void>((r) => (loaded = r)) });
    h.driver.start();
    expect(h.modelMaps).toEqual([requireRegion(h.sims[0]!.world.stage.regionId).mapId]);
    expect(h.store.getState().hold).toBe("loading");
    expect(h.scheduler.pendingCount).toBe(0);
    h.run(3);
    expect(h.renderers[0]!.draws).toHaveLength(0);
    expect(h.sims[0]!.world.tick).toBe(0);

    loaded();
    await Promise.resolve();
    await Promise.resolve();
    expect(h.store.getState().hold).toBe("none");
    expect(h.scheduler.pendingCount).toBe(1);
    // The first frame starts from a zero delta, so the wait added no tick.
    h.run(1);
    expect(h.renderers[0]!.drawDts).toEqual([0]);
    expect(h.sims[0]!.world.tick).toBe(0);
    h.run(2);
    expect(h.renderers[0]!.draws).toHaveLength(3);
    h.driver.dispose();
  });

  it("starts anyway once MODELS_LOAD_WAIT_MS has passed (the stand-ins stay)", () => {
    vi.useFakeTimers();
    try {
      const h = createHarness({ modelsLoaded: new Promise<void>(() => undefined) });
      h.driver.start();
      vi.advanceTimersByTime(MODELS_LOAD_WAIT_MS - 1);
      expect(h.scheduler.pendingCount).toBe(0);
      vi.advanceTimersByTime(1);
      expect(h.store.getState().hold).toBe("none");
      expect(h.scheduler.pendingCount).toBe(1);
      h.driver.dispose();
    } finally {
      vi.useRealTimers();
    }
  });

  it("a run disposed while loading never schedules a frame", async () => {
    let loaded!: () => void;
    const h = createHarness({ modelsLoaded: new Promise<void>((r) => (loaded = r)) });
    h.driver.start();
    h.driver.dispose();
    loaded();
    await Promise.resolve();
    await Promise.resolve();
    expect(h.scheduler.pendingCount).toBe(0);
  });
});

describe("RunDriver — the frame loop", () => {
  it("steps whole ticks from real time, draws every frame, and publishes with alpha (R-2.12)", () => {
    const h = createHarness();
    h.driver.start();
    h.run(60);
    const sim = h.sims[0]!;
    // 60 frames of 1/60 s is about 60 ticks, one per frame to within float rounding.
    expect(sim.world.tick).toBeGreaterThanOrEqual(58);
    expect(sim.world.tick).toBeLessThanOrEqual(60);
    const draws = h.renderers[0]!.draws;
    expect(draws).toHaveLength(60);
    expect(draws[draws.length - 1]!.tick).toBe(sim.world.tick);
    for (const snapshot of draws) {
      expect(snapshot.alpha).toBeGreaterThanOrEqual(0);
      expect(snapshot.alpha).toBeLessThan(1);
    }
    h.driver.dispose();
  });

  it("feeds the input service's latched frame to the sim (R-14.6): held input moves the player", () => {
    const h = createHarness();
    h.driver.start();
    h.run(30);
    const prog = h.sims[0]!.world.progression;
    const still = { x: prog.playerX, z: prog.playerZ };
    h.inputs[0]!.move = { x: 1, y: 0 };
    h.run(120);
    expect(Math.hypot(prog.playerX - still.x, prog.playerZ - still.z)).toBeGreaterThan(1);
    h.driver.dispose();
  });

  it("without held input the player stays put (the movement control)", () => {
    const h = createHarness();
    h.driver.start();
    h.run(30);
    const prog = h.sims[0]!.world.progression;
    const still = { x: prog.playerX, z: prog.playerZ };
    h.run(120);
    expect(Math.hypot(prog.playerX - still.x, prog.playerZ - still.z)).toBeLessThan(0.01);
    h.driver.dispose();
  });

  it("tells the input service the session phase every frame, before sampling", () => {
    const h = createHarness();
    h.driver.start();
    h.run(2);
    expect(h.inputs[0]!.phases[0]).toBe("RUN_ACTIVE");
    h.driver.dispose();
  });

  it("hands the loop's stepped-tick count to the input service after every frame (R-14.6, R-18.2)", () => {
    const h = createHarness();
    h.driver.start();
    h.jump(0); // the driver's first frame: no real time has passed, zero ticks stepped
    h.jump(TICK_DURATION * 0.5); // sub-tick: a display faster than the tick rate (R-1.1)
    h.jump(TICK_DURATION * 3); // whole ticks: three (R-14.12)
    expect(h.inputs[0]!.ticksStepped).toEqual([0, 0, 3]);
    h.driver.dispose();
  });

  it("pushes the projection into the store: a fresh object per push", () => {
    const h = createHarness();
    h.driver.start();
    expect(h.store.getState().projection).toBeNull();
    h.run(2);
    const first = h.store.getState().projection;
    expect(first?.phase).toBe("RUN_ACTIVE");
    expect(first?.hpMax).toBeGreaterThan(0);
    // The heartbeat publishes again; the stored object is never the sim's reused one.
    h.run(30);
    const later = h.store.getState().projection;
    expect(later).not.toBe(first);
    expect(later?.runTimeS).toBeGreaterThan(first!.runTimeS);
    h.driver.dispose();
  });
});

describe("RunDriver — look-and-feel settings (R-28.15, R-29.14, R-24.16, R-4.14)", () => {
  it("hands the renderer the live look settings on every frame, so a change lands on the next one", () => {
    const h = createHarness();
    h.driver.start();
    h.run(2);
    expect(h.renderers[0]!.lookCalls).toHaveLength(2);
    expect(h.renderers[0]!.lookCalls.at(-1)).toMatchObject({ shakeIntensity: 1, bloom: true });
    h.setLook({ shakeIntensity: 0, bloom: false, damageNumbers: false, cameraDistance: 1.25 });
    h.run(1);
    expect(h.renderers[0]!.lookCalls.at(-1)).toEqual({
      shakeIntensity: 0,
      bloom: false,
      damageNumbers: false,
      cameraDistance: 1.25,
    });
    h.driver.dispose();
  });
});

describe("RunDriver — reduced motion (R-4.6)", () => {
  it("hands the renderer the live settings flag on every frame (R-4.6)", () => {
    const h = createHarness();
    h.driver.start();
    h.run(2);
    expect(h.renderers[0]!.reducedMotionCalls).toEqual([false, false]);
    h.setReduceMotion(true);
    h.run(1);
    expect(h.renderers[0]!.reducedMotionCalls.at(-1)).toBe(true);
    h.driver.dispose();
  });

  it("the flag reaches the renderer only: flipping it mid-run leaves the sim identical (R-4.6, R-14.11)", () => {
    const control = createHarness();
    const flipped = createHarness();
    control.driver.start();
    flipped.driver.start();
    control.run(30);
    flipped.run(30);
    flipped.setReduceMotion(true);
    control.run(60);
    flipped.run(60);
    const a = control.sims[0]!;
    const b = flipped.sims[0]!;
    expect(b.world.tick).toBe(a.world.tick);
    expect(b.world.progression.playerX).toBe(a.world.progression.playerX);
    expect(b.world.progression.playerZ).toBe(a.world.progression.playerZ);
    control.driver.dispose();
    flipped.driver.dispose();
  });
});

describe("RunDriver — the draw delta ceiling (`09` §5.2)", () => {
  it("hands the renderer at most `CAMERA_CONFIG.maxDrawDtS` and re-snaps the rig when it bounds", () => {
    const h = createHarness();
    h.driver.start();
    h.run(1);
    h.jump(60);
    const renderer = h.renderers[0]!;
    // The drawn frame sees the ceiling, not the wall-clock gap…
    expect(renderer.drawDts.at(-1)).toBe(CAMERA_CONFIG.maxDrawDtS);
    // …and the rig is told to forget its smoothed state, so the next frame snaps
    // instead of easing across the gap the stall left.
    expect(renderer.resetViewCalls).toBe(1);
    // The sim advanced exactly one frame's worth of catch-up (`MAX_SUB_STEPS` ticks,
    // the excess discarded) — the ceiling never starved the loop. Which delta the
    // loop received is not observable headlessly from here: with `MAX_SUB_STEPS` of
    // catch-up at 60 Hz, a 60 s gap and a 0.25 s gap both land on exactly five ticks.
    expect(h.sims[0]!.world.tick).toBe(MAX_SUB_STEPS);
    h.driver.dispose();
  });

  it("passes a short hiccup through whole and leaves the rig easing (control)", () => {
    const h = createHarness();
    h.driver.start();
    h.run(1);
    h.jump(0.1);
    const renderer = h.renderers[0]!;
    expect(renderer.drawDts.at(-1)).toBeCloseTo(0.1, 10);
    expect(renderer.resetViewCalls).toBe(0);
    h.driver.dispose();
  });

  it("re-snaps the rig when the tab returns from hidden (`09` §5.2)", () => {
    const h = createHarness();
    h.driver.start();
    h.run(1);
    h.driver.onVisibilityChange(true);
    expect(h.renderers[0]!.resetViewCalls).toBe(0);
    h.driver.onVisibilityChange(false);
    expect(h.renderers[0]!.resetViewCalls).toBe(1);
    h.driver.dispose();
  });
});

describe("RunDriver — hot path (AGENTS.md §4: no allocation per frame)", () => {
  it("hands requestFrame one callback per run, the same one every frame", () => {
    const h = createHarness();
    h.driver.start();
    h.run(40);
    const first = h.requested.slice();
    expect(first.length).toBeGreaterThanOrEqual(41);
    expect(new Set(first).size).toBe(1);

    h.driver.bridge.restartRun();
    h.run(40);
    // The second run has its own callback, bound once to that run.
    expect(new Set(h.requested).size).toBe(2);
    expect(new Set(h.requested.slice(first.length)).size).toBe(1);
    h.driver.dispose();
  });
});

describe("RunDriver — pause (R-14.5, R-14.9)", () => {
  it("a pointer-lock exit reported by the input service pauses the run", () => {
    const h = createHarness();
    h.driver.start();
    h.run(10);
    h.inputs[0]!.deps.onPauseRequest();
    expect(h.sims[0]!.session.phase).toBe("PAUSED");
    h.run(2);
    expect(h.store.getState().projection?.phase).toBe("PAUSED");
    h.driver.bridge.resume();
    expect(h.sims[0]!.session.phase).toBe("RUN_ACTIVE");
    h.driver.dispose();
  });

  it("holds the presentation clocks while paused and releases them on resume (feedback 2.1)", () => {
    const h = createHarness();
    h.driver.start();
    h.run(3);
    const calls = h.renderers[0]!.frozenCalls;
    expect(calls.at(-1)).toBe(false);
    h.inputs[0]!.deps.onPauseRequest();
    h.run(2);
    expect(calls.at(-1)).toBe(true);
    h.driver.bridge.resume();
    h.run(2);
    expect(calls.at(-1)).toBe(false);
    h.driver.dispose();
  });

  it("one Esc press cannot close the menu and reopen it (feedback 3.1)", () => {
    const h = createHarness();
    h.driver.start();
    h.run(5);
    h.inputs[0]!.deps.onPauseRequest();
    expect(h.sims[0]!.session.phase).toBe("PAUSED");
    h.driver.bridge.resume();
    // The lock drops in the same breath as the resume: that is the closing press, not a pause.
    h.inputs[0]!.deps.onPauseRequest();
    expect(h.sims[0]!.session.phase).toBe("RUN_ACTIVE");
    h.driver.dispose();
  });

  it("a hidden page pauses a live run; a visible one does not", () => {
    const h = createHarness();
    h.driver.start();
    h.run(10);
    h.driver.onVisibilityChange(false);
    expect(h.sims[0]!.session.phase).toBe("RUN_ACTIVE");
    h.driver.onVisibilityChange(true);
    expect(h.sims[0]!.session.phase).toBe("PAUSED");
    h.driver.dispose();
  });

  it("a paused run's timer is frozen while frames keep drawing", () => {
    const h = createHarness();
    h.driver.start();
    h.run(10);
    h.driver.bridge.pause();
    const frozen = h.sims[0]!.world.run.runTimeS;
    const drawn = h.renderers[0]!.draws.length;
    h.run(30);
    expect(h.sims[0]!.world.run.runTimeS).toBe(frozen);
    expect(h.renderers[0]!.draws.length).toBe(drawn + 30);
    h.driver.dispose();
  });
});

describe("RunDriver — results and Retry (R-1.11, R-1.2)", () => {
  /** Abandon and run until the results are in the store. */
  function endRun(h: ReturnType<typeof createHarness>): void {
    h.driver.bridge.abandonRun();
    h.run(90);
  }

  it("hands the frozen RunResult to the store as a RunResultSummary", () => {
    const h = createHarness();
    h.driver.start();
    expect(h.store.getState().result).toBeNull();
    endRun(h);
    const result = h.store.getState().result;
    expect(result?.outcome).toBe("abandoned");
    expect(result?.mode).toBe("classic");
    expect(h.store.getState().projection?.phase).toBe("RUN_RESULTS");
    h.driver.dispose();
  });

  it("never lets a store update show RUN_RESULTS without the result (one atomic update)", () => {
    const h = createHarness();
    h.driver.start();
    const seen: Array<{ phase: string | null; hasResult: boolean }> = [];
    h.store.subscribe((state) => {
      seen.push({ phase: state.projection?.phase ?? null, hasResult: state.result !== null });
    });
    endRun(h);
    const onResults = seen.filter((state) => state.phase === "RUN_RESULTS");
    expect(onResults.length).toBeGreaterThan(0);
    expect(onResults.every((state) => state.hasResult)).toBe(true);
    // The control: updates before the end did publish, so the filter above is not vacuous.
    expect(seen.some((state) => state.phase === "RUN_ACTIVE")).toBe(true);
    h.driver.dispose();
  });

  it("restart disposes the old run first and builds a new run with a new seed", () => {
    const h = createHarness();
    h.driver.start();
    endRun(h);
    expect(h.store.getState().result).not.toBeNull();

    h.driver.bridge.restartRun();

    expect(h.renderers).toHaveLength(2);
    expect(h.renderers[0]!.disposed).toBe(true);
    expect(h.inputs[0]!.disposed).toBe(true);
    expect(h.renderers[1]!.disposed).toBe(false);
    expect(h.sims).toHaveLength(2);
    expect(h.sims[1]!.world.run.runSeed).not.toBe(h.sims[0]!.world.run.runSeed);
    // The store is back to empty for the new run.
    expect(h.store.getState().result).toBeNull();
    expect(h.store.getState().projection).toBeNull();
    // Exactly one frame is pending: the new run's.
    expect(h.scheduler.pendingCount).toBe(1);
    h.driver.dispose();
  });

  it("never steps two sims: after a restart only the new sim advances, even for a stale callback", () => {
    const h = createHarness();
    h.driver.start();
    h.run(10);
    const [staleFrame] = h.scheduler.snapshotCallbacks();
    const oldSim = h.sims[0]!;
    h.driver.bridge.restartRun();
    const oldTick = oldSim.world.tick;

    // A frame callback that was already queued when the run was replaced must do nothing.
    staleFrame!(10_000);
    h.run(30);

    expect(oldSim.world.tick).toBe(oldTick);
    expect(h.sims[1]!.world.tick).toBeGreaterThan(0);
    expect(h.renderers[0]!.draws.length).toBe(10);
    h.driver.dispose();
  });

  it("the restarted run is a working run: its result is handed over again", () => {
    const h = createHarness();
    h.driver.start();
    endRun(h);
    h.driver.bridge.restartRun();
    h.run(5);
    expect(h.store.getState().projection?.phase).toBe("RUN_ACTIVE");
    endRun(h);
    expect(h.store.getState().result?.outcome).toBe("abandoned");
    h.driver.dispose();
  });
});

describe("RunDriver — a level-up pick reaches the sim (R-9.8, R-10.11)", () => {
  it("opens an offer, applies exactly the picked card, clears the offer and resumes the run", () => {
    const h = createHarness();
    h.driver.start();
    const sim = h.sims[0]!;
    // Walk a wide square until the first offer is published to the store. Standing still ends
    // the run before any XP is earned, so no offer would ever open. The offer is either an XP
    // level-up or the round-end choice; both are resolved by the same bridge command.
    const legs = [
      { x: 1, y: 0 },
      { x: 0, y: 1 },
      { x: -1, y: 0 },
      { x: 0, y: -1 },
    ];
    for (let i = 0; i < 20_000 && h.store.getState().projection?.choice === undefined; i += 1) {
      h.inputs[0]!.move = legs[Math.floor(i / 240) % legs.length]!;
      h.run(1);
    }
    h.inputs[0]!.move = { x: 0, y: 0 };
    const offer = h.store.getState().projection?.choice;
    expect(offer, "the first level-up offer reached the store").toBeDefined();
    // Position 2 of a round-end offer is an attribute (R-19.9). Position 1 can be a power whose
    // delivery kind the build cannot fire yet, which would stop the run after the pick.
    const picked = offer!.candidates[1]!.upgradeDefId;
    const levelAtOffer = h.store.getState().projection!.level;
    const timerAtOffer = sim.world.run.runTimeS;

    // The control: the offer is open, nothing is applied yet, and the run is frozen.
    expect(
      sim.world.progression.appliedCounts.find((entry) => entry.id === picked),
    ).toBeUndefined();
    h.run(30);
    expect(sim.world.run.runTimeS).toBe(timerAtOffer);

    h.driver.bridge.selectUpgrade(picked);
    h.run(30);

    expect(sim.world.progression.appliedCounts.find((entry) => entry.id === picked)?.count).toBe(1);
    // Only the picked card was applied.
    for (const other of offer!.candidates.filter((c) => c.upgradeDefId !== picked)) {
      expect(
        sim.world.progression.appliedCounts.find((entry) => entry.id === other.upgradeDefId),
      ).toBeUndefined();
    }
    const after = h.store.getState().projection!;
    // The picked offer is gone. A different one may already be open (the round-end choice can
    // follow within the 30 ticks), so the run is either resumed or waiting on that next offer.
    const sameOffer =
      after.choice?.candidates.map((c) => c.upgradeDefId).join() ===
      offer!.candidates.map((c) => c.upgradeDefId).join();
    expect(sameOffer).toBe(false);
    expect(after.phase).toBe(after.choice === undefined ? "RUN_ACTIVE" : "LEVEL_UP");
    expect(after.level).toBe(levelAtOffer);
    expect(sim.world.run.runTimeS).toBeGreaterThan(timerAtOffer);
    h.driver.dispose();
  });
});

describe("RunDriver — lifecycle", () => {
  it("starting twice leaves exactly one live run (a repeated mount)", () => {
    const h = createHarness();
    h.driver.start();
    h.driver.start();
    expect(h.renderers.map((r) => r.disposed)).toEqual([true, false]);
    expect(h.scheduler.pendingCount).toBe(1);
    h.driver.dispose();
  });

  it("dispose releases the run, cancels the frame and ignores a later start", () => {
    const h = createHarness();
    h.driver.start();
    h.run(5);
    h.driver.dispose();
    expect(h.renderers[0]!.disposed).toBe(true);
    expect(h.inputs[0]!.disposed).toBe(true);
    expect(h.scheduler.pendingCount).toBe(0);
    h.driver.start();
    expect(h.renderers).toHaveLength(1);
  });

  it("a Retry whose renderer cannot be built is reported through onRestartFailure, not thrown", () => {
    const h = createHarness({ reportRestartFailure: true });
    h.driver.start();
    h.driver.bridge.abandonRun();
    h.run(90);
    const failure = new Error("WebGL context lost");
    h.failNextRenderer(failure);

    expect(() => h.driver.bridge.restartRun()).not.toThrow();

    expect(h.restartFailures).toEqual([failure]);
    // The old run is gone and nothing is left stepping.
    expect(h.renderers[0]!.disposed).toBe(true);
    expect(h.scheduler.pendingCount).toBe(0);
  });

  it("without onRestartFailure a failing Retry propagates, and the first start always throws", () => {
    const h = createHarness();
    const failure = new Error("WebGL is unavailable");
    h.failNextRenderer(failure);
    expect(() => h.driver.start()).toThrow(failure);

    h.driver.start();
    h.failNextRenderer(failure);
    expect(() => h.driver.bridge.restartRun()).toThrow(failure);
  });

  it("an input service that fails to build releases the renderer it was given", () => {
    const h = createHarness();
    const failing = createRunDriver(
      { focus: vi.fn() } as unknown as HTMLElement,
      createRunUiStore(),
      {
        createRenderer: () => {
          const renderer = {
            canvas: {} as HTMLCanvasElement,
            disposed: false,
          } as unknown as RunRenderer & {
            disposed: boolean;
          };
          (renderer as { dispose: () => void }).dispose = () => {
            renderer.disposed = true;
          };
          h.renderers.push(renderer as never);
          return renderer;
        },
        createInput: () => {
          throw new Error("no input");
        },
        reduceMotion: () => false,
        newSeed: () => 1,
        requestFrame: () => 1,
        cancelFrame: () => {},
      },
    );
    expect(() => failing.start()).toThrow("no input");
    expect((h.renderers[0] as unknown as { disposed: boolean }).disposed).toBe(true);
  });
});

describe("RunDriver — the F2 tally feed (08 §8.1)", () => {
  const hit = (target: EntityHandle, amount: number): GameEvent<"DamageDealt"> => ({
    kind: "DamageDealt",
    tick: 1,
    sourceHandle: 999 as EntityHandle,
    targetHandle: target,
    amount,
    overkill: 0,
    element: "Physical" as GameEvent<"DamageDealt">["element"],
    wasCrit: false,
    abilityId: "cinder_bolt" as GameEvent<"DamageDealt">["abilityId"],
  });

  it("fans the sim's events into the tally, split on the player, and publishes it with the projection", () => {
    const h = createHarness();
    h.driver.start();
    const player = playerHandleOf(h.sims[0]!.world)!;
    expect(player).toBeDefined();
    const sink = h.sinks[0]!;
    sink.emit(hit(999 as EntityHandle, 30));
    sink.emit(hit(player, 4));
    sink.emit({ kind: "EntityDied", tick: 1, handle: 999 as EntityHandle, sourceHandle: player });
    h.run(1);
    const tally = h.store.getState().tally;
    expect([tally.damageDealt, tally.damageTaken, tally.kills]).toEqual([30, 4, 1]);
    expect(tally.runSeed).toBe(0xc1a5_51c0);
    h.driver.dispose();
  });

  it("a restart resets the tally to the new run's seed with nothing carried over", () => {
    const h = createHarness();
    h.driver.start();
    h.sinks[0]!.emit(hit(999 as EntityHandle, 30));
    h.run(1);
    h.driver.start();
    h.run(1);
    const tally = h.store.getState().tally;
    expect(tally.damageDealt).toBe(0);
    expect(tally.runSeed).toBe(0x1234_5678);
    h.driver.dispose();
  });

  it("08 §6.3: combat every frame publishes the tally on the projection cadence, not per frame, and keeps one statuses array", () => {
    const h = createHarness();
    h.driver.start();
    h.run(1);
    const sink = h.sinks[0]!;
    const tallies = new Set<unknown>();
    const statuses = new Set<unknown>();
    const unsubscribe = h.store.subscribe((state) => {
      tallies.add(state.tally);
      statuses.add(state.tally.statuses);
    });
    for (let frame = 0; frame < 60; frame += 1) {
      sink.emit(hit(999 as EntityHandle, 1));
      h.run(1);
    }
    unsubscribe();
    expect(h.store.getState().tally.damageDealt).toBeGreaterThan(40);
    // The projection publishes on its heartbeat and its edges, about one frame in six.
    expect(tallies.size, "distinct tally snapshots over 60 frames").toBeLessThanOrEqual(15);
    expect(tallies.size).toBeGreaterThan(0);
    expect(statuses.size, "damage alone never rebuilds the H13 statuses array").toBe(1);
    h.driver.dispose();
  });

  it("a frame with no new events republishes the same snapshot object", () => {
    const h = createHarness();
    h.driver.start();
    h.run(1);
    const first = h.store.getState().tally;
    h.run(3);
    expect(h.store.getState().tally).toBe(first);
    h.driver.dispose();
  });
});

describe("RunDriver — audio (R-31.13, R-31.10, R-31.15)", () => {
  /** A recording mixer behind an engine port that can be switched on later. */
  function audioRig() {
    const plays: Array<{ cue: string; x?: number; z?: number }> = [];
    const paused: boolean[] = [];
    const listeners: number[][] = [];
    const mixer = {
      admits: () => true,
      play: (cue: string, o?: { x?: number; z?: number }) => {
        plays.push({ cue, ...(o?.x === undefined ? {} : { x: o.x, z: o.z! }) });
        return true;
      },
      setPaused: (p: boolean) => paused.push(p),
      setListener: (...args: number[]) => listeners.push(args),
    } as unknown as Mixer;
    let on = true;
    const engine = {
      mixer,
      bindings: EVENT_BINDINGS,
      queueCapacity: 8,
      createLocomotion: () => ({ update() {}, reset() {} }),
    };
    const port: AudioPort = { engine: () => (on ? engine : null) };
    return { plays, paused, listeners, port, setOn: (v: boolean) => (on = v) };
  }

  it("R-31.15: plays an event the sim emitted after the frame it was drawn in, and not before", () => {
    const a = audioRig();
    const h = createHarness({ audio: a.port });
    h.driver.start();
    h.run(2);
    h.sinks[0]!.emit({ kind: "XpCollected", tick: 1, orbValue: 1, totalXp: 1, level: 1 });
    expect(a.plays).toEqual([]);
    h.run(1);
    expect(a.plays).toEqual([{ cue: "xp_pickup" }]);
    h.run(3);
    expect(a.plays).toHaveLength(1);
    h.driver.dispose();
  });

  it("R-31.12: recognises the player in the run's own events: a hit on the player is player_hurt", () => {
    const a = audioRig();
    const h = createHarness({ audio: a.port });
    h.driver.start();
    h.run(1);
    const player = playerHandleOf(h.sims[0]!.world) as EntityHandle;
    h.sinks[0]!.emit({
      kind: "DamageDealt",
      tick: 1,
      sourceHandle: 12345 as EntityHandle,
      targetHandle: player,
      amount: 3,
      overkill: 0,
      element: "physical",
      wasCrit: false,
      abilityId: null,
    } as unknown as GameEvent);
    h.run(1);
    expect(a.plays.map((p) => p.cue)).toContain("player_hurt");
    h.driver.dispose();
  });

  it("R-31.10: sets the listener from the drawn player each frame and ducks the world while paused, restoring on dispose", () => {
    const a = audioRig();
    const h = createHarness({ audio: a.port });
    h.driver.start();
    h.run(3);
    expect(a.listeners.length).toBe(3);
    const player = h.renderers[0]!.draws[2]!.player;
    expect(a.listeners[2]!.slice(0, 2)).toEqual([player.x, player.z]);
    expect(a.paused.at(-1)).toBe(false);
    h.driver.bridge.pause();
    h.run(2);
    expect(a.paused.at(-1)).toBe(true);
    h.driver.dispose();
    expect(a.paused.at(-1)).toBe(false);
  });

  it("R-31.13: queues nothing and does nothing while the engine has not loaded, then works once it has", () => {
    const a = audioRig();
    a.setOn(false);
    const h = createHarness({ audio: a.port });
    h.driver.start();
    h.run(1);
    h.sinks[0]!.emit({ kind: "XpCollected", tick: 1, orbValue: 1, totalXp: 1, level: 1 });
    h.run(2);
    expect(a.plays).toEqual([]);
    a.setOn(true);
    h.sinks[0]!.emit({ kind: "XpCollected", tick: 2, orbValue: 1, totalXp: 2, level: 1 });
    h.run(1);
    expect(a.plays).toEqual([{ cue: "xp_pickup" }]);
    h.driver.dispose();
  });

  it("R-31.13: drops events past the queue capacity", () => {
    const a = audioRig();
    const h = createHarness({ audio: a.port });
    h.driver.start();
    h.run(1);
    for (let i = 0; i < 20; i += 1) {
      h.sinks[0]!.emit({ kind: "XpCollected", tick: 1, orbValue: 1, totalXp: i, level: 1 });
    }
    h.run(1);
    expect(a.plays).toHaveLength(8);
    h.driver.dispose();
  });

  it("R-31.1: is silent and unchanged with no audio port", () => {
    const h = createHarness();
    h.driver.start();
    h.sinks[0]!.emit({ kind: "XpCollected", tick: 1, orbValue: 1, totalXp: 1, level: 1 });
    expect(() => h.run(3)).not.toThrow();
    h.driver.dispose();
  });
});

describe("RunDriver — the beat before an overlay (R-28.9, R-28.12)", () => {
  it("R-28.12: RUN_RESULTS arrives with the results held for the run-end beat, then they open", () => {
    const h = createHarness();
    h.driver.start();
    h.driver.bridge.abandonRun();
    const seen: Array<{ phase: string | null; hold: string; open: boolean; hasResult: boolean }> =
      [];
    h.store.subscribe((state) => {
      seen.push({
        phase: state.projection?.phase ?? null,
        hold: state.hold,
        open: selectResultsOpen(state),
        hasResult: state.result !== null,
      });
    });
    let frames = 0;
    while (h.store.getState().projection?.phase !== "RUN_RESULTS" && frames < 600) {
      h.run(1);
      frames += 1;
    }
    expect(h.store.getState().projection?.phase).toBe("RUN_RESULTS");
    // The frame the phase arrives: the data is there, the overlay is not, and the renderer was cued once.
    expect(h.store.getState().hold).toBe("run_end");
    expect(h.store.getState().result).not.toBeNull();
    expect(selectResultsOpen(h.store.getState())).toBe(false);
    expect(h.renderers[0]!.runEndedCalls).toEqual(["defeat"]);
    // No update ever showed the results screen open while the hold was on.
    expect(seen.filter((s) => s.phase === "RUN_RESULTS" && s.hold === "run_end")).not.toHaveLength(
      0,
    );
    expect(seen.every((s) => !(s.open && s.hold === "run_end"))).toBe(true);

    // Just short of the beat: still held. After it: open, and the renderer was not cued again.
    h.run(Math.floor(RUN_END_BEAT_DEFEAT_S * 60) - 4);
    expect(selectResultsOpen(h.store.getState())).toBe(false);
    h.run(10);
    expect(h.store.getState().hold).toBe("none");
    expect(selectResultsOpen(h.store.getState())).toBe(true);
    expect(h.renderers[0]!.runEndedCalls).toHaveLength(1);
    h.driver.dispose();
  });

  it("R-28.14: the player's death event starts the beat's clock, so a run that reaches RUN_RESULTS a beat later opens its results at once; without it the hold is a whole beat", () => {
    const reach = (diesFirst: boolean) => {
      const h = createHarness();
      h.driver.start();
      if (diesFirst) {
        const player = playerHandleOf(h.sims[0]!.world) as EntityHandle;
        h.sinks[0]!.emit({ kind: "EntityDied", tick: 1, handle: player, sourceHandle: player });
      }
      // The lockout between the death and RUN_RESULTS (R-7.8) is longer than the beat (R-28.14).
      h.run(Math.ceil(RUN_END_BEAT_DEFEAT_S * 60) + 6);
      h.driver.bridge.abandonRun();
      let frames = 0;
      while (h.store.getState().projection?.phase !== "RUN_RESULTS" && frames < 600) {
        h.run(1);
        frames += 1;
      }
      const hold = h.store.getState().hold;
      h.driver.dispose();
      return hold;
    };
    expect(reach(true), "the death was a beat ago: nothing is left to hold").toBe("none");
    expect(reach(false), "control: no death event, a whole beat is held").toBe("run_end");
  });

  it("R-28.9: a level-up opens its overlay only after LEVEL_UP_BEAT_S, with the sim frozen throughout", () => {
    const h = createHarness();
    h.driver.start();
    const sim = h.sims[0]!;
    const legs = [
      { x: 1, y: 0 },
      { x: 0, y: 1 },
      { x: -1, y: 0 },
      { x: 0, y: -1 },
    ];
    for (let i = 0; i < 20_000 && h.store.getState().projection?.choice === undefined; i += 1) {
      h.inputs[0]!.move = legs[Math.floor(i / 240) % legs.length]!;
      h.run(1);
    }
    h.inputs[0]!.move = { x: 0, y: 0 };
    expect(h.store.getState().projection?.choice).toBeDefined();
    expect(h.store.getState().hold).toBe("level_up");
    expect(selectLevelUpOpen(h.store.getState())).toBe(false);
    const timer = sim.world.run.runTimeS;
    // Count the frames the overlay stays shut after its offer reached the store.
    let shut = 0;
    while (!selectLevelUpOpen(h.store.getState()) && shut < 200) {
      h.run(1);
      shut += 1;
    }
    expect(h.store.getState().hold).toBe("none");
    // The projection can trail the phase by a few frames, so only the upper bound is the beat's.
    expect(shut).toBeGreaterThan(0);
    expect(shut).toBeLessThanOrEqual(Math.ceil(LEVEL_UP_BEAT_S * 60) + 1);
    // The pause rule is the sim's and is unchanged: no tick ran during the beat.
    expect(sim.world.run.runTimeS).toBe(timer);
    h.driver.dispose();
  });
});

describe("RunDriver — reward and HUD reaction events (R-28.9, R-28.13)", () => {
  it("a LevelReached cues the renderer and bumps the level counter; an XpCollected cues the renderer only", () => {
    const h = createHarness();
    h.driver.start();
    h.run(1);
    h.sinks[0]!.emit({ kind: "LevelReached", tick: 1, level: 2 } as GameEvent);
    h.sinks[0]!.emit({
      kind: "XpCollected",
      tick: 1,
      orbValue: 9,
      totalXp: 9,
      level: 2,
    } as GameEvent);
    h.run(1);
    expect(h.renderers[0]!.rewards).toEqual([
      [REWARD_KIND.LEVEL_UP, 2],
      [REWARD_KIND.XP_COLLECTED, 9],
    ]);
    expect(selectLevelSeq(h.store.getState())).toBe(1);
    h.driver.dispose();
  });

  it("a hit on the player bumps the hurt counter; an evaded hit and a hit on an enemy do not", () => {
    const h = createHarness();
    h.driver.start();
    h.run(1);
    const player = playerHandleOf(h.sims[0]!.world)!;
    const dealt = (target: EntityHandle, amount: number): GameEvent =>
      ({
        kind: "DamageDealt",
        tick: 1,
        sourceHandle: 1 as EntityHandle,
        targetHandle: target,
        amount,
        overkill: 0,
        element: "Physical",
        wasCrit: false,
        abilityId: null,
      }) as unknown as GameEvent;
    h.sinks[0]!.emit(dealt(999 as EntityHandle, 10));
    h.run(1);
    expect(selectHurtSeq(h.store.getState())).toBe(0);
    h.sinks[0]!.emit(dealt(player, 10));
    h.run(1);
    expect(selectHurtSeq(h.store.getState())).toBe(1);
    h.driver.dispose();
  });
});

describe("RunDriver — leaderboard recording (`17` §15.2)", () => {
  it("records a driven run, with a pause and an abandon, that replays to the same hash", async () => {
    const { decodeTapeBlob, replayTape } = await import("@/app/replay");
    const h = createHarness({ record: true });
    h.driver.start();
    h.inputs[0]!.move = { x: 1, y: 0 };
    h.run(90);
    h.jump(0.05); // a long frame: several ticks under one latched frame
    h.driver.bridge.pause();
    h.run(5);
    h.driver.bridge.resume();
    h.inputs[0]!.move = { x: 0, y: -1 };
    h.run(60);
    expect(await h.driver.finishRecording()).toBeNull(); // not over yet
    h.driver.bridge.abandonRun();
    h.run(10);
    expect(h.sims[0]!.world.run.phase).toBe("RUN_RESULTS");

    const recorded = await h.driver.finishRecording();
    expect(recorded).not.toBeNull();
    const tape = await decodeTapeBlob(recorded!.blob);
    expect(tape.header.runSeed).toBe(0xc1a5_51c0);
    const report = replayTape(tape);
    expect(report.status).toBe("finished");
    expect(report.finalHash).toBe(recorded!.finalHash);
    expect(report.result?.outcome).toBe("abandoned");
    h.driver.dispose();
  });

  it("records nothing unless the host asks for it", async () => {
    const h = createHarness();
    h.driver.start();
    h.run(5);
    expect(await h.driver.finishRecording()).toBeNull();
    h.driver.dispose();
  });
});
