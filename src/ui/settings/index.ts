// `src/ui/settings` module barrel. Re-exports only, by name, never `export *` (`10` §4.1).
export { SettingsPanel, SettingsPanelView, subscribeSectionStep } from "./settings-panel";
export type { SettingsPanelProps, SettingsPanelViewProps } from "./settings-panel";
export { SETTINGS_CSS } from "./settings-css";
export { SETTINGS_CATALOG, settingsStrings } from "./settings-strings";
export type { SettingsStrings } from "./settings-strings";
export {
  appliedUiScale,
  CAM_SENSITIVITY_RANGE,
  clampSensitivity,
  createSettingsActions,
  DIFFICULTY_CHOICES,
  PROGRESS_IDLE,
  progressControls,
  SETTINGS_SECTIONS,
  stepChoice,
  UI_SCALE_CHOICES,
  UI_SCALE_MIN_HEIGHT,
} from "./settings-view";
export type {
  ProgressControls,
  ProgressState,
  ResetProgressFailure,
  SettingsActions,
  SettingsPort,
  SettingsSection,
} from "./settings-view";
export {
  CONTROL_BINDINGS,
  CONTROLS_CATALOG,
  CONTROLS_STRINGS,
  controlBindings,
  controlsStrings,
} from "./controls-data";
export type { ControlBinding, ControlsStrings } from "./controls-data";
export { ControlsList } from "./controls-list";
export {
  CloudConflictDialog,
  CloudRows,
  CloudUnavailableRows,
  SettingsCaption,
  StartCloudEntry,
  privacyHref,
  termsHref,
} from "./cloud-panel";
export { CLOUD_CATALOG, cloudStrings } from "./cloud-strings";
export type { CloudStrings } from "./cloud-strings";
export { CLOUD_IDLE_STATE } from "./cloud-view";
export type {
  CloudChoice,
  CloudConflictSide,
  CloudConflictView,
  CloudFact,
  CloudFactKey,
  CloudMessage,
  CloudPort,
  CloudSyncStatus,
  CloudUiState,
} from "./cloud-view";
export {
  LeaderboardNamePrompt,
  LeaderboardRows,
  formatClearTime,
  STATUS_KEY as SUBMISSION_STATUS_KEY,
} from "./leaderboard-panel";
export { LEADERBOARD_CATALOG, leaderboardStrings } from "./leaderboard-strings";
export type { LeaderboardStrings } from "./leaderboard-strings";
export { LEADERBOARD_IDLE_STATE } from "./leaderboard-view";
export type {
  BoardDifficulty,
  BoardHero,
  BoardLoad,
  BoardMode,
  BoardRowView,
  BoardSelection,
  LeaderboardMessage,
  LeaderboardPort,
  LeaderboardUiState,
  SubmissionRowView,
  SubmissionView,
} from "./leaderboard-view";
export { CoopBody, CoopButton, codeText, useCoopState } from "./coop-panel";
export { COOP_CATALOG, coopStrings } from "./coop-strings";
export type { CoopStrings } from "./coop-strings";
export { COOP_IDLE_STATE } from "./coop-view";
export type {
  CoopCreateOptions,
  CoopDifficulty,
  CoopInvitableView,
  CoopMemberView,
  CoopMessage,
  CoopMode,
  CoopPhase,
  CoopPort,
  CoopUiState,
} from "./coop-view";
export {
  SocialBody,
  SocialButton,
  friendCodeText,
  FriendsWindow,
  socialBadge,
  useSocialState,
} from "./social-panel";
export {
  countText,
  NotificationCenter,
  NotificationList,
  noticeTime,
  notifyCount,
} from "./notify-panel";
export { SOCIAL_CATALOG, socialStrings } from "./social-strings";
export type { SocialStrings } from "./social-strings";
export { SOCIAL_IDLE_STATE } from "./social-view";
export type {
  BlockedView,
  FriendView,
  InviteView,
  NoticeView,
  RequestView,
  SocialMessage,
  SocialPort,
  SocialPresence,
  SocialUiState,
  UnreadView,
} from "./social-view";
export {
  CHAT_INPUT_MAX,
  LobbyChat,
  OVERLAY_LINES,
  OVERLAY_LINE_MS,
  RunChat,
  overlayLines,
  useChatState,
} from "./chat-panel";
export { CHAT_CATALOG, chatStrings } from "./chat-strings";
export type { ChatStrings } from "./chat-strings";
export { CHAT_IDLE_STATE } from "./chat-view";
export type { ChatError, ChatLineView, ChatPort, ChatReportReason, ChatUiState } from "./chat-view";
