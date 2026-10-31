// The `PerfCounters` write-only rule, enforced **at runtime** (`13` §11.2/§11.4,
// `R-16.3`; `AGENTS.md` §3).
//
// T34 Fix 3 made a *direct* read a compile error by typing `Sim.perf` as a
// `PerfCounterSink`. A review round proved that is not enough: a helper **in
// `src/core/**`** that took the sink and cast it — `(perf as unknown as
// PerfCounters).activeEntities`, or `(perf as any).counters`, or
// `(perf as any).snapshot()` — read a **live** counter, and nothing noticed
// (`tests/architecture/perf-write-only` scans source *text* and filters
// `src/sim/`). A cast is erased at runtime, so no nominal type can stop it.
//
// T37 Fix 1 closes the class at runtime instead: `Sim.perf` is a bare sink
// **facade** (five `void` setters, no counter field, no `snapshot`, no store
// reference) and the counters live in a separate `#`-private store. This test
// asserts that no cast over the sim-reachable sink yields a counter — the
// property a cast cannot evade, because the data is not on the object.
//
// **Why it would fail under the old code.** The old `Sim.perf` *was* the
// `PerfCountersStore`: `(perf as any).counters.activeEntities` returned the live
// `42` and `(perf as any).snapshot().activeEntities` returned it too. The first
// assertion below checks that reach for a non-`undefined` value; under the old
// store both were reachable, so this test fails there.
import { describe, expect, it } from "vitest";
import {
  createPerfCounterChannel,
  type PerfCounterSink,
  type PerfCounters,
  type PerfCountersStore,
} from "@/core/perf";
import { createSim } from "@/sim";
import type { SimDeps } from "@/sim";

/** The five counter field names (`core/perf` `PERF_COUNTER_KEYS`). */
const COUNTER_KEYS = [
  "activeEntities",
  "activeProjectiles",
  "projectileDroppedSpawns",
  "poolGrowthEvents",
  "hotPathAllocs",
] as const;

/** Any own value on `obj` that is a live counter number for one of the five keys. */
function reachableCounters(obj: unknown): unknown[] {
  const found: unknown[] = [];
  if (obj === null || (typeof obj !== "object" && typeof obj !== "function")) return found;
  const record = obj as Record<string, unknown>;
  for (const key of COUNTER_KEYS) {
    // A counter is reachable if the key names a `number` on the object itself, or
    // on the `counters` bag a caster would try (`.counters`).
    if (typeof record[key] === "number") found.push(record[key]);
    const bag = record["counters"];
    if (bag !== null && typeof bag === "object") {
      const b = bag as Record<string, unknown>;
      if (typeof b[key] === "number") found.push(b[key]);
    }
  }
  return found;
}

describe("PerfCounters write-only — runtime enforcement (13 §11.4, R-16.3)", () => {
  it("a cast over the sink facade yields no counter value (the cast class is closed)", () => {
    const channel = createPerfCounterChannel();
    // Sim writes a distinctive live value through the only legal surface.
    channel.sink.setActiveEntities(42);
    channel.sink.setActiveProjectiles(7);

    // The read side sees it (the store is the one legitimate reader).
    expect(channel.store.snapshot().activeEntities).toBe(42);

    // The write side (what a sim module holds) exposes nothing:
    expect(reachableCounters(channel.sink), "a counter leaked off the sink").toEqual([]);
    // The three spellings the review used, all `undefined` on the facade.
    expect((channel.sink as unknown as PerfCounters).activeEntities).toBeUndefined();
    expect((channel.sink as unknown as { counters?: PerfCounters }).counters).toBeUndefined();
    expect((channel.sink as unknown as PerfCountersStore).snapshot).toBeUndefined();
    // `Object.values`/`Object.entries` return the setter functions, no counters.
    expect(reachableCounters(Object.values(channel.sink))).toEqual([]);
    expect(Object.keys(channel.sink).sort()).toEqual([
      "setActiveEntities",
      "setActiveProjectiles",
      "setHotPathAllocs",
      "setPoolGrowthEvents",
      "setProjectileDroppedSpawns",
    ]);
  });

  it("the raw counters are a #-private field: a cast to the store cannot reach them", () => {
    const channel = createPerfCounterChannel();
    channel.sink.setActiveEntities(99);
    // `.counters` is not an own property of the store — a `private` field would be.
    expect(Object.prototype.hasOwnProperty.call(channel.store, "counters")).toBe(false);
    expect((channel.store as unknown as { counters?: unknown }).counters).toBeUndefined();
    // The only read is the copy-returning `snapshot`, which is off the sink.
    expect(channel.store.snapshot().activeEntities).toBe(99);
  });

  it("a real Sim exposes only the sink on sim.perf — no counter, no snapshot", () => {
    // A minimal real sim; the perf value is what matters here.
    const deps = {
      rng: { create: () => ({ nextFloat: () => 0 }) },
      clock: { tick: 0 },
      content: { contentVersion: "test" },
      events: { emit: () => undefined },
      config: { runSeed: 1 },
    } as unknown as SimDeps;
    const sim = createSim(deps);
    sim.perf.setActiveEntities(1234);

    expect(reachableCounters(sim.perf)).toEqual([]);
    expect((sim.perf as unknown as PerfCounters).activeEntities).toBeUndefined();
    expect((sim.perf as unknown as { counters?: unknown }).counters).toBeUndefined();
    expect((sim.perf as unknown as PerfCountersStore).snapshot).toBeUndefined();
    // Nothing sim-reachable returns the live 1234.
    expect(JSON.stringify(sim.perf)).not.toContain("1234");
  });

  it("a helper outside src/sim that casts internally reads undefined, not a counter", () => {
    // This is the T37 review's reproduction: a `core/**` helper takes the sink,
    // casts it to the counters, and returns a field. Under the old store it
    // returned the live value; here the field is not on the object.
    function readActiveEntities(perf: PerfCounterSink): number {
      return (perf as unknown as PerfCounters).activeEntities;
    }
    // A generic helper whose parameter type is inferred at the call site.
    function readAnything<T>(value: T): T {
      return value;
    }

    const channel = createPerfCounterChannel();
    channel.sink.setActiveEntities(77);

    expect(readActiveEntities(channel.sink)).toBeUndefined();
    expect(readAnything(channel.sink)).toBe(channel.sink);
    expect(reachableCounters(readAnything(channel.sink))).toEqual([]);
  });
});
