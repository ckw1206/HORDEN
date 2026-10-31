// `render` layer barrel (10-modules.md §4.1, L4). Consumers import render modules
// through their own barrels (`@/render/scene`, `@/render/harness`), not a layer
// root. This root re-exports the §11.3 feel-check harness's render surface by
// name only (never `export *`, §4.1) so a dev mount can reach it; it carries no
// logic. The harness's sim-driving mount lives at `src/app/dev/feel-harness.ts`
// (L6), so `render` never imports sim internals (IR-4).
export {
  HARNESS_LAB_PARAM,
  HARNESS_MARKER,
  urlRequestsHarness,
  buildAllowsHarness,
  buildDamageLabFrame,
  watchDamageFeedback,
  decayFlashWindow,
  createLabRenderer,
  HIT_FLASH_S,
} from "./harness";
export type { LabKind, LabFrame, LabRenderer } from "./harness";
