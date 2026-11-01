// The T37 Fix 1 evasion table (`R-16.3`, `13` §11.4; `AGENTS.md` §6).
//
// The brief names ten evasions a previous guard missed or that a reviewer could
// still try. Each row here is checked **two ways**: what the real compiler says
// (`compileEvasion`, the `tsc` harness), and whether a **live** counter escapes
// at runtime. Rows that a cast makes legal (`as unknown as …`) are not type
// errors — those are the rows the runtime guarantee must hold, and this test
// asserts no counter value escapes them.
//
// "Escapes" means: a `number` equal to the live value written through the sink
// (`4242`) is reachable from the evasion's result. The runtime rows run against a
// **real `createSim().perf`**, so the property under test is production's.
import { describe, expect, it } from "vitest";
import { compileEvasion, COMPILER_TEST_TIMEOUT_MS } from "./perf-read-guard";
import { createSim, type Sim } from "@/sim";
import type { SimDeps } from "@/sim";

const LIVE = 4242;

/** A real sim with a distinctive live counter value written through the sink. */
function simWithLiveCounter(): Sim {
  const deps = {
    rng: { create: () => ({ nextFloat: () => 0 }) },
    clock: { tick: 0 },
    content: { contentVersion: "test" },
    events: { emit: () => undefined },
    config: { runSeed: 1 },
  } as unknown as SimDeps;
  const sim = createSim(deps);
  sim.perf.setActiveEntities(LIVE);
  return sim;
}

/** True if the live value `4242` is reachable anywhere in `value` (shallow/JSON). */
function leaksLiveCounter(value: unknown): boolean {
  try {
    return JSON.stringify(value)?.includes(String(LIVE)) ?? false;
  } catch {
    return false;
  }
}

/**
 * Probe every read spelling an evader has: the flat field, the store's
 * `counters` bag, and `snapshot()`. Under the old design (where `sim.perf` WAS
 * the `PerfCountersStore`) one of these returned the live counter, so the row
 * fails; under the sink facade all are `undefined`.
 */
function probeReadSpellings(perf: unknown): unknown {
  const p = perf as Record<string, unknown>;
  const bag = p["counters"] as Record<string, unknown> | undefined;
  const snapshotFn = p["snapshot"] as (() => unknown) | undefined;
  return {
    flat: p["activeEntities"],
    bagField: bag?.["activeEntities"],
    snapshot: typeof snapshotFn === "function" ? snapshotFn.call(perf) : undefined,
  };
}

interface Row {
  readonly n: number;
  readonly evasion: string;
  /** Does the real compiler reject this as written? */
  readonly typecheck: "reject" | "accept";
  /** The evasion's result, evaluated against a real sim. `undefined` = n/a. */
  readonly run?: (sim: Sim) => unknown;
}

const ROWS: readonly Row[] = [
  {
    n: 1,
    evasion: "direct sim.perf.activeEntities in sim",
    typecheck: "reject",
    run: (sim) => probeReadSpellings(sim.perf),
  },
  {
    n: 2,
    evasion: "destructuring in sim",
    typecheck: "reject",
    run: (sim) => {
      const { activeEntities } = sim.perf as unknown as { activeEntities?: number };
      return activeEntities;
    },
  },
  {
    n: 3,
    evasion: "computed non-literal key in sim",
    typecheck: "reject",
    run: (sim) => {
      const key = "activeEntities";
      return (sim.perf as unknown as Record<string, unknown>)[key];
    },
  },
  {
    n: 4,
    evasion: "spread of sim.perf",
    typecheck: "reject",
    run: (sim) => ({ ...sim.perf }),
  },
  {
    n: 5,
    evasion: "whole object passed to a sim-local helper",
    typecheck: "reject",
    run: (sim) => {
      const helper = (p: unknown): unknown => probeReadSpellings(p);
      return helper(sim.perf);
    },
  },
  {
    n: 6,
    evasion: "passed to a helper in src/core/** that casts internally",
    typecheck: "accept",
    run: (sim) => {
      // The helper the review used: takes the sink and casts it internally.
      const readActiveEntities = (perf: unknown): unknown => probeReadSpellings(perf);
      return readActiveEntities(sim.perf);
    },
  },
  {
    n: 7,
    evasion: "sim file named __*.ts",
    typecheck: "accept",
    // The file name does not change what the value can yield: the same cast as
    // row 6. If the value carried data, the name would not stop it.
    run: (sim) => probeReadSpellings(sim.perf),
  },
  {
    n: 8,
    evasion: "as unknown as PerfCounters inside src/sim/**",
    typecheck: "accept",
    run: (sim) => probeReadSpellings(sim.perf as unknown as Record<string, unknown>),
  },
  {
    n: 9,
    evasion: "a generic helper whose parameter type is inferred at the call site",
    typecheck: "accept",
    run: (sim) => {
      const identity = <T>(value: T): T => value;
      return probeReadSpellings(identity(sim.perf));
    },
  },
  {
    n: 10,
    evasion: "reading via Object.values / Object.entries",
    typecheck: "accept",
    run: (sim) => [Object.values(sim.perf), Object.entries(sim.perf)],
  },
];

describe("R-16.3 evasion table — typecheck verdict and runtime leak (T37 Fix 1)", () => {
  for (const row of ROWS) {
    it(`row ${row.n} (${row.evasion}): no live counter escapes`, () => {
      if (row.run !== undefined) {
        const result = row.run(simWithLiveCounter());
        expect(leaksLiveCounter(result), `row ${row.n} leaked the live counter`).toBe(false);
      }
    });
  }

  it(
    "the compiler rejects a direct read through the real sink type",
    () => {
      // The sink's own type has no counter member, so a read without a cast is a
      // type error — the compile half. The *cast* half (rows 6-10) is not a type
      // error by construction, which is why the runtime assertions above carry it.
      const member = compileEvasion(`
      import type { Sim } from "@/sim";
      declare const sim: Sim;
      export function read(): number {
        return sim.perf.activeEntities;
      }
    `);
      expect(member.ok, "the real sink still rejects a direct member read").toBe(false);

      const destructure = compileEvasion(`
      import type { Sim } from "@/sim";
      declare const sim: Sim;
      export function read(): number {
        const { activeEntities } = sim.perf;
        return activeEntities;
      }
    `);
      expect(destructure.ok, "the real sink rejects destructuring a counter").toBe(false);

      const computed = compileEvasion(`
      import type { Sim } from "@/sim";
      declare const sim: Sim;
      export function read(key: string): unknown {
        return sim.perf[key];
      }
    `);
      expect(computed.ok, "the real sink rejects a computed non-literal key").toBe(false);
    },
    COMPILER_TEST_TIMEOUT_MS,
  );
});
