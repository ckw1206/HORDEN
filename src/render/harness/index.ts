// `render/harness` module barrel (10-modules.md §4.1: a module's entrypoint is
// the `index.ts` at its directory root). The §11.3 feel-check harness's **render
// half** — the snapshot→draw-rows mapping, the feedback bookkeeping and the
// WebGL2 uploader. It is scoped to M2 and deleted at M6 (`15` §11.3.3, §11.3.5).
//
// The sim-driving composition (build a sim, seed fixture stores, drive hits,
// mount) lives at `src/app/dev/feel-harness.ts` (L6) because it reaches
// `sim/combat` and `sim/ecs` internals, which `10` §6.1's IR-4 forbids `render`
// from importing. This barrel therefore exports no sim-internal use.
//
// Re-exports by name only, never `export *` (§4.1), and carries no logic.
export {
  HIT_FLASH_S,
  DAMAGE_NUMBER_LIFETIME_S,
  buildDamageLabFrame,
  isDamageDealt,
} from "./lab-frame";
export type { LabFrame, LabQuad, LabDamageNumber, LabFeedback } from "./lab-frame";
export { watchDamageFeedback, decayFlashWindow } from "./lab-driver";
export { createLabRenderer, LAB_VIEW_HEIGHT_M } from "./lab-renderer";
export type { LabRenderer } from "./lab-renderer";
export { HARNESS_LAB_PARAM, HARNESS_MARKER, urlRequestsHarness, buildAllowsHarness } from "./gate";

/**
 * The labs §11.5's rows name. M2 owns `damage` and `status`; M4 adds `fight`
 * (`15` §1698, the 30 s capture) and `stress` (§1699, the still at the cap).
 */
export type LabKind = "damage" | "status" | "fight" | "stress";
