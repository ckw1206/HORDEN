import { describe, expect, it } from "vitest";
import { snapshotPerfCounters } from "./perf-counters";

// 13 §11.4: the sim writes counters and a test/overlay reads them. The read
// side must snapshot, not hold a live reference, so a later sim mutation cannot
// change what a test already read.
describe("harness/perf-counters", () => {
  it("copies the counters at snapshot time", () => {
    const live = { enemiesStepped: 10, damageQueries: 4 };
    const snap = snapshotPerfCounters(live);
    live.enemiesStepped = 99;
    expect(snap.values.enemiesStepped).toBe(10);
    expect(snap.values.damageQueries).toBe(4);
  });

  it("freezes the snapshot so a reader cannot write gameplay counters", () => {
    const snap = snapshotPerfCounters({ x: 1 });
    expect(Object.isFrozen(snap.values)).toBe(true);
  });
});
