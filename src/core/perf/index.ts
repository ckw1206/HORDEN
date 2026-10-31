// `core/perf` module barrel (10-modules.md §4.1: a module's entrypoint is the
// `index.ts` at its directory root). Re-exports by name only, never `export *`
// (§4.1), and carries no logic.
export {
  PerfCountersStore,
  createPerfCounters,
  createPerfCountersStore,
  createPerfCounterChannel,
  snapshotPerfCounters,
  PERF_COUNTER_KEYS,
} from "./perf-counters";
export type { PerfCounters, PerfCounterSink, PerfCounterChannel } from "./perf-counters";
