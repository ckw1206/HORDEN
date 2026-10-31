/**
 * `app/dev/debug-host` — the dev overlay's producer and controls
 * (`15-roadmap.md` §3.2, §5 M1 T9). L6.
 *
 * The host holds one `Sim`, packs the {@link DebugViewModel} the overlay reads,
 * and exposes the overlay's controls. It is the **driver** the hard constraint
 * requires: `step` calls `stepSimulation(sim, dtTicks, input)` — it never
 * mutates sim state (`15` §3.2: "Debug stepping is a *driver* of
 * `stepSimulation` … not a mutation of sim state"). `pause`/`resume` toggle the
 * host's own automatic-stepping flag; they do not reach into the sim.
 *
 * **Reads the sim, publishes a view-model.** L6 may import every layer, so the
 * host reads `stateHash`, the stream states and the stores directly and hands
 * the overlay a plain data shape. The overlay (`ui/debug`, L5) never sees the
 * `Sim` (`IR-5`).
 */

import { stepSimulation, type Sim } from "@/sim";
import { stateHash, type Progression } from "@/sim/hash";
import { POOL_CAPACITIES } from "@/sim/ecs/pools";
import { RNG_STREAM_NAMES, type RngStreamSet } from "@/core/rng";
import type { InputFrame } from "@/core/input";
import {
  hex64,
  type DebugEntityCount,
  type DebugHashDiff,
  type DebugHost,
  type DebugHashedField,
  type DebugPoolCount,
  type DebugStreamState,
  type DebugViewModel,
} from "@/ui/debug";
import { buildFixtureSim, fixtureByName, type DevFixture, type FixtureRun } from "./fixture-loader";
import { buildHashedFieldTrace } from "./debug-trace";

/** M1's world has no progression row; the dev surface shows the documented default. */
const DEV_PROGRESSION: Progression = { level: 1, xp: 0 };

/** The neutral input the dev stepping latches (`02` §2.2's `input` row). */
export const DEV_NEUTRAL_INPUT: InputFrame = {
  move: { x: 0, y: 0 },
  aimYaw: 0,
  aimPitch: 0,
  buttons: 0,
  pressed: 0,
  seq: 0,
};

/** How many ticks one automatic step advances by default (a whole second). */
export const DEV_STEP_TICKS = 60;

/** Options for {@link createDebugHost}. */
export interface DebugHostOptions {
  /** The fixture to load first; defaults to `"golden"`. */
  readonly fixture?: string;
}

/**
 * Pack a `Sim`'s current state into the overlay's view-model. Pure read: it
 * mutates nothing. `baselineTrace`, when supplied, is diffed against the current
 * trace to produce the hash-diff view.
 */
export function buildDebugViewModel(
  sim: Sim,
  baselineTrace: readonly DebugHashedField[] | null = null,
): DebugViewModel {
  const trace = buildHashedFieldTrace(sim.world, DEV_PROGRESSION);
  const diff = baselineTrace === null ? null : firstDiff(baselineTrace, trace);

  const streams = sim.world.rng as unknown as Pick<RngStreamSet, "peekState">;
  const streamStates: DebugStreamState[] = RNG_STREAM_NAMES.map((name) => ({
    name,
    state: hex64(streams.peekState(name)),
  }));

  const registry = sim.world.pools as unknown as {
    get?: (kind: string) => { liveCount: number } | undefined;
  };
  const pools: DebugPoolCount[] = Object.entries(POOL_CAPACITIES).map(([kind, capacity]) => ({
    kind,
    live: registry.get?.(kind)?.liveCount ?? 0,
    capacity,
  }));

  const entities: DebugEntityCount[] = [
    { kind: "entities", count: sim.world.handles.liveCount, cap: 0 },
  ];

  return {
    tick: sim.world.tick,
    stateHash: hex64(stateHash(sim.world, DEV_PROGRESSION)),
    streamStates,
    // M1 registers no gameplay systems (`sim/systems/registry`'s REGISTRY is
    // empty), so the systems panel is empty and the overlay labels it. The
    // field exists so M2+ fills it without a view-model change; M1 reports it
    // empty rather than fabricating a timing.
    systems: [],
    entities,
    pools,
    hashedFields: trace,
    diff,
  };
}

/** Find the first divergence between two traces, naming path, system and both values. */
function firstDiff(
  a: readonly DebugHashedField[],
  b: readonly DebugHashedField[],
): DebugHashDiff | null {
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const fa = a[i]!;
    const fb = b[i]!;
    if (fa.path !== fb.path || fa.value !== fb.value) {
      return { path: fa.path, system: fa.system, a: fa.value, b: fb.value };
    }
  }
  if (a.length !== b.length) {
    const longer = a.length > b.length ? a : b;
    const extra = longer[len]!;
    return {
      path: extra.path,
      system: extra.system,
      a: a.length > b.length ? extra.value : "—",
      b: b.length > a.length ? extra.value : "—",
    };
  }
  return null;
}

/** The host plus the dev-only extras the tests and the diff view need. */
export interface DevDebugHost extends DebugHost {
  /** The active fixture's name. */
  readonly fixtureName: string;
  /** The current `R-16.5` trace at the current tick. */
  readonly trace: readonly DebugHashedField[];
  /** True while the automatic-stepping loop is on (`resume` sets it, `pause` clears it). */
  readonly autoStepping: boolean;
  /**
   * Record the current trace as the diff baseline. The next `current()`/`step()`
   * then shows the first field that moved — the hash-diff view's whole job.
   */
  captureBaseline(): DebugViewModel;
}

/**
 * Build the dev host. It loads the named fixture and returns a host whose
 * `current()`/`step()` publish the view-model.
 */
export function createDebugHost(options: DebugHostOptions = {}): DevDebugHost {
  const name = options.fixture ?? "golden";
  let fixture: DevFixture = fixtureByName(name);
  let run: FixtureRun = buildFixtureSim(fixture);
  let baseline: DebugHashedField[] | null = null;
  let autoStep = false;

  const currentTrace = (): DebugHashedField[] =>
    buildHashedFieldTrace(run.sim.world, DEV_PROGRESSION);
  const view = (): DebugViewModel => buildDebugViewModel(run.sim, baseline);

  const host: DevDebugHost = {
    get fixtureName(): string {
      return fixture.name;
    },
    get trace(): readonly DebugHashedField[] {
      return currentTrace();
    },
    get autoStepping(): boolean {
      return autoStep;
    },
    current(): DebugViewModel {
      return view();
    },
    step(n: number): DebugViewModel {
      stepSimulation(run.sim, n, DEV_NEUTRAL_INPUT);
      run.clock.step(n);
      return view();
    },
    pause(): DebugViewModel {
      autoStep = false;
      return view();
    },
    resume(): DebugViewModel {
      autoStep = true;
      return view();
    },
    loadFixture(nextName: string): DebugViewModel {
      fixture = fixtureByName(nextName);
      run = buildFixtureSim(fixture);
      baseline = null;
      autoStep = false;
      return view();
    },
    captureBaseline(): DebugViewModel {
      baseline = currentTrace();
      return view();
    },
  };
  return host;
}
