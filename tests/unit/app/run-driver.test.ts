/**
 * `app/run/run-driver` with a real sim and fake browser seams (renderer, input, frame
 * scheduling). Rules: R-14.6 (one latched input frame per rendered frame, reaching every
 * tick), R-2.12 (the snapshot is published with the loop's alpha and drawn each frame), R-14.5
 * (a hidden page pauses), R-14.9 (a pointer-lock exit pauses), R-1.11 (the frozen result
 * reaches the store), R-1.2 (Retry builds a new seeded run), and the module-global-velocity
 * constraint: never two sims stepping at once.
 */
import { describe, expect, it, vi } from "vitest";
import { createRunDriver, createRunSim, P1_RUN_SETUP, type RunDriverDeps } from "@/app/run";
import type { RenderSnapshot } from "@/core/contracts";
import type { InputFrame } from "@/core/input";
import type { InputService, InputServiceDeps } from "@/services/input";
import type { RunRenderer } from "@/render/scene";
import type { Sim } from "@/sim";
import { createRunUiStore } from "@/ui";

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
  disposed: boolean;
  phases: string[];
}

function createHarness() {
  const scheduler = createScheduler();
  const renderers: Array<RunRenderer & { draws: RenderSnapshot[]; disposed: boolean }> = [];
  const inputs: FakeInput[] = [];
  const sims: Sim[] = [];
  const seeds = [0xc1a5_51c0, 0x1234_5678, 0x0bad_f00d];
  let seedIndex = 0;

  const deps: RunDriverDeps = {
    createRenderer: () => {
      const draws: RenderSnapshot[] = [];
      const renderer = {
        canvas: {} as HTMLCanvasElement,
        draws,
        disposed: false,
        draw(snapshot: Readonly<RenderSnapshot>) {
          draws.push({ ...snapshot, entities: snapshot.entities.slice() });
        },
        resize() {},
        dispose() {
          renderer.disposed = true;
        },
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
        sampleFrame() {
          frame.move.x = input.move.x;
          frame.move.y = input.move.y;
          frame.seq += 1;
          return frame;
        },
        setSessionPhase(phase) {
          input.phases.push(phase);
        },
        setCamSensitivity() {},
        requestPointerLock: () => Promise.resolve(),
        dispose() {
          input.disposed = true;
        },
      };
      inputs.push(input);
      return input;
    },
    newSeed: () => seeds[seedIndex++]!,
    buildSim: (runSeed) => {
      const sim = createRunSim({ ...P1_RUN_SETUP, runSeed });
      sims.push(sim);
      return sim;
    },
    requestFrame: (callback) => scheduler.request(callback),
    cancelFrame: (token) => scheduler.cancel(token),
  };

  const store = createRunUiStore();
  const driver = createRunDriver({ focus: vi.fn() } as unknown as HTMLElement, store, deps);
  let clock = 0;
  /** Advance `frames` rendered frames of real time. */
  const run = (frames: number): void => {
    for (let i = 0; i < frames; i += 1) {
      clock += FRAME_MS;
      scheduler.flush(clock);
    }
  };
  return { driver, store, scheduler, renderers, inputs, sims, run };
}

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
        newSeed: () => 1,
        requestFrame: () => 1,
        cancelFrame: () => {},
      },
    );
    expect(() => failing.start()).toThrow("no input");
    expect((h.renderers[0] as unknown as { disposed: boolean }).disposed).toBe(true);
  });
});
