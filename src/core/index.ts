// `core` layer barrel (10-modules.md §4.1, L0). The L0 sub-barrels declare the cross-layer
// contract types in the L0 sub-barrels (`@/core/ecs`, `@/core/events`,
// `@/core/contracts`, …); cross-layer consumers import those sub-barrels
// directly, per the barrel policy, rather than a layer root. This root is kept
// as a named re-export of the contract types a consumer is most likely to want
// from "core" as a whole — never `export *` (§4.1).
export type { EntityHandle } from "@/core/ids";
export { NULL_HANDLE, allocHandle, freeHandle, gen, idx } from "@/core/ecs";
export type { Clock, SimClock } from "@/core/time";
export { TICKS_PER_SECOND, secondsToTicks } from "@/core/time";
export type { EventKind, GameEvent, EventPayload, EventLane, ChoiceCandidate } from "@/core/events";
export { LANE_D_EVENTS } from "@/core/events";
export type { InputFrame } from "@/core/input";
export { INPUT_BUTTON } from "@/core/input";
export type {
  EventSink,
  EventSource,
  RenderSnapshot,
  SnapshotReader,
  UiProjection,
  UiProjectionReader,
  EssenceBySourceSummary,
  HubPort,
  MetaStatKey,
  MetaStats,
  MetaUpgradeId,
  ProfileReadModel,
  PurchaseOutcome,
  RunDifficulty,
  RunResultSummary,
  RunSetup,
  RunSummaryOutcome,
  RunUiBridge,
  SettingsModel,
  StatisticsReadModel,
  UiScale,
  UnlockId,
} from "@/core/contracts";
export type { Rng, RngStream, RngStreams, RngFactory, RngStreamName, SplitMix64 } from "@/core/rng";
export { STREAM_SIM, STREAM_COMBAT, STREAM_LOOT, STREAM_CHOICE, STREAM_COSMETIC } from "@/core/rng";
export type { PerfCounters, PerfCounterSink } from "@/core/perf";
export {
  PerfCountersStore,
  createPerfCounters,
  createPerfCountersStore,
  snapshotPerfCounters,
  PERF_COUNTER_KEYS,
} from "@/core/perf";
export type { Vec2, Vec3 } from "@/core/math";
export { EPS_NORM, clamp, moveTowards, normalize } from "@/core/math";
export { ContentValidationError, SimInvariantError } from "@/core/errors";
