/**
 * `ui/hub/hub-strings` — the copy of `MainMenu`, `CharacterSelect` and `ModeRegionSelect`
 * (`08` §2.4, §4.1, §5). The passive label is the exact string of `08` §2.4.
 */

import type { RunMode } from "@/core/content-enums";
import type { RunDifficulty } from "@/core/contracts";

export const HUB_STRINGS = {
  title: "HORDEN",
  play: "Play",
  settings: "Settings",
  essence: "Essence",
  build: "Content version",
  back: "Back",

  characterHeading: "Choose a creature",
  roster: "Creatures",
  select: "Select",
  unlocked: "Unlocked",
  locked: "Locked",
  startingAbility: "Starting ability",
  passive: "Passive",
  passiveNotInPhase: "Passive — not in this phase",
  ultimate: "Ultimate",
  maxHealth: "Max health",
  moveSpeed: "Move speed",
  cooldown: "Cooldown",
  unlockStatus: "Unlock status",

  collectionHeading: "Creature collection",
  view: "View",

  modeHeading: "Choose a mode",
  mode: "Mode",
  difficulty: "Difficulty",
  regions: "Regions",
  regionsHelp: "A Classic run visits these regions in order.",
  summary: "Summary",
  beginRun: "Begin run",
  beginRunNeedsMode: "Choose a mode to begin",
  settingsHeading: "Settings",
} as const;

/** `R-1.3` — the two modes, in display order. */
export const MODE_CHOICES: readonly { readonly id: RunMode; readonly label: string }[] = [
  { id: "classic", label: "Classic" },
  { id: "survival", label: "Survival" },
];

/** `R-11.5` — the difficulties, in display order. */
export const DIFFICULTY_CHOICES: readonly RunDifficulty[] = ["Easy", "Normal", "Hard"];
