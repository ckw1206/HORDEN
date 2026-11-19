/**
 * `services/save/defaults.ts` — the default constructors of `12-save.md`
 * §5.3, verbatim.
 *
 * §7.2 (`12-save.md`): "Defaults come from exactly **three**
 * constructors, never ad hoc: `defaultProfile()` (§5.3) for a whole missing
 * profile, `defaultCharacter()` (§5.3) for a missing or unusable
 * `characters[id]` entry, and the per-field defaults tabulated in §2 for a
 * missing field within an existing domain. A default is always the
 * rulebook-minimal value … No default is invented where a rulebook value
 * exists; no default is a fabricated achievement."
 *
 * Every value below is transcribed from §5.3 (`12-save.md`) against
 * the §2 per-field default tables; rule IDs are cited, never restated.
 * Each call returns **fresh objects** — §5.3:1 "A fresh profile is
 * constructed by `defaultProfile()` … not by patching a partial object"
 * (`12-save.md`), which a shared mutable default could not survive.
 *
 * `defaultCharacter()` participates in the read-only rule: "A D8 default is
 * read, never written — a missing `characters[id]` entry is materialised only
 * by a real gameplay event" (§5.3, `12-save.md`; §7.2, `12-save.md`);
 * this module only *produces* the value, and only the write path's discrete
 * events (T1/T5, §8.1) may store one.
 */

import {
  AUDIO_DEFAULT_MASTER,
  AUDIO_DEFAULT_MUSIC,
  AUDIO_DEFAULT_SFX,
  BLOOM_SETTING_DEFAULT,
  CAM_DISTANCE_SCALE_DEFAULT,
  DAMAGE_NUMBERS_DEFAULT,
  SHAKE_INTENSITY_DEFAULT,
} from "@/core/contracts";
import type { CharacterDoc, InventoryDoc, ProfileDoc, SettingsDoc, SkillTreesDoc } from "./types";
// The starter creature's ONE spelling in this codebase (R-15.7 / 05 §10.6;
// "the starter grant", `12-save.md`, table). `unlocks.ts` imports
// nothing, so this edge adds no cycle. `validate.ts` reads the same import —
// the equality of default and repaired starter is structural from here on
//, not a coincidence of two literals pinned by test.
import { STARTER_CREATURE_ID } from "./unlocks";

/** D9's default (`12-save.md` §16.1): no items, every class's equipped set empty, materials 0. */
export function defaultInventory(): InventoryDoc {
  return {
    nextItemUid: 1,
    items: [],
    equipped: { archer: {}, mage: {}, warrior: {} },
    materials: { ember_shard: 0, aether_core: 0 },
    quarantined: [],
  };
}

/** D10's default (`12-save.md` §16.1): every class's tree empty, nothing spent. */
export function defaultSkillTrees(): SkillTreesDoc {
  return {
    byClass: {
      archer: { allocated: {}, essenceSpent: 0 },
      mage: { allocated: {}, essenceSpent: 0 },
      warrior: { allocated: {}, essenceSpent: 0 },
    },
  };
}

/**
 * The D1–D5, D7, D9 and D10 default profile — the literal of §5.3 (`12-save.md`)
 * transcribed field for field:
 * `{ currency: { essenceBalance: 0, goldBalance: 0 }, metaUpgrades: { levels: { vitality: 0,
 * power: 0, agility: 0, precision: 0, recovery: 0 } }, unlocks:
 * { ownedCreatureIds: ["emberling"] }, statistics: { …all 0,
 * creaturesUnlocked: 1 }, progress: { stages: {} }, achievements: {},
 * inventory: defaultInventory(), skillTrees: defaultSkillTrees(), lastSettledRunId: 0 }`.
 *
 * Rulebook-minimal per §7.2 (`12-save.md`): Essence `0` (R-15.4, table
 * `12-save.md`); every meta level `0` (R-15.5, table); unlocks
 * `["emberling"]` — "the starter grant (05 §10.6, R-15.7)" (table);
 * `creaturesUnlocked: 1` with the note "creaturesUnlocked ==
 * unlocks.size" (table default `1`; §5.4 invariant
 * `12-save.md`); every other statistic `0` (R-15.1, table);
 * `progress.stages {}` (table); `achievements {}` — always empty in
 * MVP (§2.7, `12-save.md`); `lastSettledRunId 0` — "0 = no run settled
 * yet" (§5.1 sketch `12-save.md`; §11.1 `12-save.md`).
 *
 * Never creates a D8 record: "A fresh profile has exactly one owned creature
 * and **zero** `characters` records" (§5.3, `12-save.md`).
 */
export function defaultProfile(): ProfileDoc {
  return {
    currency: { essenceBalance: 0, goldBalance: 0 },
    metaUpgrades: {
      levels: { vitality: 0, power: 0, agility: 0, precision: 0, recovery: 0 },
    },
    // The starter grant, carried as the SINGLE spelling the whole save layer
    // shares — `STARTER_CREATURE_ID` from `unlocks.ts`, not a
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
    inventory: defaultInventory(),
    skillTrees: defaultSkillTrees(),
    lastSettledRunId: 0,
  };
}

/**
 * The D6 default settings record — §5.3 (`12-save.md`): `camSensitivity`
 * 1.0, `difficulty` "normal", `reduceMotion` false (rulebook defaults R-4.2,
 * R-11.5, R-14.11), `locale` "en-US" and `highContrastHud` false (§5.2's
 * UI v2 fields).
 */
export function defaultSettings(): SettingsDoc {
  return {
    camSensitivity: 1.0,
    difficulty: "normal",
    reduceMotion: false,
    locale: "en-US",
    highContrastHud: false,
    masterVolume: AUDIO_DEFAULT_MASTER,
    musicVolume: AUDIO_DEFAULT_MUSIC,
    sfxVolume: AUDIO_DEFAULT_SFX,
    audioMuted: false,
    shakeIntensity: SHAKE_INTENSITY_DEFAULT,
    bloom: BLOOM_SETTING_DEFAULT,
    damageNumbers: DAMAGE_NUMBERS_DEFAULT,
    cameraDistance: CAM_DISTANCE_SCALE_DEFAULT,
  };
}

/**
 * The D8 default for one creature — §5.3 (`12-save.md`): "the same
 * object for every creature, since no D8 value is creature-specific in
 * shape: `{ bestRunScore: 0, bestSurvivalTimeS: 0, runsCompleted: 0,
 * tier: 0 }`"; read-side rule: "A missing `characters[id]` entry reads as
 * `defaultCharacter()`" (`12-save.md` §5.3; §7.2; §7.3 F1 scoping for
 * one record).
 *
 * See `CharacterDoc` in `types.ts` for the open field-list question (the `05`
 * §16.5 field-list dispute) that attaches to this shape.
 */
export function defaultCharacter(): CharacterDoc {
  return { bestRunScore: 0, bestSurvivalTimeS: 0, runsCompleted: 0, tier: 0 };
}
