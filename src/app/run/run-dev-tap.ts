/**
 * `app/run/run-dev-tap` — the optional tap the dev admin overlay installs on the run driver
 * (`DECISIONS.md` D-541).
 *
 * The tap is how overrides and debug commands reach a run **at a tick boundary** and nowhere
 * else: the driver asks it to run each tick (so a command lands between two `stepSimulation`
 * calls, never inside one), to scale the frame delta (time scale, hold), and to adjust the
 * setup a new run is built from. The overlay's panel never touches the sim; it queues work for
 * the tap and reads the view-model the tap publishes.
 *
 * Production installs no tap, so the driver's path is the one it always had.
 */

import type { InputFrame } from "@/core/input";
import type { RunRenderer } from "@/render/scene";
import type { Sim } from "@/sim";
import type { SeededRunSetup } from "./create-run-sim";

/** What the driver lets the tap do with the run that was just built. */
export interface RunDevHandle {
  /** The live sim. The tap reads it and writes only through the sim's own writers, at a tick boundary. */
  readonly sim: Sim;
  /** The run's renderer, for the readout of what it drew (`stats`, `post`). Read only. */
  readonly renderer: Pick<RunRenderer, "stats" | "post">;
  /** Build a fresh run (a new seed unless the tap's setup adjustment fixes one). */
  restart(): void;
  /** Ask for the pointer lock (a user gesture's job). */
  requestPointerLock(): void;
}

/** The tap. Every member is called by the run driver only. */
export interface RunDevTap {
  /** A run was built. */
  runStarted(run: RunDevHandle): void;
  /** The run was disposed. */
  runEnded(): void;
  /** Adjust the setup (seed, class, map) the next run is built from. */
  adjustSetup(setup: SeededRunSetup): SeededRunSetup;
  /**
   * Once per frame, before the tick batch: apply queued commands and overrides. Returns the
   * factor on the frame delta (`0` holds the sim) and a count of single steps to run now.
   */
  beforeFrame(sim: Sim): { readonly timeScale: number; readonly stepTicks: number };
  /** Before each tick of the batch, at the tick boundary: per-tick modifiers (god mode, freeze). */
  beforeTick(sim: Sim): void;
  /** After each tick: the tap times the step. */
  afterTick(sim: Sim): void;
  /** After the frame's ticks: publish the view-model. `frameMs` is the wall-clock frame time. */
  afterFrame(sim: Sim, frameMs: number): void;
  /** Whether losing the pointer lock should not pause the game (the panel is open). */
  suppressLockPause(): boolean;
}

let installed: RunDevTap | null = null;

/** The installed tap, or `null` (always `null` in production). */
export function currentRunDevTap(): RunDevTap | null {
  return installed;
}

/** Install the tap (dev only); pass `null` to remove it. */
export function installRunDevTap(tap: RunDevTap | null): void {
  installed = tap;
}

/** Re-exported for the tap's single-step: the latched frame the driver sampled. */
export type { InputFrame };
