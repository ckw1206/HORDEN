/**
 * `ui/settings/controls-data` — the read-only Controls list (`08` §11.1, §10.2), the last
 * part of the Controls section. The key map is fixed at these defaults and is not rebindable
 * (`08` §10.4). `INTERACT` is not listed: no MVP action consumes it (`08` §10.2, §2.4). The
 * start-screen rows of §10.2 belong to the start screen and are not repeated here. The
 * zh-Hant-TW strings are drafts awaiting the owner's ratification.
 */

import { defineCatalog, resolveStrings, type Locale, type Strings } from "../root/kit";

/** One binding: the action and the keys that run it. */
export interface ControlBinding {
  readonly id: string;
  readonly action: string;
  readonly keys: string;
}

export const CONTROLS_CATALOG = defineCatalog(
  {
    heading: "Controls",
    note: "Read-only: keys cannot be rebound in this version.",
    /** `08` §10.4, §10.5.1: stated as a fact, not shown as a binding. */
    escFact:
      "Esc also releases the mouse. That release belongs to the browser and cannot be changed or intercepted.",
    move: "Move",
    look: "Camera look",
    jump: "Jump",
    dash: "Dash",
    ultimate: "Ultimate",
    lockOn: "Lock-on / cycle target",
    pause: "Pause / resume",
    confirm: "Menu confirm",
    back: "Menu back / cancel",
    card: "Level-up card 1 / 2 / 3",
    cardFocus: "Level-up focus",
    levelUpActions: "Level-up reroll / banish / skip",
  },
  {
    heading: "操作",
    note: "唯讀：此版本無法重新設定按鍵。",
    escFact: "Esc 也會釋放滑鼠。此釋放由瀏覽器處理，無法變更或攔截。",
    move: "移動",
    look: "鏡頭視角",
    jump: "跳躍",
    dash: "衝刺",
    ultimate: "必殺技",
    lockOn: "鎖定／切換目標",
    pause: "暫停／繼續",
    confirm: "選單確認",
    back: "選單返回／取消",
    card: "升級卡片 1 / 2 / 3",
    cardFocus: "升級卡片焦點",
    levelUpActions: "升級：重抽／放逐／略過",
  },
);

export type ControlsStrings = Strings<keyof (typeof CONTROLS_CATALOG)["en-US"]>;

/** `08` §10.2 default key map, in table order: binding id, catalog key, keys. */
const BINDINGS: readonly (readonly [string, keyof ControlsStrings, string])[] = [
  ["move", "move", "W A S D"],
  ["look", "look", "Mouse move"],
  ["jump", "jump", "Space"],
  ["dash", "dash", "Left Shift"],
  ["ultimate", "ultimate", "R"],
  ["lock-on", "lockOn", "Q"],
  ["pause", "pause", "Esc (or P)"],
  ["confirm", "confirm", "Enter / click"],
  ["back", "back", "Esc"],
  ["card", "card", "1 2 3"],
  ["card-focus", "cardFocus", "Tab, Shift+Tab, Left, Right"],
  ["level-up-actions", "levelUpActions", "R / B / S"],
];

/** The Controls copy in `locale`; a missing key falls back to English. */
export function controlsStrings(locale: Locale): ControlsStrings {
  return resolveStrings(CONTROLS_CATALOG, locale);
}

/** The bindings with their action named in `locale`. */
export function controlBindings(locale: Locale): readonly ControlBinding[] {
  const strings = controlsStrings(locale);
  return BINDINGS.map(([id, key, keys]) => ({ id, action: strings[key], keys }));
}

/** The English bindings and copy. */
export const CONTROL_BINDINGS: readonly ControlBinding[] = controlBindings("en-US");
export const CONTROLS_STRINGS: ControlsStrings = CONTROLS_CATALOG["en-US"];
