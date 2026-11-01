import { describe, expect, it } from "vitest";
import { createSim, stepSimulation, type SimDeps } from "@/sim";
import {
  STREAM_CHOICE,
  STREAM_COMBAT,
  STREAM_COSMETIC,
  STREAM_LOOT,
  STREAM_SIM,
  type Rng,
  type RngFactory,
  type RngStreamName,
  type RngStreams,
} from "@/core/rng";
import type { EventKind, GameEvent } from "@/core/events";
import type { EventSink } from "@/core/contracts";
import { createFixtureSpec } from "../../harness/content-fixture";
import { createFixedClock } from "../../harness/clock-fixture";
import type { InputFrame } from "@/core/input";

// Task 3 (charter §2.6, 02 §2.1/§2.3, R-14.12): createSim(deps) and
// stepSimulation(sim, dtTicks, input) are the only entry points that build and
// advance a world. Deps are injected, never global, so two Sim instances in one
// process are independent and the sim runs headless (no DOM, no WebGL, no
// timers). This suite runs under the node environment Vitest selects by default;
// nothing here touches `document`, `window`, `three` or `react`.

/** A minimal deterministic stream: the fixture-local generator, not R-16.1. */
function stream(seed: number): Rng {
  let state = seed >>> 0;
  return {
    nextU32(): number {
      // xorshift32 — fixture-only, deterministic, never a production PRNG.
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      return state >>> 0;
    },
    nextFloat(): number {
      return this.nextU32() / 2 ** 32;
    },
  };
}

/** A stub `RngFactory` building five independent named streams from the seed. */
function rngFactory(): RngFactory {
  return {
    create(runSeed: number): RngStreams {
      const names: readonly RngStreamName[] = [
        STREAM_SIM,
        STREAM_COMBAT,
        STREAM_LOOT,
        STREAM_CHOICE,
        STREAM_COSMETIC,
      ];
      const streams = {} as Record<RngStreamName, Rng>;
      names.forEach((name, i) => {
        streams[name] = stream(runSeed + i + 1);
      });
      return streams as RngStreams;
    },
  };
}

/** A capturing `EventSink` — proves the sink is injected, not imported. */
function capturingSink(): { sink: EventSink; events: GameEvent[] } {
  const events: GameEvent[] = [];
  return {
    sink: {
      emit<K extends EventKind>(event: GameEvent<K>): void {
        events.push(event);
      },
    },
    events,
  };
}

const NEUTRAL_INPUT: InputFrame = {
  move: { x: 0, y: 0 },
  aimYaw: 0,
  aimPitch: 0,
  buttons: 0,
  pressed: 0,
  seq: 0,
};

function deps(overrides: Partial<SimDeps> = {}): SimDeps {
  return {
    rng: rngFactory(),
    clock: createFixedClock(),
    content: createFixtureSpec().build(),
    events: capturingSink().sink,
    config: {
      mode: "classic",
      difficulty: "Normal",
      creatureId: "fix_creature",
      runSeed: 12345,
      metaStats: {},
    },
    ...overrides,
  };
}

describe("sim/bootstrap createSim + stepSimulation", () => {
  it("constructs from injected deps and steps whole ticks with no DOM", () => {
    const sim = createSim(deps());
    expect(sim.world.tick).toBe(0);

    stepSimulation(sim, 5, NEUTRAL_INPUT);
    expect(sim.world.tick).toBe(5);
    expect(sim.world.run).toBeDefined();
  });

  it("dtTicks of 0 is a no-op", () => {
    const sim = createSim(deps());
    stepSimulation(sim, 3, NEUTRAL_INPUT);
    const before = sim.world.tick;
    stepSimulation(sim, 0, NEUTRAL_INPUT);
    expect(sim.world.tick).toBe(before);
  });

  it("two sims from the same seed and deps are independent (no cross-talk)", () => {
    const a = createSim(deps());
    const b = createSim(deps());

    stepSimulation(a, 7, NEUTRAL_INPUT);
    expect(a.world.tick).toBe(7);
    expect(b.world.tick).toBe(0);

    stepSimulation(b, 2, NEUTRAL_INPUT);
    expect(b.world.tick).toBe(2);
    expect(a.world.tick).toBe(7);
  });

  it("rejects a non-integer or negative dtTicks rather than silently rounding", () => {
    const sim = createSim(deps());
    expect(() => stepSimulation(sim, 1.5, NEUTRAL_INPUT)).toThrow();
    expect(() => stepSimulation(sim, -1, NEUTRAL_INPUT)).toThrow();
  });

  it("runs headless: no `document`, `window` or WebGL in the test environment", () => {
    // The whole point of the seam (02 §2.3, R-14.12): the sim must construct and
    // step with no browser. This assertion proves the environment this suite runs
    // in — if Vitest loaded jsdom, `document`/`window` would exist and this fails.
    expect(typeof document).toBe("undefined");
    expect(typeof window).toBe("undefined");

    const sim = createSim(deps());
    stepSimulation(sim, 10, NEUTRAL_INPUT);
    expect(sim.world.tick).toBe(10);
  });

  it("injected seams are per-sim, not module globals: worlds are distinct objects", () => {
    const a = createSim(deps());
    const b = createSim(deps());

    // If a seam read a module-global singleton, the two sims would share the
    // world/queues/handles. Assert they do not, object-for-object.
    expect(a.world).not.toBe(b.world);
    expect(a.world.handles).not.toBe(b.world.handles);
    expect(a.world.queues.destroy).not.toBe(b.world.queues.destroy);

    a.world.handles.alloc();
    // M6-CAPABILITY: a fresh world now allocates the PLAYER entity inside
    // `bootstrapSim`, so slot 1 is already taken before this test allocates
    // anything — `alloc()` here is the second live entity, not the first. The
    // count is asserted exactly rather than as `> 0`, because the exact number is
    // what proves each sim owns its own handles table: a shared global would make
    // `b` read 2 as well.
    expect(a.world.handles.liveCount).toBe(2);
    expect(b.world.handles.liveCount).toBe(1);
    // The per-sim independence claim, stated directly: the allocation above moved
    // only `a`.
    expect(a.world.handles.liveCount).not.toBe(b.world.handles.liveCount);
  });

  it("advances runTimeS at the fixed step rate in RUN_ACTIVE (R-1.15, R-1.1)", () => {
    const sim = createSim(deps());
    expect(sim.world.run.phase).toBe("RUN_ACTIVE");
    stepSimulation(sim, 60, NEUTRAL_INPUT);
    // 60 whole ticks of 1/60 s is exactly one second of run time.
    expect(sim.world.run.runTimeS).toBeCloseTo(1, 12);
  });

  it("folds the injected ContentRegistry version into the world (R-16.8)", () => {
    const content = createFixtureSpec().creature("fix_creature", {}).build();
    const sim = createSim(deps({ content }));
    expect(sim.world.contentVersion).toBe(content.contentVersion);
  });
});
