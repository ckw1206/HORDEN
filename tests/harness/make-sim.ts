/**
 * `tests/harness/make-sim` — the headless sim factory wrapper over `createSim`
 * (14-testing.md §3, "Headless sim factory"; `02` §10.1; R-14.12, charter §2.6).
 *
 * `createSim` exists (`15-roadmap.md` §5), so this file builds a real sim from the
 * injected `content`/`runSeed`/`mode`/`creatureId`/`difficulty` deps and returns
 * `{ sim, step, hash, drainEvents }`. The declared types are `02` §10.1's shape,
 * so call sites written at M0 needed no change.
 *
 * `step(n, tape?)` advances `n` whole ticks (R-14.12). With a tape it feeds one
 * frame per tick through `stepSimulation(sim, 1, frame)` — the R-14.8 replay
 * path — and without one it latches the world's current frame.
 *
 * `hash()` returns the `R-16.5` state hash at the current tick. M1's world holds
 * a player capsule and no progression row, so level/XP reach the hash as the
 * documented M1 default (`{ level: 1, xp: 0 }`); the progression systems that
 * change them land with their milestone.
 *
 * **Scope note (`02` §10.1 vs the M0 shell).** `02` §10.1 also lists a `read:
 * SimReader` member. No `SimReader` type exists anywhere in the design set or
 * `src/` (checked: `grep -rn SimReader`), and M1's world carries no component
 * stores to read over, so implementing it would mean inventing a cross-boundary
 * type with no owner and a surface with nothing behind it — fake functionality
 * (`AGENTS.md` §5). It is therefore **not** in this harness, and the mismatch is
 * reported in the task report rather than silently conformed to (the brief's own
 * instruction for a shell/`14` §3 disagreement).
 */

import { createSim, stepSimulation, type Sim, type SimDeps } from "@/sim";
import { stateHash } from "@/sim/hash";
import { createRngStreams } from "@/core/rng";
import type { ContentRegistry } from "@/content/registry";
import type { RunMode } from "@/core/content-enums";
import type { EventKind, GameEvent } from "@/core/events";
import type { EventSink } from "@/core/contracts";
import type { InputFrame } from "@/core/input";
import { createFixedClock } from "./clock-fixture";
import type { FixtureSpec } from "./content-fixture";
import { answerOpenLevelUp } from "./level-up-responder";

/** The difficulty ladder a run starts at (`02` §10.1). */
export type Difficulty = "Easy" | "Normal" | "Hard";

/** The options `makeSim` takes, matching `02` §10.1's `HarnessOptions`. */
export interface SimHarnessOptions {
  /** A real registry, or a `FixtureSpec` builder — either mode of `02` §10.2. */
  readonly content: ContentRegistry | FixtureSpec;
  /** The run seed (u32) the RNG streams are seeded from (R-16.1). */
  readonly runSeed: number;
  /** The run mode (R-1.3). */
  readonly mode: RunMode;
  /** The creature the run starts as (R-15.8). */
  readonly creatureId: string;
  /** The starting difficulty (`02` §10.1). */
  readonly difficulty: Difficulty;
  /** Render-motion reduction (R-11.5); irrelevant to a headless sim, carried for parity. */
  readonly reduceMotion?: boolean;
  /** The Challenge laid over the run (R-1.17); absent means none. */
  readonly challengeId?: string;
  /**
   * Answer every open level-up screen with a skip after each tick, standing in for
   * the level-up UI the sim does not have yet (`./level-up-responder`). Off by
   * default: without it a run that levels up waits in `LEVEL_UP` (`R-9.8`).
   */
  readonly answerLevelUps?: boolean;
}

/**
 * The harness `makeSim` returns (`02` §10.1). `sim` is the real `Sim` handle;
 * `step`/`hash`/`drainEvents` are the driving and inspection surface.
 */
export interface SimHarness {
  /** The sim handle (`02` §2.1). */
  readonly sim: Sim;
  /** Advance `n` whole ticks; optionally driven by an input tape (R-14.8). */
  step(n: number, tape?: { at(seq: number): InputFrame }): void;
  /** The R-16.5 state hash at the current tick. */
  hash(): bigint;
  /** The completed tick event buffer(s), drained and cleared (`02` §8.3). */
  drainEvents(): GameEvent[];
}

/**

/**
 * A capturing, drainable `EventSink` (lane S, `02` §8.1). The sim's event seam
 * is injected, never imported, so a harness owned this sink and can hand the
 * completed buffer to `drainEvents`.
 */
function capturingSink(): { sink: EventSink; drain: () => GameEvent[] } {
  let buffer: GameEvent[] = [];
  return {
    sink: {
      emit<K extends EventKind>(event: GameEvent<K>): void {
        buffer.push(event);
      },
    },
    drain(): GameEvent[] {
      const drained = buffer;
      buffer = [];
      return drained;
    },
  };
}

/**
 * Build a headless sim from `opts` (`02` §10.1). The RNG streams come from the
 * real R-16.1 factory (`createRngStreams`) rather than a fixture-local PRNG, so
 * the replay hash depends on the same seeding the sim will use in production.
 * The clock is the manual fixed clock (R-14.12), so no wall time enters.
 */
export function makeSim(opts: SimHarnessOptions): SimHarness {
  const content = "build" in opts.content ? opts.content.build() : opts.content;
  const { sink, drain } = capturingSink();

  const config: SimDeps["config"] = {
    mode: opts.mode,
    difficulty: opts.difficulty,
    creatureId: opts.creatureId,
    runSeed: opts.runSeed,
    metaStats: {},
    // `exactOptionalPropertyTypes` forbids an explicit `undefined`, so an absent
    // `reduceMotion` stays absent rather than becoming a present-undefined key.
    ...(opts.reduceMotion === undefined ? {} : { reduceMotion: opts.reduceMotion }),
    ...(opts.challengeId === undefined ? {} : { challengeId: opts.challengeId }),
  };

  const deps: SimDeps = {
    rng: { create: (runSeed: number) => createRngStreams(runSeed) },
    clock: createFixedClock(),
    content,
    events: sink,
    config,
  };

  const sim = createSim(deps);

  return {
    sim,
    step(n: number, tape?: { at(seq: number): InputFrame }): void {
      if (tape === undefined && opts.answerLevelUps !== true) {
        // No tape: latch the world's current frame for the whole advance.
        stepSimulation(sim, n, sim.world.input);
        return;
      }
      for (let i = 0; i < n; i++) {
        // One frame per tick, taken by `seq` (R-14.6, R-14.8), or the latched
        // frame when there is no tape.
        stepSimulation(sim, 1, tape === undefined ? sim.world.input : tape.at(sim.world.tick));
        if (opts.answerLevelUps === true) answerOpenLevelUp(sim);
      }
    },
    hash(): bigint {
      return stateHash(sim.world);
    },
    drainEvents(): GameEvent[] {
      return drain();
    },
  };
}
