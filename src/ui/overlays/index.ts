// `ui/overlays` barrel (10-modules.md §4.1). Re-exports by name only.
export {
  ConnectedLevelUp,
  LevelUpOverlay,
  LevelUpOverlayView,
  type LevelUpOverlayViewProps,
} from "./level-up/level-up-overlay";
export { createLevelUpActions } from "./level-up/level-up-actions";
export type { LevelUpActions } from "./level-up/level-up-actions";
export { clampIndex, handleLevelUpKey } from "./level-up/level-up-keys";
export type { KeyEventLike, LevelUpKeyContext } from "./level-up/level-up-keys";
export { buildLevelUpView, offerKey } from "./level-up/level-up-view";
export type { LevelUpCardView, LevelUpChoice, LevelUpView } from "./level-up/level-up-view";
export { contentUpgradeCopy } from "./level-up/upgrade-copy";
export type { UpgradeCopy, UpgradeCopyResolver } from "./level-up/upgrade-copy";
export { ConnectedResults, ResultsScreen, ResultsScreenView } from "./results/results-screen";
export { createResultsActions } from "./results/results-actions";
export type { ResultsActions } from "./results/results-actions";
export { buildResultsView } from "./results/results-view";
export type { ResultsRow, ResultsView } from "./results/results-view";
export {
  CATEGORY_LABELS,
  LEVEL_UP_STRINGS,
  MODE_LABELS,
  OUTCOME_HEADLINES,
  RARITY_GLYPHS,
  RESULTS_STRINGS,
} from "./overlay-strings";
