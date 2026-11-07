/**
 * `app/run/create-run-sim` — build one seeded Classic run's `Sim` (`02` §2.1). L6.
 *
 * The composition root is where the sim's injected seams get their real values: the
 * validated content registry (`AGENTS.md` §4: content is checked at load, then trusted), the
 * R-16.1 seeded streams, an event sink, and a clock. `createSim` is pure in these, so two
 * calls with the same setup build the same world.
 *
 * The run is Classic on the first creature the build can start (R-1.3, R-15.8). The clock
 * is the sim's tick counter read live from the world: the fractional accumulator belongs to
 * the L3 driver (`02` §3.1), so it is reported as `0` here.
 */

import { loadContent } from "@/content/registry";
import type { ContentRegistry } from "@/content/registry";
import type { RunMode } from "@/core/content-enums";
import type { EventSink } from "@/core/contracts";
import { createRngStreams } from "@/core/rng";
import type { SimClock } from "@/core/time";
import { createSim, type Sim, type SimDeps } from "@/sim";

/** What a run is built from. The seed is the only field that changes between Retry runs. */
export interface RunSetup {
  /** R-1.2: a u32. */
  readonly runSeed: number;
  /** R-1.3. */
  readonly mode: RunMode;
  /** R-15.8: the creature the run starts as. */
  readonly creatureId: string;
  /** The starting difficulty. */
  readonly difficulty: "Easy" | "Normal" | "Hard";
}

/** The P1 run: Classic, the first startable creature, Normal difficulty. */
export const P1_RUN_SETUP: Omit<RunSetup, "runSeed"> = {
  mode: "classic",
  creatureId: "emberling",
  difficulty: "Normal",
};

/** A sink that drops events, for runs whose caller reads only the phase and the result. */
const DROP_EVENTS: EventSink = { emit: () => {} };

let sharedContent: ContentRegistry | null = null;

/** The authored content, validated once per page and shared by every run. */
export function loadRunContent(): ContentRegistry {
  sharedContent ??= loadContent();
  return sharedContent;
}

/** Build a fresh sim for `setup`, publishing its events to `events`. Throws if the content fails validation. */
export function createRunSim(
  setup: RunSetup,
  content: ContentRegistry = loadRunContent(),
  events: EventSink = DROP_EVENTS,
): Sim {
  // The clock must report the world's tick, which does not exist until `createSim` returns;
  // the closure reads it lazily.
  let sim: Sim | null = null;
  const clock: SimClock = {
    get tick(): number {
      return sim?.world.tick ?? 0;
    },
    accumulator: 0,
  };
  const deps: SimDeps = {
    rng: { create: (runSeed: number) => createRngStreams(runSeed) },
    clock,
    content,
    events,
    config: {
      mode: setup.mode,
      difficulty: setup.difficulty,
      creatureId: setup.creatureId,
      runSeed: setup.runSeed,
      metaStats: {},
    },
  };
  sim = createSim(deps);
  return sim;
}
