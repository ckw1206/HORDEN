/**
 * `tests/save/format/defaults.test.ts` — the three default constructors of
 * `12-save.md` §5.3 (`12-save.md:520-543`), deep-equalled against frozen
 * expectations transcribed from the doc, plus the freshness property §5.3's
 * "not by patching a partial object" (`12-save.md:522`) implies.
 *
 * The expectations are typed as their document types, so tsc enforces name
 * completeness and this file's `toEqual` enforces values; the key-array
 * assertions below additionally pin the exact declared key sets at runtime.
 */

import { describe, expect, it } from "vitest";

import { defaultCharacter, defaultProfile, defaultSettings } from "@/services/save/defaults";
import type { CharacterDoc, ProfileDoc, SettingsDoc } from "@/services/save/types";

function deepFreeze<T extends object>(value: T): T {
  for (const inner of Object.values(value)) {
    if (typeof inner === "object" && inner !== null) deepFreeze(inner as object);
  }
  return Object.freeze(value);
}

/* ------------------------------------------------------------------ *
 * §5.3 defaultProfile() — frozen literal (`12-save.md:525-531`)        *
 * ------------------------------------------------------------------ */

const EXPECTED_PROFILE: ProfileDoc = deepFreeze({
  currency: { essenceBalance: 0 }, // §2.1 table `:79`, §5.3 `:525`
  metaUpgrades: {
    levels: { vitality: 0, power: 0, agility: 0, precision: 0, recovery: 0 }, // §5.3 `:526`
  },
  unlocks: { ownedCreatureIds: ["emberling"] }, // "the starter grant (05 §10.6, R-15.7)" `:527`
  statistics: deepFreeze({
    totalRuns: 0, // §2.4 table `:105-113`, §5.3 `:528` "…all 0,
    totalKills: 0,
    bossesDefeated: 0,
    stagesCompleted: 0,
    creaturesUnlocked: 1, // creaturesUnlocked: 1" — and "creaturesUnlocked == unlocks.size" `:528`
    totalPlaytimeS: 0,
    bestSurvivalTimeS: 0,
    bestRunScore: 0,
    totalEssenceEarned: 0,
  }),
  progress: { stages: {} }, // §5.3 `:529`
  achievements: {}, // §5.3 `:530`; §2.7 "always-empty" `:141`
  lastSettledRunId: 0, // §5.3 `:531`; §5.1 `:485` "0 = no run settled yet"
});

describe("defaultProfile() — §5.3 verbatim", () => {
  it("deep-equals the frozen §5.3 literal", () => {
    expect(defaultProfile()).toEqual(EXPECTED_PROFILE);
  });

  it("declares EXACTLY the nine R-15.1 statistics names, verbatim from 05 §11.1", () => {
    // Enumeration, not sample: the sorted key set must equal the list copied
    // verbatim per §5.1 `12-save.md:458` from `05-progression-meta.md:745-755`.
    expect(Object.keys(defaultProfile().statistics).sort()).toEqual(
      [
        "bestRunScore",
        "bestSurvivalTimeS",
        "bossesDefeated",
        "creaturesUnlocked",
        "stagesCompleted",
        "totalEssenceEarned",
        "totalKills",
        "totalPlaytimeS",
        "totalRuns",
      ].sort(),
    );
  });

  it("values: every statistic 0 except creaturesUnlocked === 1 (§5.3 :528)", () => {
    const { statistics } = defaultProfile();
    for (const [name, value] of Object.entries(statistics)) {
      if (name === "creaturesUnlocked") expect(value, name).toBe(1);
      else expect(value, name).toBe(0);
    }
  });

  it("the five D2 keys are exactly the §5.3 :526 five, all level 0", () => {
    const levels = defaultProfile().metaUpgrades.levels;
    // Both sides sorted (UTF-16 code-unit order — `"power" < "precision"`,
    // which is exactly why the expected list must not be hand-sorted).
    expect(Object.keys(levels).sort()).toEqual(
      ["vitality", "power", "agility", "precision", "recovery"].sort(),
    );
    for (const [id, level] of Object.entries(levels)) expect(level, id).toBe(0);
  });

  it("unlocks is exactly the starter grant ['emberling'] (§5.3 :527, §2.3 :95)", () => {
    const ids = defaultProfile().unlocks.ownedCreatureIds;
    expect(ids).toEqual(["emberling"]);
    expect(ids).toHaveLength(1);
  });

  it("§5.4 starter invariant already holds on the default: creaturesUnlocked === unlocks.length (:549)", () => {
    const p = defaultProfile();
    expect(p.statistics.creaturesUnlocked).toBe(p.unlocks.ownedCreatureIds.length);
  });

  it("D5 and D7 are empty objects (§5.3 :529-530; §2.7 :141 always-empty)", () => {
    const p = defaultProfile();
    expect(Object.keys(p.progress.stages)).toHaveLength(0);
    expect(Object.keys(p.achievements)).toHaveLength(0);
  });
});

/* ------------------------------------------------------------------ *
 * §5.3 defaultSettings() — literal at `12-save.md:534`                 *
 * ------------------------------------------------------------------ */

const EXPECTED_SETTINGS: SettingsDoc = deepFreeze({
  camSensitivity: 1.0, // R-4.2 default, table `:131`
  difficulty: "normal", // R-11.5, table `:132`
  reduceMotion: false, // R-14.11, table `:133`
});

describe("defaultSettings() — §5.3 verbatim", () => {
  it("deep-equals the frozen §5.3 triple (12-save.md:534)", () => {
    expect(defaultSettings()).toEqual(EXPECTED_SETTINGS);
    expect(Object.keys(defaultSettings()).sort()).toEqual([
      "camSensitivity",
      "difficulty",
      "reduceMotion",
    ]);
  });
});

/* ------------------------------------------------------------------ *
 * §5.3 defaultCharacter() — literal at `12-save.md:539`                *
 * ------------------------------------------------------------------ */

const EXPECTED_CHARACTER: CharacterDoc = deepFreeze({
  bestRunScore: 0,
  bestSurvivalTimeS: 0,
  runsCompleted: 0,
  tier: 0,
});

describe("defaultCharacter() — §5.3 verbatim", () => {
  it("deep-equals the frozen §5.3 all-zeros (12-save.md:536-540)", () => {
    expect(defaultCharacter()).toEqual(EXPECTED_CHARACTER);
    expect(Object.keys(defaultCharacter()).sort()).toEqual([
      "bestRunScore",
      "bestSurvivalTimeS",
      "runsCompleted",
      "tier",
    ]);
  });
});

/* ------------------------------------------------------------------ *
 * freshness — §5.3 :522 "not by patching a partial object"             *
 * ------------------------------------------------------------------ */

describe("constructors hand out fresh objects, never shared state", () => {
  it("deep-mutating one defaultProfile() cannot contaminate the next call", () => {
    const first = defaultProfile();
    first.currency.essenceBalance = 999;
    first.metaUpgrades.levels.vitality = 7;
    first.unlocks.ownedCreatureIds.push("phantom");
    first.statistics.totalRuns = 42;
    first.progress.stages.some_stage = { completed: true };
    (first.achievements as Record<string, unknown>).retired_achievement = true;
    first.lastSettledRunId = 1;
    expect(defaultProfile()).toEqual(EXPECTED_PROFILE);
  });

  it("defaultSettings()/defaultCharacter() are independent per call too", () => {
    const settings = defaultSettings();
    settings.camSensitivity = 5.0;
    settings.difficulty = "hard";
    settings.reduceMotion = true;
    expect(defaultSettings()).toEqual(EXPECTED_SETTINGS);

    const character = defaultCharacter();
    character.tier = 3;
    character.bestRunScore = 100;
    expect(defaultCharacter()).toEqual(EXPECTED_CHARACTER);
  });
});
