import { describe, expect, it } from "vitest";
import {
  createPerfCounters,
  snapshotPerfCounters,
  PERF_COUNTER_KEYS,
  type PerfCounters,
} from "@/core/perf";

// `13` §11.4 is binding: the profiler is write-only from the sim's perspective —
// sim systems increment plain counters and never read one. This suite holds the
// L0 struct to that shape: it is a flat bag of integer counters, the sim writes
// it, and a reader takes a frozen copy (never a live reference).
describe("core/perf PerfCounters — 13 §11.4", () => {
  it("starts every named counter at zero", () => {
    const counters = createPerfCounters();
    for (const key of PERF_COUNTER_KEYS) {
      expect(counters[key], `${key} must start at 0`).toBe(0);
    }
  });

  it("names the counters 13 §11.1 measures that M2 can produce", () => {
    // Active entities/projectiles and the overflow counters 13 §11.1 lists
    // (`§3`/`§5.3`/`§6.3`): no gate is invented here, only the write side.
    expect(PERF_COUNTER_KEYS).toContain("activeEntities");
    expect(PERF_COUNTER_KEYS).toContain("activeProjectiles");
    expect(PERF_COUNTER_KEYS).toContain("projectileDroppedSpawns");
    expect(PERF_COUNTER_KEYS).toContain("poolGrowthEvents");
    expect(PERF_COUNTER_KEYS).toContain("hotPathAllocs");
  });

  it("accepts a write and reports it back (the sim's only allowed use)", () => {
    const counters: PerfCounters = createPerfCounters();
    counters.activeProjectiles += 3;
    expect(counters.activeProjectiles).toBe(3);
  });

  it("snapshots a copy, so a later sim write cannot change what a reader saw", () => {
    const counters = createPerfCounters();
    counters.activeEntities = 10;
    const snapshot = snapshotPerfCounters(counters);
    counters.activeEntities = 99;
    expect(snapshot.activeEntities).toBe(10);
  });

  it("freezes the snapshot so a reader cannot write gameplay counters", () => {
    const snapshot = snapshotPerfCounters(createPerfCounters());
    expect(Object.isFrozen(snapshot)).toBe(true);
  });
});
