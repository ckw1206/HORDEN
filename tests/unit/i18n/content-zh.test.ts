/**
 * The content zh-Hant-TW gate (docs/design/localization-zh-hant.md § 2, `11` §4 (11.4.9)):
 * every display record that carries English display text carries the zh-Hant-TW counterpart
 * for the same field, and every such value passes the no-Hans gate's checks
 * (`tools/i18n/no-hans.mjs`). Localized fields stay out of `contentVersion` canonicalisation,
 * so this gate is the counterpart's only enforcement.
 */

import { describe, expect, it } from "vitest";

import { ABILITY_DEFS } from "@/content/abilities";
import { BOSS_DEFS } from "@/content/bosses";
import { CHARACTER_DEFS } from "@/content/creatures";
import { ELITE_DEFS } from "@/content/enemies/elites";
import { EVOLUTION_DEFS } from "@/content/evolutions";
import { ROUND_EVENT_DEFS } from "@/content/events";
import { MAP_DEF, VERDANT_REGIONS } from "@/content/maps/verdant_wilds";
import { META_UPGRADE_DEFS, UNLOCK_DEFS } from "@/content/meta";
import { UPGRADE_DEFS } from "@/content/upgrades";

import { findBannedWords, findHansChars } from "../../../tools/i18n/no-hans.mjs";

/** One English display field paired with the localized field that must mirror it. */
type FieldPair = readonly [en: string, zh: string];

const NAME: FieldPair = ["name", "nameZhHant"];
const DISPLAY_NAME: FieldPair = ["displayName", "nameZhHant"];
const DESCRIPTION: FieldPair = ["description", "descriptionZhHant"];
const EFFECT: FieldPair = ["effectText", "effectTextZhHant"];
const REQUIREMENT: FieldPair = ["requirementText", "requirementTextZhHant"];

interface Family {
  readonly name: string;
  readonly defs: readonly object[];
  readonly fields: readonly FieldPair[];
}

/** The families with a shipped display site. Every value is read through the real records. */
const COVERED: readonly Family[] = [
  { name: "upgrades", defs: UPGRADE_DEFS, fields: [NAME, DESCRIPTION] },
  { name: "evolutions", defs: EVOLUTION_DEFS, fields: [NAME, DESCRIPTION, EFFECT] },
  { name: "abilities", defs: ABILITY_DEFS, fields: [NAME, DESCRIPTION] },
  { name: "round events", defs: ROUND_EVENT_DEFS, fields: [DISPLAY_NAME, DESCRIPTION] },
  { name: "bosses", defs: BOSS_DEFS, fields: [DISPLAY_NAME] },
  { name: "elites", defs: ELITE_DEFS, fields: [DISPLAY_NAME] },
  { name: "regions", defs: VERDANT_REGIONS, fields: [DISPLAY_NAME] },
  { name: "map", defs: [MAP_DEF], fields: [DISPLAY_NAME] },
  { name: "creatures", defs: CHARACTER_DEFS, fields: [DISPLAY_NAME, DESCRIPTION] },
  { name: "meta upgrades", defs: META_UPGRADE_DEFS, fields: [DISPLAY_NAME, DESCRIPTION] },
  { name: "unlocks", defs: UNLOCK_DEFS, fields: [REQUIREMENT] },
];

/**
 * Exempt families — the basic `EnemyDef` roster, the map `HazardDef` records and the
 * player — carry no zh counterpart because no shipped screen shows their records' text;
 * a bestiary is deferred (docs/design/localization-zh-hant.md § 2).
 */
export const EXEMPT_FAMILIES: readonly string[] = ["enemies", "hazards", "player"];

function text(value: unknown): boolean {
  return typeof value === "string" && value.length > 0;
}

/** The display fields of `def` whose English text has no zh-Hant-TW counterpart. */
function zhGaps(def: object, fields: readonly FieldPair[]): string[] {
  const gaps: string[] = [];
  for (const [en, zh] of fields) {
    const record = def as Record<string, unknown>;
    if (text(record[en]) && !text(record[zh])) gaps.push(en);
  }
  return gaps;
}

/** One line per level of an ability track; both `upgradeTrack` and `levelDescriptions` rows. */
function trackGaps(entry: object): string[] {
  return zhGaps(entry, [EFFECT]);
}

function allZhValues(): { readonly at: string; readonly value: string }[] {
  const out: { at: string; value: string }[] = [];
  for (const family of COVERED) {
    for (const def of family.defs) {
      const record = def as Record<string, unknown>;
      const id = String(record["id"] ?? family.name);
      for (const [, zh] of family.fields) {
        if (text(record[zh]))
          out.push({ at: `${family.name}.${id}.${zh}`, value: record[zh] as string });
      }
      for (const key of ["upgradeTrack", "levelDescriptions"]) {
        const rows = record[key];
        if (!Array.isArray(rows)) continue;
        for (const row of rows) {
          const entry = row as Record<string, unknown>;
          if (text(entry[EFFECT[1]])) {
            out.push({
              at: `${family.name}.${id}.${key}.${String(entry["level"])}`,
              value: entry[EFFECT[1]] as string,
            });
          }
        }
      }
    }
  }
  return out;
}

describe("content zh-Hant-TW gate: every display record carries its counterpart", () => {
  it("has no English display field without a zh counterpart, in any covered family", () => {
    const missing: string[] = [];
    for (const family of COVERED) {
      for (const def of family.defs) {
        const id = String((def as Record<string, unknown>)["id"] ?? "?");
        for (const gap of zhGaps(def, family.fields)) {
          missing.push(`${family.name}.${id}.${gap}`);
        }
      }
    }
    for (const ability of ABILITY_DEFS) {
      for (const row of ability.upgradeTrack) {
        if (trackGaps(row).length > 0)
          missing.push(`abilities.${ability.id}.upgradeTrack.${row.level}`);
      }
      for (const row of ability.levelDescriptions) {
        if (trackGaps(row).length > 0)
          missing.push(`abilities.${ability.id}.levelDescriptions.${row.level}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it("collects a substantial corpus, so the scan cannot pass vacuously", () => {
    const values = allZhValues();
    expect(values.length).toBeGreaterThan(100);
    expect(values.every((entry) => entry.value.length > 0)).toBe(true);
  });

  it("passes the no-Hans gate checks on every zh content value", () => {
    for (const entry of allZhValues()) {
      expect(findHansChars(entry.value), entry.at).toEqual([]);
      expect(findBannedWords(entry.value), entry.at).toEqual([]);
    }
  });

  it("reports the fields a record loses when its counterparts are deleted", () => {
    const crit = UPGRADE_DEFS.find((def) => def.id === "up_attr_crit");
    expect(crit).toBeDefined();
    const stripped = structuredClone(crit) as unknown as Record<string, unknown>;
    delete stripped["nameZhHant"];
    delete stripped["descriptionZhHant"];
    expect(zhGaps(stripped, [NAME, DESCRIPTION]).sort()).toEqual(["description", "name"]);
    const darts = ABILITY_DEFS.find((def) => def.id === "umbral_darts");
    const trackRow = structuredClone(darts?.upgradeTrack[3]) as unknown as Record<string, unknown>;
    delete trackRow["effectTextZhHant"];
    expect(trackGaps(trackRow)).toEqual(["effectText"]);
    // The control: the untouched record reports no gap, so the probe really is the deletion.
    expect(zhGaps(crit as object, [NAME, DESCRIPTION])).toEqual([]);
    expect(trackGaps(darts?.upgradeTrack[3] as object)).toEqual([]);
  });
});

describe("content zh-Hant-TW gate: ratified terms", () => {
  it("uses 爆擊率 for the crit chance texts that carry a crit rate in English", () => {
    const crit = UPGRADE_DEFS.find((def) => def.id === "up_attr_crit");
    expect(crit?.description).toContain("crit chance");
    expect(crit?.descriptionZhHant).toContain("爆擊率");
    const darts = ABILITY_DEFS.find((def) => def.id === "umbral_darts");
    const level4 = darts?.upgradeTrack.find((row) => row.level === 4);
    expect(level4?.effectText).toContain("Crit chance");
    expect(level4?.effectTextZhHant).toContain("爆擊率");
  });

  /** An English text carrying 頭目/精英 wording must show the ratified zh term in its counterpart. */
  function carriesTerm(enText: string, zhText: string): readonly string[] {
    const faults: string[] = [];
    if (/\bboss(?:es)?\b/i.test(enText) && !zhText.includes("頭目")) faults.push("頭目");
    if (/\belite(?:s)?\b/i.test(enText) && !zhText.includes("精英")) faults.push("精英");
    return faults;
  }

  it("holds the head/elite term rule on every covered English field", () => {
    const faults: string[] = [];
    for (const family of COVERED) {
      for (const def of family.defs) {
        const record = def as Record<string, unknown>;
        for (const [en, zh] of family.fields) {
          if (text(record[en]) && text(record[zh])) {
            for (const fault of carriesTerm(record[en] as string, record[zh] as string)) {
              faults.push(`${family.name}.${String(record["id"])}.${en}: missing ${fault}`);
            }
          }
        }
      }
    }
    expect(faults).toEqual([]);
  });

  it("flags a carrier whose counterpart drops the term and passes every other shape", () => {
    // Both directions: the rule fires on a wrong pairing and stays quiet otherwise.
    expect(carriesTerm("Elite of the boss", "王者")).toEqual(["頭目", "精英"]);
    expect(carriesTerm("Boss of the grove", "頭目")).toEqual([]);
    expect(carriesTerm("The Elite", "精英")).toEqual([]);
    expect(carriesTerm("A wandering beast", "野獸")).toEqual([]);
  });
});
