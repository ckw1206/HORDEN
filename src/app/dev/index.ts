// `app/dev` barrel (10-modules.md §4.1). Re-exports by name only — never
// `export *`. The dev fixture loader, the debug host and the dev entry live here
// (15-roadmap.md §3.2). L6.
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
// The feel harness's own URL gate, so `main.tsx` can tell a lab page from the game page.
export { urlRequestsHarness } from "@/render";
// The §11.3 feel-check harness's driver and mount (15 §11.3.1, §11.3.3; M2).
export {
  buildLabSim,
  driveHit,
  mountFeelHarness,
  labKindFrom,
  readFightCounters,
  LAB_NEUTRAL_INPUT,
  LAB_RUN_SEED,
  LAB_CONTENT_VERSION,
} from "./feel-harness";
// The M4 fight/stress scene: the real archetypes under the real spawn director,
// held at the concurrency cap (15 §11.3.4's M4 row, 13 §10, 15 §11.5's M4 rows).
export {
  buildFightLab,
  publishFightSnapshot,
  seededMix,
  FIGHT_SCENES,
  FIGHT_RUN_SEED,
  FIGHT_CONTENT_VERSION,
  type FightLab,
  type FightCounters,
  type FightScene,
} from "./fight-lab";
export { buildLabObservation } from "./lab-observation";
// The committed lab tapes and the reproducible half of the evidence (15 §11.5).
export {
  DAMAGE_LAB_TAPE,
  STATUS_LAB_TAPE,
  labTapeFor,
  type LabTape,
  type DamageHitStep,
  type StatusApplyStep,
} from "./lab-tapes";
export {
  CHECKPOINT_INTERVAL_TICKS,
  recordLabRun,
  type LabCheckpoint,
  type LabRecording,
} from "./lab-recording";
export type {
  LabObservation,
  DamageLabObservation,
  StatusLabObservation,
  LabStackObservation,
  LabPeriodicTick,
} from "./lab-observation";
// The M8.1 dev save lab: the run driver, the D8 fold/diff helpers, the gated
// mount and the `window.__horden` test API (`14` §8, §15.5's M8 row).
// Reached only from `main.tsx`'s DEV-guarded
// dynamic import, like every other dev surface here (D-11).
export {
  SAVE_LAB_CREATURE_ID,
  SAVE_LAB_FIXTURES,
  SAVE_LAB_RUN_KEYS,
  SAVE_LAB_TICKS,
  SAVE_LAB_END_WAIT_TICKS,
  driveSaveLabRun,
  driveSaveLabRunTwiceIdentically,
  type SaveLabRun,
  type SaveLabRunKey,
} from "./save-lab-run";
export {
  SAVE_LAB_MARKER,
  SAVE_LAB_PARAM,
  SAVE_LAB_BOOTED_ATTRIBUTE,
  buildAllowsSaveLab,
  createSaveLab,
  foldCharacterRank,
  mountSaveLab,
  profileFieldDiff,
  urlRequestsSaveLab,
  type HordenTestApi,
  type PersistedStateView,
  type SaveLab,
  type SaveLabWriteAccounting,
} from "./save-lab";

// The B6 skill-effect gallery lab (`22` §6): one cell per effect set, behind `?vfx=1`.
export {
  VFX_GALLERY_PARAM,
  createVfxGallery,
  mountVfxGallery,
  urlRequestsVfxGallery,
  type GalleryCell,
  type VfxGallery,
} from "./vfx-gallery";
