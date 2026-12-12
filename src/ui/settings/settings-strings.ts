/**
 * `ui/settings/settings-strings` — the panel's copy (`08` §2.4, §11), as a keyed catalog per
 * locale (UI v2 F9). The Later-shelf labels are the exact strings `08` §2.4 fixes. The
 * zh-Hant-TW strings are drafts awaiting the owner's ratification (`DECISIONS.md` D-442);
 * until then the English strings are the ratified copy.
 */

import { defineCatalog, resolveStrings, type Locale, type Strings } from "../root/kit";

/** The suffix every `08` §2.4 label carries, in English. */
export const NOT_IN_PHASE = "not in this phase";

export const SETTINGS_CATALOG = defineCatalog(
  {
    heading: "Settings",
    caption: "Saved on this device",
    sessionOnly: "Session only",
    sections: "Sections",
    sectionControls: "Controls",
    sectionDisplay: "Display",
    sectionLook: "Look and feel",
    sectionAccessibility: "Accessibility",
    sectionAudio: "Audio",
    sectionProgress: "Progress",
    resetProgress: "Reset progress",
    resetProgressHelp: "Erase all progress on this device and start over. Your settings are kept.",
    resetProgressInRun: "Not available during a run. Reset from the camp's Settings tab.",
    resetConfirmTitle: "Reset progress?",
    resetConfirmMessage:
      "This erases your Essence and gold, unlocked heroes, items, skill trees, upgrades, statistics and records on this device. Your settings are kept. This can't be undone.",
    resetCancel: "Cancel",
    resetConfirm: "Erase progress",
    resetFailed: "The reset could not be saved. Nothing was erased.",
    resetUnwritable:
      "Progress can't be reset: the save on this device was made by a newer version of the game or could not be read. Nothing was erased.",
    on: "On",
    off: "Off",
    graphics: "Graphics quality",
    graphicsHelp:
      "Applies at the next run start. Low turns off the depth pass, screen distortion and bloom, and draws a third of the particles. Auto picks from your GPU.",
    graphicsAuto: "Auto",
    graphicsHigh: "High",
    graphicsLow: "Low",
    masterVolume: "Master volume",
    musicVolume: "Music volume",
    sfxVolume: "SFX volume",
    audioMuted: "Mute all sound",
    audioHelp:
      "Volume follows a decibel scale, so each step sounds equally loud. Changes apply at once.",
    damageNumbers: "Damage numbers",
    bloom: "Bloom",
    bloomHelp:
      "The glow around bright effects. It needs hardware graphics and does nothing without.",
    shakeIntensity: "Screen shake",
    shakeIntensityHelp: "Reduced motion turns screen shake off whatever this says.",
    shakeOff: "Off",
    shakeLow: "Low",
    shakeNormal: "Normal",
    cameraDistance: "Camera distance",
    cameraClose: "Close",
    cameraNormal: "Normal",
    cameraFar: "Far",
    threatMarkers: "Threat markers",
    threatMarkersHelp: "Edge arrows point to a boss or elite that is off screen.",
    lowHealthWarning: "Low-health warning",
    lowHealthWarningHelp:
      "A red vignette when health falls under 30%. It pulses unless reduced motion is on.",
    camSensitivity: "Mouse sensitivity",
    invertY: "Invert Y",
    uiScale: "UI scale",
    uiScaleLimited: "Limited to {scale} by window size",
    language: "Language",
    reducedMotion: "Reduced motion",
    reducedMotionHelp:
      "Rendering changes now; the boss intro length applies at the next run start.",
    highContrastHud: "High-contrast HUD",
    difficulty: "Difficulty",
    difficultyHelp: "Applies at the next run start.",
    difficultyInRun: "set at run start",
    difficultyEasy: "Easy",
    difficultyNormal: "Normal",
    difficultyHard: "Hard",
    /** UI v3 §4.2: the attribution the icon licences ask for (CC BY 3.0, MIT). */
    iconCredits:
      "Icons: game-icons.net by Lorc, Delapouite and contributors (CC BY 3.0); Pixelarticons by Gerrit Halfmann (MIT).",
  },
  {
    heading: "設定",
    caption: "儲存於此裝置",
    sessionOnly: "僅限本次",
    sections: "分類",
    sectionControls: "操作",
    sectionDisplay: "顯示",
    sectionLook: "畫面風格",
    sectionAccessibility: "無障礙",
    sectionAudio: "音訊",
    sectionProgress: "進度",
    resetProgress: "重置進度",
    resetProgressHelp: "清除此裝置上的所有進度並重新開始。你的設定會保留。",
    resetProgressInRun: "冒險進行中無法使用。請在營地的設定分頁重置。",
    resetConfirmTitle: "要重置進度嗎？",
    resetConfirmMessage:
      "這會清除此裝置上的精華與金幣、已解鎖的英雄、物品、技能樹、升級、統計與紀錄。你的設定會保留。此操作無法復原。",
    resetCancel: "取消",
    resetConfirm: "清除進度",
    resetFailed: "無法儲存重置。沒有清除任何資料。",
    resetUnwritable:
      "無法重置進度：此裝置上的存檔來自較新版本的遊戲，或無法讀取。沒有清除任何資料。",
    on: "開",
    off: "關",
    graphics: "畫面品質",
    graphicsHelp:
      "於下次冒險開始時套用。「低」會關閉深度預處理、畫面扭曲與泛光，並只繪製三分之一的粒子。「自動」依顯示卡判斷。",
    graphicsAuto: "自動",
    graphicsHigh: "高",
    graphicsLow: "低",
    masterVolume: "主音量",
    musicVolume: "音樂音量",
    sfxVolume: "音效音量",
    audioMuted: "全部靜音",
    audioHelp: "音量以分貝刻度計算，每一格聽起來的差距相同。變更立即生效。",
    damageNumbers: "傷害數字",
    bloom: "泛光",
    bloomHelp: "明亮特效周圍的光暈。需要硬體圖形加速，否則無效果。",
    shakeIntensity: "畫面震動",
    shakeIntensityHelp: "「減少動態效果」開啟時，無論此設定為何，畫面震動都會關閉。",
    shakeOff: "關",
    shakeLow: "低",
    shakeNormal: "普通",
    cameraDistance: "鏡頭距離",
    cameraClose: "近",
    cameraNormal: "普通",
    cameraFar: "遠",
    threatMarkers: "威脅標記",
    threatMarkersHelp: "頭目或精英在畫面外時，邊緣會出現箭頭指向牠。",
    lowHealthWarning: "低血量警示",
    lowHealthWarningHelp: "生命低於 30% 時畫面邊緣泛紅；未開啟「減少動態效果」時會閃動。",
    camSensitivity: "滑鼠靈敏度",
    invertY: "反轉 Y 軸",
    uiScale: "介面縮放",
    uiScaleLimited: "受視窗大小限制為 {scale}",
    language: "語言",
    reducedMotion: "減少動態效果",
    reducedMotionHelp: "畫面效果立即改變；頭目登場的長度於下次冒險開始時套用。",
    highContrastHud: "高對比 HUD",
    difficulty: "難度",
    difficultyHelp: "於下次冒險開始時套用。",
    difficultyInRun: "於冒險開始時設定",
    difficultyEasy: "簡單",
    difficultyNormal: "普通",
    difficultyHard: "困難",
    iconCredits:
      "圖示：game-icons.net，作者 Lorc、Delapouite 與貢獻者（CC BY 3.0）；Pixelarticons，作者 Gerrit Halfmann（MIT）。",
  },
);

export type SettingsStrings = Strings<keyof (typeof SETTINGS_CATALOG)["en-US"]>;

/** The settings copy in `locale`; a missing key falls back to English. */
export function settingsStrings(locale: Locale): SettingsStrings {
  return resolveStrings(SETTINGS_CATALOG, locale);
}
