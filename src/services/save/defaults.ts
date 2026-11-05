/**
 * `services/save/defaults.ts` — the default constructors of `12-save.md`
 * §5.3, verbatim.
 *
 * §7.2 (`12-save.md:841`): "Defaults come from exactly **three**
 * constructors, never ad hoc: `defaultProfile()` (§5.3) for a whole missing
 * profile, `defaultCharacter()` (§5.3) for a missing or unusable
 * `characters[id]` entry, and the per-field defaults tabulated in §2 for a
 * missing field within an existing domain. A default is always the
 * rulebook-minimal value … No default is invented where a rulebook value
 * exists; no default is a fabricated achievement."
 *
 * Every value below is transcribed from §5.3 (`12-save.md:520-540`) against
 * the §2 per-field default tables; rule IDs are cited, never restated.
 * Each call returns **fresh objects** — §5.3:1 "A fresh profile is
 * constructed by `defaultProfile()` … not by patching a partial object"
 * (`12-save.md:522`), which a shared mutable default could not survive.
 *
 * `defaultCharacter()` participates in the read-only rule: "A D8 default is
 * read, never written — a missing `characters[id]` entry is materialised only
 * by a real gameplay event" (§5.3, `12-save.md:542-543`; §7.2, `12-save.md:841`);
 * this module only *produces* the value, and only the write path's discrete
 * events (T1/T5, §8.1) may store one.
 */

import type { CharacterDoc, ProfileDoc, SettingsDoc } from "./types";
// The starter creature's ONE spelling in this codebase (R-15.7 / 05 §10.6;
// "the starter grant", `12-save.md:527`, table `:95`). `unlocks.ts` imports
// nothing, so this edge adds no cycle. `validate.ts` reads the same import —
// the equality of default and repaired starter is structural from here on
// (REV4-03), not a coincidence of two literals pinned by test.
import { STARTER_CREATURE_ID } from "./unlocks";

/**
 * The D1–D5 + D7 default profile — the literal of §5.3 (`12-save.md:525-531`)
 * transcribed field for field:
 * `{ currency: { essenceBalance: 0 }, metaUpgrades: { levels: { vitality: 0,
 * power: 0, agility: 0, precision: 0, recovery: 0 } }, unlocks:
 * { ownedCreatureIds: ["emberling"] }, statistics: { …all 0,
 * creaturesUnlocked: 1 }, progress: { stages: {} }, achievements: {},
 * lastSettledRunId: 0 }`.
 *
 * Rulebook-minimal per §7.2 (`12-save.md:841`): Essence `0` (R-15.4, table
 * `12-save.md:79`); every meta level `0` (R-15.5, table `:87`); unlocks
 * `["emberling"]` — "the starter grant (05 §10.6, R-15.7)" (`:527`, table
 * `:95`); `creaturesUnlocked: 1` with the note "creaturesUnlocked ==
 * unlocks.size" (`:528`; table default `1` `:109`; §5.4 invariant
 * `12-save.md:549`); every other statistic `0` (R-15.1, table `:105-113`);
 * `progress.stages {}` (table `:123`); `achievements {}` — always empty in
 * MVP (§2.7, `12-save.md:141`); `lastSettledRunId 0` — "0 = no run settled
 * yet" (§5.1 sketch `12-save.md:485`; §11.1 `12-save.md:1095-1098`).
 *
 * Never creates a D8 record: "A fresh profile has exactly one owned creature
 * and **zero** `characters` records" (§5.3, `12-save.md:542`).
 */
export function defaultProfile(): ProfileDoc {
  return {
    currency: { essenceBalance: 0 },
    metaUpgrades: {
      levels: { vitality: 0, power: 0, agility: 0, precision: 0, recovery: 0 },
    },
    // The starter grant, carried as the SINGLE spelling the whole save layer
    // shares — `STARTER_CREATURE_ID` from `unlocks.ts:47` (REV4-03), not a
    // literal restated here. Fresh array per call, as every field below.
    unlocks: { ownedCreatureIds: [STARTER_CREATURE_ID] },
    statistics: {
      totalRuns: 0,
      totalKills: 0,
      bossesDefeated: 0,
      stagesCompleted: 0,
      creaturesUnlocked: 1,
      totalPlaytimeS: 0,
      bestSurvivalTimeS: 0,
      bestRunScore: 0,
      totalEssenceEarned: 0,
    },
    progress: { stages: {} },
    achievements: {},
    lastSettledRunId: 0,
  };
}

/**
 * The D6 default settings record — §5.3 (`12-save.md:534`) verbatim:
 * "defaultSettings() yields `{ camSensitivity: 1.0, difficulty: "normal",
 * reduceMotion: false }`" (rulebook defaults R-4.2, R-11.5, R-14.11; table
 * rows `12-save.md:131-133`).
 */
export function defaultSettings(): SettingsDoc {
  return { camSensitivity: 1.0, difficulty: "normal", reduceMotion: false };
}

/**
 * The D8 default for one creature — §5.3 (`12-save.md:536-540`): "the same
 * object for every creature, since no D8 value is creature-specific in
 * shape: `{ bestRunScore: 0, bestSurvivalTimeS: 0, runsCompleted: 0,
 * tier: 0 }`"; read-side rule: "A missing `characters[id]` entry reads as
 * `defaultCharacter()`" (`12-save.md:542`; §7.2 `:841`; §7.3 F1 scoping for
 * one record, `12-save.md:858`).
 *
 * See `CharacterDoc` in `types.ts` for the open question F-1 (the `05`
 * §16.5 field-list dispute) that attaches to this shape.
 */
export function defaultCharacter(): CharacterDoc {
  return { bestRunScore: 0, bestSurvivalTimeS: 0, runsCompleted: 0, tier: 0 };
}
