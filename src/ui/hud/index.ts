// `ui/hud` barrel (10-modules.md §4.1). Re-exports by name only.
export { ConnectedHud, HudBars, hudViewFromFields } from "./hud";
export {
  ConnectedEventBanner,
  ConnectedRoundIndicator,
  EventBannerView,
  eventCopy,
  RoundIndicatorView,
} from "./event-banner";
export { HUD_STRINGS } from "./hud-strings";
export { buildHudView, fillPercent, formatRunTimer, formatWhole } from "./hud-view";
export type { HudView } from "./hud-view";
