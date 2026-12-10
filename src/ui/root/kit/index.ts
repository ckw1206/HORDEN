// `ui/root/kit` barrel: the UI v2 component kit, i18n and stylesheet. Re-exports by name only
// (10-modules.md §4.1). Screens import the kit from here, not from `ui/root`, because
// `ui/root` mounts the overlays and an overlay importing it would close a cycle.
export {
  DEFAULT_LOCALE,
  defineCatalog,
  fill,
  formatClock,
  formatNumber,
  isLocale,
  LOCALES,
  MISSING_KEY_MARK,
  missingKeys,
  pickLocalized,
  resolveStrings,
  setMissingKeyFlag,
} from "./i18n";
export type { Catalog, Locale, Strings } from "./i18n";
export { KIT_CATALOG, LANGUAGE_MENU_TITLE, LOCALE_CODES, LOCALE_ENDONYMS } from "./kit-strings";
export { GEAR_TEXT_CATALOG, gearAmountsText, gearRarityWord, gearStrings } from "./gear-text";
export type { GearAmounts, GearTextStrings } from "./gear-text";
export { FONT_FACE_CSS, WINDOW_CSS } from "./window-css";
export { Notice, scheduleDismiss, Toast, TOAST_DISMISS_MS, ToastView } from "./notice";
export type { NoticeProps, NoticeTone, ToastProps, ToastTone, ToastViewProps } from "./notice";
export { Confirm, handleConfirmKey } from "./confirm";
export type { ConfirmProps } from "./confirm";
export { Tooltip, TOOLTIP_DELAY_MS, tooltipPlacement, TooltipView } from "./tooltip";
export type {
  TooltipAlign,
  TooltipPlacement,
  TooltipProps,
  TooltipSide,
  TooltipViewProps,
} from "./tooltip";
export { LaterShelf } from "./later-shelf";
export { monogram } from "./monogram";
export {
  dashIconSrc,
  firstDrawnIcon,
  GameIcon,
  Glyph,
  hasGameIcon,
  SkillIconImg,
  skillIconSrc,
} from "./icons";
export type { GameIconProps, GlyphName, GlyphProps } from "./icons";
export type { LaterItem, LaterShelfProps } from "./later-shelf";
export { LocaleMenu, LocaleMenuView, moveLocaleFocus } from "./locale-menu";
export type { LocaleMenuProps, LocaleMenuViewProps } from "./locale-menu";
export { Flag } from "./flag";
export type { FlagKind, FlagProps } from "./flag";
export { glyphId, glyphName, glyphSpriteUrl, InputPrompt } from "./input-prompt";
export type { InputPromptProps } from "./input-prompt";
export { Hint, hintActionIds, hintPlain } from "./hint";
export { PROMPT_CATALOG, promptStrings } from "./prompt-strings";
export type { PromptStrings } from "./prompt-strings";
