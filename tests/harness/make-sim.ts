/**
 * `tests/harness/make-sim` — the headless sim factory wrapper over `createSim`
 * (14-testing.md §3, "Headless sim factory"; `02` §10.1; R-14.12, charter §2.6).
 *
 * **This is a typed shell at M0.** `createSim` and the `Sim` type do not exist
 * yet — `15-roadmap.md` §5 M1 owns `src/sim/**`, and Task 5 shipped only the
 * `content/registry` seam. What this file does today is declare the harness
 * surface every later milestone's tests are written against, and refuse to run:
 * `makeSim` throws a named "not available until M1" error rather than returning
 * a stub that pretends to step a simulation. A fake sim would let M1's tests
 * build on a lie (AGENTS.md §5 — no fake functionality).
 *
 * When M1 lands `createSim`, this file's body becomes: build the sim from the
 * injected `content`/`runSeed`/`mode`/`creatureId`/`difficulty` deps, and return
 * `{ sim, input, step, hash, read, drainEvents }` per `02` §10.1. The types below
 * are already that shape, so call sites written now need no change.
 */

import type { ContentRegistry } from "@/content/registry";
import type { RunMode } from "@/core/content-enums";
import type { GameEvent } from "@/core/events";
import type { FixtureSpec } from "./content-fixture";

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
}

/**
 * The harness `makeSim` returns (`02` §10.1). `sim`/`read`/`hash` are typed as
 * `unknown`-free opaque handles only where the sim's own types will replace them
 * at M1; `step`/`drainEvents` already take and return core types.
 */
export interface SimHarness {
  /** The opaque sim handle (`Sim` at M1). */
  readonly sim: unknown;
  /** Advance `n` whole ticks; optionally driven by an input tape (R-14.8). */
  step(n: number, tape?: { at(seq: number): import("@/core/input").InputFrame }): void;
  /** The R-16.5 state hash at the current tick. */
  hash(): bigint;
  /** The completed tick event buffer(s) (`02` §8.3). */
  drainEvents(): GameEvent[];
}

/**
 * Build a headless sim. **Not available at M0**: `createSim` lands at M1. This
 * throws rather than returning a partial harness.
 */
export function makeSim(_opts: SimHarnessOptions): SimHarness {
  void _opts;
  throw new Error(
    "makeSim: not available until M1 — src/sim/** and createSim land with " +
      "15-roadmap.md §5 M1. M0 ships the harness surface (this file), not a sim.",
  );
}
