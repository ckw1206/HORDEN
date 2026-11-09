/**
 * `ui/hub/hub-strings` — the copy of the hub top bar, Camp and Collection (`08` §2.4, §4.1,
 * §4.2, §5; UI v2 §5.2, §5.3). The passive and Bestiary labels are the exact strings of
 * `08` §2.4.
 */

import type { RunMode } from "@/core/content-enums";
import type { RunDifficulty } from "@/core/contracts";
import type { HubTab } from "../store";

export const HUB_STRINGS = {
  title: "HORDEN",
  essence: "Essence",
  tabs: "Hub",
  back: "Back",

  roster: "Creatures",
  rosterHint: "← → to switch",
  portrait: "Creature portrait",
  unlocked: "Unlocked",
  locked: "Locked",
  startingAbility: "Starting ability",
  passive: "Passive",
  passiveNotInPhase: "Passive — not in this phase",
  ultimate: "Ultimate",
  maxHealth: "Max health",
  moveSpeed: "Move speed",
  cooldown: "Cooldown",

  mode: "Mode",
  difficulty: "Difficulty",
  route: "Route · a Classic run visits these in order",
  beginRun: "Begin run",

  collectionHeading: "Creature collection",
  /** The progress line over the grid: owned / total (`08` §4.2). */
  collectionProgress: (owned: number, total: number): string => `${owned} / ${total} creatures`,
  bestiaryNotInPhase: "Bestiary — not in this phase",
  later: "Later · not in this phase",
} as const;

/** The top-bar label of each tab (`08` §4.1). */
export const TAB_LABELS: Readonly<Record<HubTab, string>> = {
  camp: "Camp",
  collection: "Collection",
  laboratory: "Laboratory",
  statistics: "Statistics",
  settings: "Settings",
};

/** `R-1.3` — the two modes, in display order. */
export const MODE_CHOICES: readonly { readonly id: RunMode; readonly label: string }[] = [
  { id: "classic", label: "Classic" },
  { id: "survival", label: "Survival" },
];

/** `R-11.5` — the difficulties, in display order. */
export const DIFFICULTY_CHOICES: readonly RunDifficulty[] = ["Easy", "Normal", "Hard"];
