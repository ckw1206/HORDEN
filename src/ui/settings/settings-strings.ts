/**
 * `ui/settings/settings-strings` — the panel's copy (`08` §2.4, §11). The disabled-row labels
 * are the exact strings `08` §2.4 fixes.
 */

export const NOT_IN_PHASE = "not in this phase";

export const SETTINGS_STRINGS = {
  heading: "Settings",
  graphics: `Graphics quality — ${NOT_IN_PHASE}`,
  masterVolume: `Master volume — ${NOT_IN_PHASE}`,
  musicVolume: `Music volume — ${NOT_IN_PHASE}`,
  sfxVolume: `SFX volume — ${NOT_IN_PHASE}`,
  damageNumbers: `Damage numbers — ${NOT_IN_PHASE}`,
  camSensitivity: "Mouse sensitivity",
  invertY: "Invert Y",
  uiScale: "UI scale",
  screenShake: "Screen shake",
  screenShakeHelp:
    "Shares one saved setting with Reduced motion: after a reload, Screen shake is on only if Reduced motion is off.",
  reducedMotion: "Reduced motion",
  reducedMotionHelp: "Rendering changes now; the boss intro length applies at the next run start.",
  difficulty: "Difficulty",
  difficultyHelp: "Applies at the next run start.",
  difficultyInRun: "set at run start",
} as const;
