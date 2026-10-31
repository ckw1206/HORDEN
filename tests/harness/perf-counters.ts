/**
 * `tests/harness/perf-counters` — reads the write-only `PerfCounters`
 * (14-testing.md §3 layout; `13-performance.md` §11.4).
 *
 * `13` §11.4 is binding: the profiler is **write-only from the sim's
 * perspective** — sim systems increment plain counters, and never read one. That
 * direction is what keeps cost from feeding back into gameplay (R-16.3). This
 * module is on the *read* side, for a test or the overlay, and never exists in
 * `src/sim/**`.
 *
 * At M0 the `PerfCounters` struct (owned by `L0 core`, `13` §11.4) is not yet
 * declared, and nothing writes a counter. Rather than invent the struct's fields
 * — which would restate a design the milestone that owns it must define — this
 * file declares the **read shape** a caller iterates and a pure
 * {@link snapshotPerfCounters} that copies it. When `core` declares the struct,
 * the sim's counters will be a subtype of what `snapshotPerfCounters` accepts,
 * with no change to call sites.
 */

/** A write-only counter bag: named non-negative integer counters (`13` §11.4). */
export type PerfCounters = Readonly<Record<string, number>>;

/**
 * A frozen copy of a counters bag, taken at one moment. Copying (rather than
 * handing back a live reference) is what lets a test read a metric without
 * observing a later mutation, and keeps this read side from holding a live sim
 * object (AGENTS.md §4: no per-frame live sim state outside the sim).
 */
export interface PerfCounterSnapshot {
  readonly values: PerfCounters;
}

/** Take a frozen snapshot of a counters bag. Pure; the bag is not mutated. */
export function snapshotPerfCounters(counters: PerfCounters): PerfCounterSnapshot {
  const values: Record<string, number> = {};
  for (const key of Object.keys(counters)) {
    values[key] = counters[key]!;
  }
  return { values: Object.freeze(values) };
}
