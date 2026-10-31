// `app/dev` barrel (10-modules.md §4.1). Re-exports by name only — never
// `export *`. The dev fixture loader, the debug host and the dev entry live here
// (15-roadmap.md §3.2, §5 M1 T9). L6.
export {
  DEV_FIXTURE_CONTENT_VERSION,
  DEV_FIXTURES,
  buildFixtureSim,
  createManualClock,
  fixtureByName,
  type DevFixture,
  type FixtureRun,
  type ManualClock,
} from "./fixture-loader";
export { buildHashedFieldTrace } from "./debug-trace";
export {
  DEV_NEUTRAL_INPUT,
  DEV_STEP_TICKS,
  buildDebugViewModel,
  createDebugHost,
  type DebugHostOptions,
  type DevDebugHost,
} from "./debug-host";
export { buildAllowsOverlay, mountDevOverlay, urlRequestsOverlay } from "./dev-entry";
