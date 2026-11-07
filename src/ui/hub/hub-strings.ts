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

/**
 * The unlock requirement text per `CharacterDef.unlockRequirementId` (`R-15.7`). An id with
 * no entry shows as itself, so a content gap is visible rather than blank.
 */
export const UNLOCK_TEXT: Readonly<Record<string, string>> = {
  unlock_emberling: "Starter creature",
  unlock_aquafin: "Defeat the Rootbeast Guardian",
  unlock_thornback: "Complete a Classic run",
};
