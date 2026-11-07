/**
 * `services/settings` — the two spellings of the starting difficulty (`R-11.5`).
 * The hub and the run setup say `"Easy" | "Normal" | "Hard"` (`RunDifficulty`); the durable
 * `SettingsDoc` says `"easy" | "normal" | "hard"` (`12` §5.2). The maps are total records,
 * so a new member on either side fails the typecheck here.
 */

import type { RunDifficulty } from "@/core/contracts";
import type { SettingsDoc } from "@/services/save";

type SaveDifficulty = SettingsDoc["difficulty"];

const TO_SAVE: Readonly<Record<RunDifficulty, SaveDifficulty>> = {
  Easy: "easy",
  Normal: "normal",
  Hard: "hard",
};

const FROM_SAVE: Readonly<Record<SaveDifficulty, RunDifficulty>> = {
  easy: "Easy",
  normal: "Normal",
  hard: "Hard",
};

/** `RunDifficulty` to the durable lowercase form. */
export function toSaveDifficulty(difficulty: RunDifficulty): SaveDifficulty {
  return TO_SAVE[difficulty];
}

/** The durable lowercase form to `RunDifficulty`. */
export function fromSaveDifficulty(difficulty: SaveDifficulty): RunDifficulty {
  return FROM_SAVE[difficulty];
}
