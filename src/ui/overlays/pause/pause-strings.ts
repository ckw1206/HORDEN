/**
 * `ui/overlays/pause/pause-strings` — the pause menu's copy. The confirm line is the exact
 * string `08` §8.1 fixes; the tab and panel names are UI v2 §5.6's.
 */

export const PAUSE_STRINGS = {
  heading: "Paused",
  resume: "Resume",
  settings: "Settings",
  exitRun: "Exit run",
  confirmTitle: "Exit run",
  confirm: "Abandon this run? Essence earned is kept.",
  confirmYes: "Abandon",
  confirmNo: "Keep playing",
  region: "Region",
  time: "Time",
  seed: "Seed",
  tabBuild: "Build",
  tabRunSoFar: "Run so far",
  activeCount: (used: number, max: number): string => `Active · ${used} / ${max}`,
  picksHeading: "Attributes & passives · in pick order",
  noPicks: "No attributes or passives yet",
  nextLevel: (level: number): string => `Next Lv ${level}`,
  evolves: "Evolves →",
  max: "Max",
  level: (level: number): string => `Lv ${level}`,
  kills: "Kills",
  dealt: "Dealt",
  taken: "Taken",
  wave: "Wave",
} as const;
