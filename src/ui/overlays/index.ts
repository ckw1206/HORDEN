// `ui/overlays` barrel (10-modules.md §4.1). Re-exports by name only.
export {
  ConnectedLevelUp,
  LevelUpOverlay,
  LevelUpOverlayView,
  type LevelUpOverlayViewProps,
} from "./level-up/level-up-overlay";
export { createLevelUpActions } from "./level-up/level-up-actions";
export type { LevelUpActions } from "./level-up/level-up-actions";
export { clampIndex, handleLevelUpKey, handleLevelUpPad } from "./level-up/level-up-keys";
export type { KeyEventLike, LevelUpKeyContext } from "./level-up/level-up-keys";
export { buildLevelUpView, offerKey } from "./level-up/level-up-view";
export type { LevelUpCardView, LevelUpChoice, LevelUpView } from "./level-up/level-up-view";
export { contentUpgradeCopy } from "./level-up/upgrade-copy";
export type { UpgradeCopy, UpgradeCopyResolver } from "./level-up/upgrade-copy";
export { ConnectedResults, ResultsScreen, ResultsScreenView } from "./results/results-screen";
export type { ResultsPersistence, ResultsRank, ResultsReview } from "./results/results-screen";
export {
  finishedReveal,
  initialReveal,
  nextReveal,
  revealDelayMs,
  REVEAL_FINAL_STAGE,
} from "./results/results-reveal";
export type { RevealState } from "./results/results-reveal";
export { RESULTS_CATALOG, RESULTS_EXTRA_STRINGS, resultsStrings } from "./results/results-strings";
export type { ResultsStrings } from "./results/results-strings";
export {
  ConnectedPause,
  createPauseActions,
  handlePauseKey,
  handlePausePad,
  PAUSE_STRINGS,
  PauseMenu,
  PauseMenuView,
} from "./pause";
export type { PauseActions, PauseFocus, PauseStep } from "./pause";
export { CONTROL_BINDINGS, ControlsList, SettingsOverlay } from "./settings";
export {
  createResultsActions,
  handleResultsKey,
  handleResultsPad,
} from "./results/results-actions";
export type { ResultsActions, ResultsKeyContext } from "./results/results-actions";
export { buildResultsView, revealEssenceTotal } from "./results/results-view";
export { buildLootSettleLines, buildLootView } from "./results/results-view";
export type {
  ResultsLootItem,
  ResultsLootSettle,
  ResultsLootView,
  ResultsRow,
  ResultsUnlock,
  ResultsView,
} from "./results/results-view";
export {
  CATEGORY_KEYS,
  fill,
  MODE_KEYS,
  OUTCOME_KEYS,
  OVERLAY_CATALOG,
  overlayStrings,
  RARITY_GLYPHS,
  RARITY_KEYS,
} from "./overlay-strings";
export type { OverlayStrings } from "./overlay-strings";
