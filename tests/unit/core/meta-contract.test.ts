/**
 * `tests/unit/core/meta-contract` — the P3 contract freeze (`15` §12 P3 T0): the meta stat
 * keys and `MetaStats` of `R-15.13`, the upgrade ids of `R-15.5`, and the record shapes of
 * `05` §9.1 and §10.1. The type-level halves compile under `pnpm run typecheck`; the runtime
 * halves read the design from disk, so a key renamed in the code alone fails against the doc.
 */

import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import type { MetaStatKey, MetaStats, MetaUpgradeId, UnlockId } from "@/core/contracts";
import type { MetaUpgradeDef, UnlockDef } from "@/content/meta";
import { META_UPGRADE_DEFS, UNLOCK_DEFS } from "@/content/meta";
import type { MetaUpgradeId as SaveMetaUpgradeId } from "@/services/save";
import type { RunConfig } from "@/sim";

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

const RULEBOOK = readFileSync("docs/design/01-core-rules.md", "utf8");
const PROGRESSION_DOC = readFileSync("docs/design/05-progression-meta.md", "utf8");

/** Every `MetaStatKey`, exhaustively (a missing or extra key fails to compile). */
const STAT_KEYS = {
  maxHealthPct: true,
  damagePct: true,
  moveSpeedPct: true,
  critChance: true,
  healingEffectivenessPct: true,
} as const satisfies Record<MetaStatKey, true>;

const UPGRADE_IDS = {
  vitality: true,
  power: true,
  agility: true,
  precision: true,
  recovery: true,
} as const satisfies Record<MetaUpgradeId, true>;

describe("the rulebook meta stat keys and MetaStats (rule cited in the header)", () => {
  it("the five keys are the five the rulebook names", () => {
    const section = RULEBOOK.slice(RULEBOOK.indexOf("**R-15.13"));
    for (const key of Object.keys(STAT_KEYS)) expect(section).toContain(`\`${key}\``);
    expect(Object.keys(STAT_KEYS)).toHaveLength(5);
  });

  it("a partial record of the keys is a MetaStats, and an unknown key is not", () => {
    const partial: Partial<Record<MetaStatKey, number>> = { maxHealthPct: 0.04 };
    const accepted: MetaStats = partial;
    // @ts-expect-error an unknown key is not a MetaStatKey
    const rejected: MetaStats = { fortunePct: 0.1 };
    const empty: MetaStats = {};
    expect([accepted, rejected, empty]).toHaveLength(3);
    const exact: Equal<MetaStats, Readonly<Partial<Record<MetaStatKey, number>>>> = true;
    expect(exact).toBe(true);
  });

  it("R-18.15: RunConfig.metaStats is typed MetaStats", () => {
    const same: Equal<RunConfig["metaStats"], MetaStats> = true;
    expect(same).toBe(true);
  });
});

describe("R-15.5 MetaUpgradeId", () => {
  it("R-15.5: the save document and the contract share one id union", () => {
    const same: Equal<SaveMetaUpgradeId, MetaUpgradeId> = true;
    expect(same).toBe(true);
    for (const id of Object.keys(UPGRADE_IDS)) expect(PROGRESSION_DOC).toContain(`'${id}'`);
  });
});

describe("05 §9.1, §10.1 the record shapes", () => {
  it("MetaUpgradeDef carries the 05 §9.1 fields", () => {
    // The optional localized display fields (`11` §4 (11.4.9)) are owned by `11`,
    // not by `05` §9.1, so they are outside this pin.
    const keys = {
      id: true,
      displayName: true,
      description: true,
      stat: true,
      effectPerLevel: true,
      costBase: true,
      levelMax: true,
      iconId: true,
    } as const satisfies Record<
      Exclude<keyof MetaUpgradeDef, "nameZhHant" | "descriptionZhHant">,
      true
    >;
    const field = /interface MetaUpgradeDef \{([\s\S]*?)\n\}/.exec(PROGRESSION_DOC)?.[1] ?? "";
    for (const key of Object.keys(keys)) expect(field).toContain(`${key}:`);
  });

  it("UnlockDef carries the 05 §10.1 fields and an UnlockId is unlock_<creature>", () => {
    // The optional localized requirement line (`11` §4 (11.4.9)) is outside this pin.
    const keys = {
      id: true,
      creatureId: true,
      trigger: true,
      requirementText: true,
    } as const satisfies Record<Exclude<keyof UnlockDef, "requirementTextZhHant">, true>;
    const field = /interface UnlockDef \{([\s\S]*?)\n\}/.exec(PROGRESSION_DOC)?.[1] ?? "";
    for (const key of Object.keys(keys)) expect(field).toContain(`${key}:`);
    const ok: UnlockId = "unlock_thornback";
    // @ts-expect-error an id without the prefix is not an UnlockId
    const bad: UnlockId = "thornback";
    expect([ok, bad]).toHaveLength(2);
  });

  it("the registries hold the authored records (R-15.5, R-15.7)", () => {
    expect(META_UPGRADE_DEFS).toHaveLength(5);
    expect(UNLOCK_DEFS).toHaveLength(3);
  });
});

/** Source files under `dir`, recursively. */
function sources(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...sources(path));
    else if (/\.tsx?$/.test(name)) out.push(path);
  }
  return out;
}

describe("each meta contract type is declared once", () => {
  it("MetaUpgradeId, MetaStatKey, MetaStats and UnlockId have one declaration under src", () => {
    const text = sources("src").map((p) => [p, readFileSync(p, "utf8")] as const);
    for (const name of ["MetaUpgradeId", "MetaStatKey", "MetaStats", "UnlockId"]) {
      const declared = text
        .filter(([, src]) => new RegExp(`^export (type|interface) ${name}\\b`, "m").test(src))
        .map(([p]) => p);
      expect(declared, `${name} declared in`).toEqual(["src/core/contracts/meta.ts"]);
    }
  });
});
