/**
 * `ui/root/kit/prompt-strings` — the spoken names of controller buttons and the "not bound"
 * line (`08` §10.4, R-33.11). A glyph is `aria-hidden`; a control's accessible name carries
 * these words. Product and platform brand words are not used. The zh-Hant-TW strings are
 * drafts awaiting the owner's ratification.
 */

import { keyLabel } from "@/services/input";
import { defineCatalog, resolveStrings, type Locale, type Strings } from "./i18n";

export const PROMPT_CATALOG = defineCatalog(
  {
    notBound: "not bound",
    keySpace: "Space",
    keyShiftLeft: "Left Shift",
    keyShiftRight: "Right Shift",
    keyEscape: "Esc",
    keyEnter: "Enter",
    keyTab: "Tab",
    bottom: "bottom face button",
    right: "right face button",
    left: "left face button",
    top: "top face button",
    lb: "left bumper",
    rb: "right bumper",
    lt: "left trigger",
    rt: "right trigger",
    back: "back button",
    start: "start button",
    lsPress: "left stick press",
    rsPress: "right stick press",
    dpadUp: "d-pad up",
    dpadDown: "d-pad down",
    dpadLeft: "d-pad left",
    dpadRight: "d-pad right",
  },
  {
    notBound: "未設定",
    keySpace: "空白鍵",
    keyShiftLeft: "左 Shift",
    keyShiftRight: "右 Shift",
    keyEscape: "Esc",
    keyEnter: "Enter",
    keyTab: "Tab",
    bottom: "下方按鈕",
    right: "右方按鈕",
    left: "左方按鈕",
    top: "上方按鈕",
    lb: "左肩鍵",
    rb: "右肩鍵",
    lt: "左扳機",
    rt: "右扳機",
    back: "返回鍵",
    start: "開始鍵",
    lsPress: "按下左搖桿",
    rsPress: "按下右搖桿",
    dpadUp: "方向鍵上",
    dpadDown: "方向鍵下",
    dpadLeft: "方向鍵左",
    dpadRight: "方向鍵右",
  },
);

export type PromptStrings = Strings<keyof (typeof PROMPT_CATALOG)["en-US"]>;

const KEY_NAME: Readonly<Record<string, keyof PromptStrings>> = {
  Space: "keySpace",
  ShiftLeft: "keyShiftLeft",
  ShiftRight: "keyShiftRight",
  Escape: "keyEscape",
  Enter: "keyEnter",
  Tab: "keyTab",
};

/**
 * The keycap text for a `KeyboardEvent.code` in a locale: the worded keys come from the
 * catalog, so a locale change redraws them (R-33.11); letters, digits and arrows read the
 * same everywhere and come from `keyLabel`.
 */
export function keyName(code: string, strings: PromptStrings): string {
  const key = KEY_NAME[code];
  return key === undefined ? keyLabel(code) : strings[key];
}

export function promptStrings(locale: Locale): PromptStrings {
  return resolveStrings(PROMPT_CATALOG, locale);
}
