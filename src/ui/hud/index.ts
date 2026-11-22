// `ui/hud` barrel (10-modules.md §4.1). Re-exports by name only.
export {
  AbilityBarView,
  ConnectedAbilityBar,
  ConnectedUltimate,
  UltimateSlotView,
} from "./ability-bar";
export {
  abilityName,
  buildAbilityBarView,
  buildArrowAttributeView,
  buildUltimateView,
} from "./ability-view";
export type { AbilitySlotView, UltimateView } from "./ability-view";
export { ConnectedHud, HudBars, hudViewFromFields } from "./hud";
export type { HudSlots } from "./hud";
export { HudEnvContext, useHudLocale, useHudStrings } from "./hud-context";
export type { HudEnv } from "./hud-context";
export {
  ConnectedEventBanner,
  ConnectedRoundIndicator,
  EventBannerView,
  eventCopy,
  RoundIndicatorView,
} from "./event-banner";
export {
  ConnectedLootToasts,
  LootToastsView,
  lootToastText,
  LOOT_TOASTS_SHOWN,
} from "./loot-toasts";
export { HUD_CATALOG, HUD_STRINGS, hudStrings } from "./hud-strings";
export type { HudStrings } from "./hud-strings";
export { buildHudView, fillPercent, formatRunTimer, formatWhole } from "./hud-view";
export type { HudView } from "./hud-view";
export {
  BossBarView,
  ConnectedBossBar,
  ConnectedDashPips,
  ConnectedPortalPrompt,
  ConnectedRegionInfo,
  DashPipsView,
  ObjectiveView,
  PortalPromptView,
  RegionNameView,
  StatusChipsView,
  WaveStripView,
} from "./run-extras";
export type { StatusChip } from "./run-extras";
export {
  buildBossBarView,
  buildDashView,
  buildWaveSegments,
  portalFillPercent,
  regionDisplayName,
} from "./run-extras-view";
export type { BossBarModel, DashModel, WaveSegmentView } from "./run-extras-view";
export { HUD_CSS } from "./hud-css";
export {
  ConnectedLevelFlash,
  ConnectedScreenEdge,
  ConnectedThreatArrows,
  HurtVignetteView,
  LevelFlashView,
  LowHealthPulseView,
  ThreatArrowsView,
  arrowPlacement,
} from "./reactions";
