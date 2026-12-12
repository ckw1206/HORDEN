/**
 * `ui/settings/controls-data` — the Controls list (`08` §11.1, §10.2), the last part of the
 * Controls section. The controller layout and the menu keys are fixed; the gameplay keys
 * rebind (D-670), and the list draws whatever the bindings table holds now. `INTERACT` is not listed: no MVP action consumes it (`08` §10.2, §2.4), and
 * lock-on deferred (`01` Deferred item 16) is not listed either. The
 * start-screen rows of §10.2 belong to the start screen and are not repeated here. The
 * zh-Hant-TW strings are drafts awaiting the owner's ratification.
 */

import type { ActionId } from "@/services/input";
import { defineCatalog, resolveStrings, type Locale, type Strings } from "../root/kit";

/** The controller column of a row: prompts drawn from the bindings table, or plain words. */
export type PadColumn = { readonly actions: readonly ActionId[] } | { readonly text: string };

/**
 * One piece of the keyboard column: a keycap drawn by `InputPrompt` from the bindings table
 * (R-33.11; `index` is a level-up card's position, `slot` which of the action's keys), or words.
 */
export type KeyPart =
  | { readonly action: ActionId; readonly index?: number; readonly slot?: number }
  | { readonly text: string };

/** One binding: the action, the keys that run it and what the controller does for it. */
export interface ControlBinding {
  readonly id: string;
  readonly action: string;
  readonly keys: readonly KeyPart[];
  readonly pad: PadColumn;
}

export const CONTROLS_CATALOG = defineCatalog(
  {
    heading: "Controls",
    note: "Keys for moving, jumping, dashing and the ultimate can be changed below. Menu keys and the controller layout are fixed.",
    rebindHeading: "Change keys",
    rebindChange: "Change",
    rebindListening: "Press a key… (Esc cancels)",
    rebindReset: "Reset keys to default",
    rebindReserved: "{key} belongs to the menus. Pick another key.",
    rebindSwapped: "{action} is now {key}. {other} took the key it had.",
    rebindDone: "{action} is now {key}.",
    rebindCancelled: "Left as it was.",
    rebindWasReset: "Keys are back to default.",
    actionMoveForward: "Move forward",
    actionMoveLeft: "Move left",
    actionMoveBack: "Move back",
    actionMoveRight: "Move right",
    actionJump: "Jump",
    actionDash: "Dash",
    actionUltimate: "Ultimate",
    colKeyboard: "Keyboard and mouse",
    colController: "Controller",
    padMove: "Left stick",
    padLook: "Right stick",
    padCardFocus: "D-pad or left stick",
    padHint: "Press any button on a controller to connect it.",
    padNamed: "Controller: {name}",
    padUnsupported: "This controller's layout is not supported.",
    padInsecure: "Controllers need a secure page: open the game over https or on localhost.",
    padInfoHeading: "Controller info",
    padInfoNone: "No controller detected — press a button on the controller.",
    padInfoId: "ID",
    padInfoMapping: "Mapping",
    padInfoCounts: "Axes and buttons",
    padInfoCountsValue: "{axes} axes, {buttons} buttons",
    padInfoUse: "Game reads it as",
    padInfoStandard: "standard",
    padInfoXInput: "XInput layout",
    padInfoUnsupported: "not supported",
    padInfoAxes: "Axes 0–3",
    padInfoPressed: "Buttons pressed",
    padInfoNothing: "none",
    /** `08` §10.4, §10.5.1: stated as a fact, not shown as a binding. */
    escFact:
      "Esc also releases the mouse. That release belongs to the browser and cannot be changed or intercepted.",
    move: "Move",
    look: "Camera look",
    jump: "Jump",
    dash: "Dash / Blink / Leap",
    ultimate: "Ultimate",
    pause: "Pause / resume",
    confirm: "Menu confirm",
    back: "Menu back / cancel",
    card: "Level-up card 1 / 2 / 3",
    cardFocus: "Level-up focus",
    levelUpActions: "Level-up reroll / banish / skip",
    keysMouseMove: "Mouse move",
    keysOr: "or",
    keysOrClick: "or click",
    keysOrTab: "or Tab, Shift+Tab",
  },
  {
    heading: "操作",
    note: "移動、跳躍、衝刺與終極技的按鍵可在下方更改。選單按鍵與控制器配置固定不變。",
    rebindHeading: "更改按鍵",
    rebindChange: "更改",
    rebindListening: "請按下按鍵…（Esc 取消）",
    rebindReset: "按鍵恢復預設",
    rebindReserved: "{key} 為選單專用，請改選其他按鍵。",
    rebindSwapped: "{action} 現為 {key}，{other} 改用原本的按鍵。",
    rebindDone: "{action} 現為 {key}。",
    rebindCancelled: "維持原狀。",
    rebindWasReset: "按鍵已恢復預設。",
    actionMoveForward: "向前移動",
    actionMoveLeft: "向左移動",
    actionMoveBack: "向後移動",
    actionMoveRight: "向右移動",
    actionJump: "跳躍",
    actionDash: "衝刺",
    actionUltimate: "終極技",
    colKeyboard: "鍵盤與滑鼠",
    colController: "控制器",
    padMove: "左搖桿",
    padLook: "右搖桿",
    padCardFocus: "方向鍵或左搖桿",
    padHint: "按下控制器上的任一按鈕即可連線。",
    padNamed: "控制器：{name}",
    padUnsupported: "不支援此控制器的按鍵配置。",
    padInsecure: "控制器需要安全的頁面：請透過 https 或在 localhost 開啟遊戲。",
    padInfoHeading: "控制器資訊",
    padInfoNone: "未偵測到控制器——請按下控制器上的按鈕。",
    padInfoId: "ID",
    padInfoMapping: "對應方式",
    padInfoCounts: "軸與按鈕",
    padInfoCountsValue: "{axes} 個軸、{buttons} 個按鈕",
    padInfoUse: "遊戲讀取方式",
    padInfoStandard: "標準",
    padInfoXInput: "XInput 配置",
    padInfoUnsupported: "不支援",
    padInfoAxes: "軸 0–3",
    padInfoPressed: "按下的按鈕",
    padInfoNothing: "無",
    escFact: "Esc 也會釋放滑鼠。此釋放由瀏覽器處理，無法變更或攔截。",
    move: "移動",
    look: "鏡頭視角",
    jump: "跳躍",
    dash: "衝刺／閃現／躍擊",
    ultimate: "終極技",
    pause: "暫停／繼續",
    confirm: "選單確認",
    back: "選單返回／取消",
    card: "升級卡片 1 / 2 / 3",
    cardFocus: "升級卡片焦點",
    levelUpActions: "升級：重抽／移除／略過",
    keysMouseMove: "移動滑鼠",
    keysOr: "或",
    keysOrClick: "或點擊",
    keysOrTab: "或 Tab、Shift+Tab",
  },
);

export type ControlsStrings = Strings<keyof (typeof CONTROLS_CATALOG)["en-US"]>;

type KeySpec = KeyPart | { readonly textKey: keyof ControlsStrings } | { readonly sep: string };

/**
 * `08` §10.2 default key map, in table order: binding id, catalog key of the action, the keys
 * (keycaps from the bindings table, or catalog words) and the controller column.
 */
const BINDINGS: readonly (readonly [
  string,
  keyof ControlsStrings,
  readonly KeySpec[],
  { readonly actions: readonly ActionId[] } | { readonly textKey: keyof ControlsStrings },
])[] = [
  [
    "move",
    "move",
    [
      { action: "moveForward" },
      { action: "moveLeft" },
      { action: "moveBack" },
      { action: "moveRight" },
    ],
    { textKey: "padMove" },
  ],
  ["look", "look", [{ textKey: "keysMouseMove" }], { textKey: "padLook" }],
  ["jump", "jump", [{ action: "jump" }], { actions: ["jump"] }],
  ["dash", "dash", [{ action: "dash" }], { actions: ["dash"] }],
  ["ultimate", "ultimate", [{ action: "ultimate" }], { actions: ["ultimate"] }],
  [
    "pause",
    "pause",
    [{ action: "pause", slot: 0 }, { textKey: "keysOr" }, { action: "pause", slot: 1 }],
    { actions: ["pause"] },
  ],
  [
    "confirm",
    "confirm",
    [{ action: "confirm" }, { textKey: "keysOrClick" }],
    { actions: ["confirm"] },
  ],
  ["back", "back", [{ action: "back" }], { actions: ["back"] }],
  [
    "card",
    "card",
    [
      { action: "cardPick", index: 0 },
      { action: "cardPick", index: 1 },
      { action: "cardPick", index: 2 },
    ],
    { actions: ["cardPick"] },
  ],
  [
    "card-focus",
    "cardFocus",
    [{ action: "navLeft" }, { action: "navRight" }, { textKey: "keysOrTab" }],
    { textKey: "padCardFocus" },
  ],
  [
    "level-up-actions",
    "levelUpActions",
    [{ action: "reroll" }, { sep: "/" }, { action: "banish" }, { sep: "/" }, { action: "skip" }],
    { actions: ["reroll", "banish", "skip"] },
  ],
];

/** The Controls copy in `locale`; a missing key falls back to English. */
export function controlsStrings(locale: Locale): ControlsStrings {
  return resolveStrings(CONTROLS_CATALOG, locale);
}

/** The bindings with their action and their worded keys in `locale`. */
export function controlBindings(locale: Locale): readonly ControlBinding[] {
  const strings = controlsStrings(locale);
  return BINDINGS.map(([id, key, keys, pad]) => ({
    id,
    action: strings[key],
    keys: keys.map((part): KeyPart => {
      if ("textKey" in part) return { text: strings[part.textKey] };
      if ("sep" in part) return { text: part.sep };
      return part;
    }),
    pad: "actions" in pad ? pad : { text: strings[pad.textKey] },
  }));
}

/** The English bindings and copy. */
export const CONTROL_BINDINGS: readonly ControlBinding[] = controlBindings("en-US");
export const CONTROLS_STRINGS: ControlsStrings = CONTROLS_CATALOG["en-US"];
