// `ui/hud` barrel (10-modules.md §4.1). Re-exports by name only.
export { AbilityBarView, ConnectedAbilityBar } from "./ability-bar";
export { abilityName, buildAbilityBarView } from "./ability-view";
export type { AbilitySlotView } from "./ability-view";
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
export {
  BossBarView,
  ConnectedBossBar,
  ConnectedDashPips,
  ConnectedPortalPrompt,
  ConnectedRegionInfo,
  DashPipsView,
  PortalPromptView,
  RegionNameView,
  WaveStripView,
} from "./run-extras";
export {
  buildBossBarView,
  buildDashView,
  buildWaveSegments,
  portalFillPercent,
  regionDisplayName,
} from "./run-extras-view";
export type { BossBarModel, DashModel, WaveSegmentView } from "./run-extras-view";
