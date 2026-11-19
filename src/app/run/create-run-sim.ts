/**
 * `app/run/create-run-sim` — build one seeded Classic run's `Sim` (`02` §2.1). L6.
 *
 * The composition root is where the sim's injected seams get their real values: the
 * validated content registry (`AGENTS.md` §4: content is checked at load, then trusted), the
 * R-16.1 seeded streams, an event sink, and a clock. `createSim` is pure in these, so two
 * calls with the same setup build the same world.
 *
 * The run's mode, creature and difficulty come from the hub's {@link RunSetup}. The clock
 * is the sim's tick counter read live from the world: the fractional accumulator belongs to
 * the L3 driver (`02` §3.1), so it is reported as `0` here.
 */

import { CHARACTER_DEFS } from "@/content/creatures";
import { loadContent } from "@/content/registry";
import type { ContentRegistry } from "@/content/registry";
import type { EventSink, MetaUpgradeId, RunSetup } from "@/core/contracts";
import { createRngStreams } from "@/core/rng";
import type { SimClock } from "@/core/time";
import { createSim, type Sim, type SimDeps } from "@/sim";
import { metaStatsFromLevels } from "@/sim/progression";
import type { TreeAllocation } from "@/content/skill-trees";
import { foldBuild } from "@/sim/build";
import type { GearLevelled } from "@/content/gear";

/**
 * What a run is built from: the hub's {@link RunSetup} and a seed. The seed is the only
 * field that changes between Retry runs.
 */
export interface SeededRunSetup extends RunSetup {
  /** R-1.2: a u32. */
  readonly runSeed: number;
}

/**
 * A fixed Classic setup for headless drivers and tests. The shipped app never reads it:
 * a run's setup comes from the hub (`08` §5.3).
 */
export const P1_RUN_SETUP: RunSetup = {
  mode: "classic",
  creatureId: "emberling",
  difficulty: "Normal",
};

/** What a run is built with beyond its {@link SeededRunSetup}: the profile and the settings. */
export interface RunBuildOptions {
  /**
   * The creature ids the profile owns (R-15.7). Supplied, a creature outside the list or
   * with no record cannot start a run ({@link RunStartRefusedError}); absent, there is no
   * profile gate (a headless run).
   */
  readonly ownedCreatureIds?: readonly string[];
  /**
   * `R-15.5` — the profile's durable upgrade levels. The run's `metaStats` is built from them
   * once, by `metaStatsFromLevels`, when the sim is built, and is a run constant after that
   * (`R-15.13`, `R-18.15`). Absent, the run carries no permanent upgrades: a headless run.
   * Dev labs build their own sims and pass an empty record.
   */
  readonly metaLevels?: Readonly<Partial<Record<MetaUpgradeId, number>>>;
  /**
   * `R-23.15` — the items the run's class has equipped, each at its current level. They are
   * folded once, here, into `RunConfig.buildEntries` and `RunConfig.weaponType` and are a run
   * constant after that (`R-22.8`): the sim never reads the inventory. Absent, the run carries
   * no gear.
   */
  readonly equippedGear?: readonly GearLevelled[];
  /**
   * `R-22.8` — the ranks the run's class holds in its skill tree, node id to rank (the start node is
   * implicit). They are folded with the gear into `RunConfig.buildEntries` and
   * `RunConfig.heartwoods` and are a run constant after that. Absent, the run carries no tree.
   */
  readonly allocatedNodes?: TreeAllocation;
  /** R-14.11: reaches the sim only through the boss intro length (R-4.6). */
  readonly reduceMotion?: boolean;
}

/** A run that may not start: its creature is unknown or not owned (R-15.7). */
export class RunStartRefusedError extends Error {
  constructor(
    readonly creatureId: string,
    readonly reason: "unknown" | "locked",
  ) {
    super(`A run cannot start as "${creatureId}": the creature is ${reason} (R-15.7).`);
    this.name = "RunStartRefusedError";
  }
}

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
  setup: SeededRunSetup,
  content: ContentRegistry = loadRunContent(),
  events: EventSink = DROP_EVENTS,
  options: RunBuildOptions = {},
): Sim {
  if (options.ownedCreatureIds !== undefined) {
    if (!CHARACTER_DEFS.some((def) => def.id === setup.creatureId)) {
      throw new RunStartRefusedError(setup.creatureId, "unknown");
    }
    if (!options.ownedCreatureIds.includes(setup.creatureId)) {
      throw new RunStartRefusedError(setup.creatureId, "locked");
    }
  }
  const classId = CHARACTER_DEFS.find((def) => def.id === setup.creatureId)?.classId;
  const gear =
    classId === undefined ||
    (options.equippedGear === undefined && options.allocatedNodes === undefined)
      ? undefined
      : foldBuild(classId, options.equippedGear ?? [], options.allocatedNodes ?? {});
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
      ...(options.ownedCreatureIds === undefined
        ? {}
        : { ownedCreatureIds: options.ownedCreatureIds }),
      runSeed: setup.runSeed,
      metaStats: metaStatsFromLevels(options.metaLevels ?? {}),
      ...(gear === undefined || gear.buildEntries.length === 0
        ? {}
        : { buildEntries: gear.buildEntries }),
      ...(gear?.weaponType === undefined ? {} : { weaponType: gear.weaponType }),
      ...(gear === undefined || gear.heartwoods.length === 0
        ? {}
        : { heartwoods: gear.heartwoods }),
      ...(gear === undefined || gear.tunings.length === 0 ? {} : { buildTunings: gear.tunings }),
      ...(gear === undefined || gear.guaranteedOffers.length === 0
        ? {}
        : { guaranteedOffers: gear.guaranteedOffers }),
      ...(options.reduceMotion === undefined ? {} : { reduceMotion: options.reduceMotion }),
      ...(setup.challengeId === undefined ? {} : { challengeId: setup.challengeId }),
      ...(setup.mapId === undefined ? {} : { mapId: setup.mapId }),
    },
  };
  sim = createSim(deps);
  return sim;
}
