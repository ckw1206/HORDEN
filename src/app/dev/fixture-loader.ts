/**
 * `app/dev/fixture-loader` — headless scene setup by fixture name
 * (`15-roadmap.md` §3.2). L6.
 *
 * A **fixture** is a named run-start configuration: a seed, mode, difficulty and
 * creature id. The loader turns a name into a live `Sim` by calling
 * `createSim(deps)` with the real RNG factory, a manual clock and an empty
 * content registry. It is the dev surface's replacement for a bespoke throwaway
 * script (`15` §3.2's use 2: "Without a debug surface, every intermediate check
 * is a bespoke throwaway script").
 *
 * **Scope.** M1's world holds a player capsule and no content
 * (`15` §5 M1 Non-goals), so every fixture is content-free and the registry is
 * an empty, versioned stub. When content substores land, a fixture gains a real
 * registry and its name gains meaning; the loader's shape does not change.
 *
 * **No gameplay shortcut.** Loading a fixture is a *seeded setup* — a
 * manufactured starting state — never a rule-skipping cheat (`15` §3.2:
 * "Spawning a specific elite by fixture is legal (it is a seeded setup); giving
 * the player permanent i-frames is not").
 */

import { createSim, type Sim, type SimDeps } from "@/sim";
import { buildContentRegistry, type ContentRegistry } from "@/content/registry";
import { createRngStreams } from "@/core/rng";
import type { SimClock } from "@/core/time";
import type { RunMode } from "@/core/content-enums";
import type { EventSink } from "@/core/contracts";

/** A named run-start configuration the loader can build. */
export interface DevFixture {
  /** The fixture's stable name, used as the loader key. */
  readonly name: string;
  /** The run seed (u32) the RNG streams are seeded from (R-1.2, R-16.1). */
  readonly runSeed: number;
  /** The run mode (R-1.3). */
  readonly mode: RunMode;
  /** The starting difficulty (`02` §10.1). */
  readonly difficulty: "Easy" | "Normal" | "Hard";
  /** The creature the run starts as (R-15.8). */
  readonly creatureId: string;
}

/** The content version every M1 dev fixture folds into its hash seed (R-16.8). */
export const DEV_FIXTURE_CONTENT_VERSION = "dev-fixture-m1";

/** An empty, versioned content registry — M1's world has no content (`15` §5 M1). */
function emptyContent(): ContentRegistry {
  return buildContentRegistry({ contentVersion: DEV_FIXTURE_CONTENT_VERSION, stores: {} });
}

/** A sink that drops events; the dev surface does not read lane S. */
function nullSink(): EventSink {
  return { emit: () => {} };
}

/**
 * The manual `SimClock` the dev entry injects (R-14.12). Like the node suite's
 * fixed clock, it has no wall-clock source at all (`02` §2.3): the dev surface
 * is a debug instrument, and a debug instrument that read real time would make
 * its observations irreproducible. Whole ticks leave no fractional leftover, so
 * `accumulator` stays 0 (`02` §3.1: the accumulator is L3's, not sim state).
 */
export interface ManualClock extends SimClock {
  /** Advance the tick counter by exactly `n` whole ticks (n ≥ 0 integer). */
  step(n: number): void;
}

/** Build the manual clock the dev fixture sims use. */
export function createManualClock(): ManualClock {
  let tick = 0;
  return {
    get tick(): number {
      return tick;
    },
    get accumulator(): number {
      return 0;
    },
    step(n: number): void {
      if (!Number.isInteger(n) || n < 0) {
        throw new RangeError(`manual clock: step must advance whole non-negative ticks, got ${n}`);
      }
      tick += n;
    },
  };
}

/**
 * The built-in M1 fixtures. Two named fixtures exist so the hash-diff view has a
 * *pair* to compare: `golden` is the baseline, and `golden-mutated` is the same
 * config deliberately diverged — but divergence cannot come from the config
 * alone (a different seed is a different run, not a corrupted tick). The
 * corruption is applied by the host, not baked into the fixture; these two names
 * therefore describe *the same* run and the host's `corrupt` control mutates one
 * tick of the second. Both are declared explicitly rather than generated, so the
 * fixture set is reproducible from source (`14` §3).
 */
export const DEV_FIXTURES: readonly DevFixture[] = [
  {
    name: "golden",
    runSeed: 0x5eed0001,
    mode: "classic",
    difficulty: "Normal",
    creatureId: "fix_creature",
  },
];

/** Look up a built-in fixture by name. */
export function fixtureByName(name: string): DevFixture {
  const fixture = DEV_FIXTURES.find((f) => f.name === name);
  if (fixture === undefined) {
    throw new Error(
      `dev fixture: no fixture named "${name}" (known: ${DEV_FIXTURES.map((f) => f.name).join(", ")})`,
    );
  }
  return fixture;
}

/**
 * A fixture's live run: the `Sim` and the manual clock the host advances
 * alongside it. The clock is returned rather than hidden inside the sim because
 * the host owns stepping (`15` §3.2: stepping drives `stepSimulation`).
 */
export interface FixtureRun {
  /** The built sim. */
  readonly sim: Sim;
  /** The manual clock, advanced by the same tick count as the sim. */
  readonly clock: ManualClock;
}

/**
 * Build a fresh `FixtureRun` for a fixture. Pure in the fixture: the same
 * fixture builds the same world (`02` §2.1).
 */
export function buildFixtureSim(fixture: DevFixture, content = emptyContent()): FixtureRun {
  const clock = createManualClock();
  const deps: SimDeps = {
    rng: { create: (runSeed: number) => createRngStreams(runSeed) },
    clock,
    content,
    events: nullSink(),
    config: {
      mode: fixture.mode,
      difficulty: fixture.difficulty,
      creatureId: fixture.creatureId,
      runSeed: fixture.runSeed,
      // A fixture names no profile, so its run carries no permanent upgrades (R-15.13).
      metaStats: {},
    },
  };
  return { sim: createSim(deps), clock };
}
