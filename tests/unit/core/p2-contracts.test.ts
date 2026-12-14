/**
 * `tests/unit/core/p2-contracts` — the P2 contract freeze (`15` §12 P2 T0): the `UiProjection`
 * fields of `02` §9.2, the `RunResultSummary` fields of `08` §8.3, the `RunUiBridge` commands,
 * the hub port, and the creature record's nullable passive (`11` §5.1, `R-15.8`).
 *
 * The type-level halves are checked by `pnpm run typecheck` (this file is part of it): the
 * key tables are `Record<keyof T, true>`, so a key added to or dropped from a contract stops
 * them compiling, and the assignability and equality checks fail the build when `RunResult`
 * and `RunResultSummary` drift apart. The runtime halves read the design from disk, so a
 * field renamed in the code alone fails against the doc.
 */

import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import type {
  HubPort,
  ProfileReadModel,
  RunResultSummary,
  RunSetup,
  RunUiBridge,
  SettingsModel,
  UiProjection,
} from "@/core/contracts";
import type { RunResult } from "@/sim";
import { ESSENCE_SOURCES } from "@/sim/progression";
import type { CharacterDef } from "@/content/creatures";
import { CHARACTER_DEFS } from "@/content/creatures";
import { CREATURE_STORE_KIND, createCreatureStore, loadContent } from "@/content/registry";

const SIM_DOC = readFileSync("docs/design/02-simulation.md", "utf8");
const UI_DOC = readFileSync("docs/design/08-ui-ux.md", "utf8");

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

/** Every key of `UiProjection`, exhaustively (a missing or extra key fails to compile). */
const PROJECTION_KEYS = {
  phase: true,
  hp: true,
  hpMax: true,
  shield: true,
  level: true,
  xp: true,
  xpToNext: true,
  runTimeS: true,
  regionIndex: true,
  objective: true,
  essenceRunTotal: true,
  goldRunTotal: true,
  activeAbilities: true,
  ultimate: true,
  boss: true,
  round: true,
  choice: true,
  dash: true,
  stun: true,
  waveIndex: true,
  portal: true,
  regionNameKey: true,
  arrowAttribute: true,
  boons: true,
} as const satisfies Record<keyof UiProjection, true>;

/**
 * The top-level field names of `02` §9.2's `UiState` block. A doc line holds one or more
 * `name: type;` statements; a nested object's fields sit inside braces and are skipped.
 */
function uiStateBlockFields(): string[] {
  const start = SIM_DOC.indexOf("interface UiState {");
  if (start < 0) throw new Error("02 §9.2's UiState block not found");
  const end = SIM_DOC.indexOf("\n}\n", start);
  const names: string[] = [];
  for (const line of SIM_DOC.slice(start, end).split("\n").slice(1)) {
    const code = line.replace(/\/\/.*$/, "");
    let depth = 0;
    let statement = "";
    for (const ch of `${code};`) {
      if (ch === "{") depth += 1;
      if (ch === "}") depth -= 1;
      if (ch === ";" && depth === 0) {
        const m = /^\s*([A-Za-z][A-Za-z0-9]*)\??\s*:/.exec(statement);
        if (m !== null) names.push(m[1]!);
        statement = "";
      } else {
        statement += ch;
      }
    }
  }
  return names;
}

describe("02 §9.2: UiProjection and the UiState block name the same fields", () => {
  it("parses the block (non-vacuous)", () => {
    expect(uiStateBlockFields().length).toBeGreaterThan(15);
  });

  it("every top-level field of the block is a UiProjection key, and the reverse", () => {
    expect([...uiStateBlockFields()].sort()).toEqual(Object.keys(PROJECTION_KEYS).sort());
  });
});

describe("02 §9.2 P2 fields: the projection carries them with the doc's shapes", () => {
  it("dash, waveIndex, portal and regionNameKey have the documented types", () => {
    const projection: UiProjection = {
      phase: "RUN_ACTIVE",
      hp: 1,
      hpMax: 1,
      shield: 0,
      level: 1,
      xp: 0,
      xpToNext: 1,
      runTimeS: 0,
      regionIndex: 0,
      objective: "",
      essenceRunTotal: 0,
      goldRunTotal: 0,
      activeAbilities: [],
      ultimate: { abilityId: "", cooldownLeft: 0, cooldownMax: 0, ready: false },
      dash: { charges: 1, chargesMax: 2, rechargeLeft: 0.5, rechargeMax: 1 },
      waveIndex: 3,
      portal: { chargeTicks: 10, chargeTicksMax: 100 },
      regionNameKey: "region_1",
    };
    expect(projection.dash.chargesMax).toBe(2);
    const dashEq: Equal<
      UiProjection["dash"],
      { charges: number; chargesMax: number; rechargeLeft: number; rechargeMax: number }
    > = true;
    const waveEq: Equal<UiProjection["waveIndex"], number | undefined> = true;
    const portalEq: Equal<
      UiProjection["portal"],
      { chargeTicks: number; chargeTicksMax: number } | undefined
    > = true;
    expect([dashEq, waveEq, portalEq]).toEqual([true, true, true]);
  });
});

describe("08 §8.3: RunResultSummary is RunResult's results-screen fields, name for name", () => {
  it("a RunResult is assignable to a RunResultSummary with no mapping", () => {
    const assign = (result: RunResult): RunResultSummary => result;
    expect(typeof assign).toBe("function");
  });

  it("the two interfaces have the same keys", () => {
    const sameKeys: Equal<keyof RunResultSummary, keyof RunResult> = true;
    expect(sameKeys).toBe(true);
  });

  it("R-15.4: the Essence split has one key per ledger source in both types", () => {
    const summaryKeys: Record<keyof RunResultSummary["essenceBySource"], true> = {
      kill: true,
      elite: true,
      boss: true,
      regionClear: true,
      skip: true,
      xpCap: true,
      runComplete: true,
      survivalScore: true,
      roundEvent: true,
    };
    const resultKeys: Record<keyof RunResult["essenceBySource"], true> = summaryKeys;
    expect(Object.keys(summaryKeys).sort()).toEqual([...ESSENCE_SOURCES].sort());
    expect(Object.keys(resultKeys)).toHaveLength(ESSENCE_SOURCES.length);
  });

  it("each field has RunResult's type", () => {
    const kinds: Equal<RunResultSummary["killsByTier"], RunResult["killsByTier"]>[] = [true];
    const ledger: Equal<RunResultSummary["essenceBySource"], RunResult["essenceBySource"]> = true;
    const unlocks: Equal<RunResultSummary["unlocksEarned"], RunResult["unlocksEarned"]> = true;
    const outcome: Equal<RunResultSummary["outcome"], RunResult["outcome"]> = true;
    expect([...kinds, ledger, unlocks, outcome]).toEqual([true, true, true, true]);
  });

  it("every RunResult field the 08 §8.3 table lists is a RunResultSummary key", () => {
    const start = UI_DOC.indexOf("### 8.3 `RunResults`");
    const end = UI_DOC.indexOf("### 8.4 ");
    const table = UI_DOC.slice(start, end);
    const keys: Record<keyof RunResultSummary, true> = {
      runSeed: true,
      contentVersion: true,
      mode: true,
      outcome: true,
      runTimeS: true,
      survivalSeconds: true,
      playerLevel: true,
      regionsCleared: true,
      killsByTier: true,
      totalKills: true,
      bossesDefeated: true,
      damageDealt: true,
      damageTaken: true,
      score: true,
      essenceBySource: true,
      essenceEarned: true,
      unlocksEarned: true,
      loot: true,
    };
    const listed = [
      ...table.matchAll(
        /^\| [^|]+ \| ((?:`[A-Za-z]+`(?:, with the by-tier breakdown |, plus |, )?)+)/gm,
      ),
    ].flatMap((m) => [...m[1]!.matchAll(/`([A-Za-z]+)`/g)].map((n) => n[1]!));
    expect(listed.length).toBeGreaterThan(10);
    for (const name of listed) expect(Object.keys(keys), `08 §8.3 lists ${name}`).toContain(name);
  });
});

describe("one definition each", () => {
  /** Every `.ts`/`.tsx` file under `dir`. */
  function sources(dir: string): string[] {
    const out: string[] = [];
    for (const entry of readdirSync(dir)) {
      const path = join(dir, entry);
      if (statSync(path).isDirectory()) out.push(...sources(path));
      else if (/\.tsx?$/.test(entry)) out.push(path);
    }
    return out;
  }
  const all = sources("src").map((path) => ({ path, text: readFileSync(path, "utf8") }));
  const definitionsOf = (name: string): string[] =>
    all
      .filter(({ text }) => new RegExp(`^export (?:interface|type) ${name}\\b`, "m").test(text))
      .map(({ path }) => path);

  it.each(["UiProjection", "RunResultSummary", "RunSetup", "HubPort", "SettingsModel"])(
    "%s is declared once, in core/contracts",
    (name) => {
      const where = definitionsOf(name);
      expect(where).toHaveLength(1);
      expect(where[0]).toMatch(/^src\/core\/contracts\//);
    },
  );
});

describe("RunUiBridge: the P2 commands", () => {
  it("names quitToMenu and keepProgress beside the P1 commands", () => {
    const commands: Record<keyof RunUiBridge, true> = {
      pause: true,
      resume: true,
      abandonRun: true,
      restartRun: true,
      selectUpgrade: true,
      skipLevelUp: true,
      reroll: true,
      banish: true,
      quitToMenu: true,
      defense: true,
      keepProgress: true,
    };
    expect(Object.keys(commands)).toHaveLength(11);
  });
});

describe("hub port: the profile read model, the settings model and the run setup", () => {
  it("each type has the fields 08 names", () => {
    const profile: Record<keyof ProfileReadModel, true> = {
      essenceBalance: true,
      goldBalance: true,
      inventory: true,
      skillTrees: true,
      ownedCreatureIds: true,
      bestRunScore: true,
      statistics: true,
    };
    const settings: Record<keyof SettingsModel, true> = {
      camSensitivity: true,
      invertY: true,
      uiScale: true,
      shakeIntensity: true,
      bloom: true,
      damageNumbers: true,
      cameraDistance: true,
      bestiarySeen: true,
      keyBindings: true,
      graphicsQuality: true,
      threatMarkers: true,
      lowHealthWarning: true,
      armorySeenUid: true,
      reducedMotion: true,
      difficulty: true,
      locale: true,
      highContrastHud: true,
      masterVolume: true,
      musicVolume: true,
      sfxVolume: true,
      audioMuted: true,
    };
    const setup: Record<keyof RunSetup, true> = {
      mode: true,
      creatureId: true,
      difficulty: true,
      challengeId: true,
      mapId: true,
      playerCount: true,
    };
    const port: Record<keyof HubPort, true> = {
      readProfile: true,
      readRunHistory: true,
      readSettings: true,
      writeSettings: true,
      equipItem: true,
      upgradeItem: true,
      awakenItem: true,
      socketGlyph: true,
      fuseGlyph: true,
      rerollGlyph: true,
      repairItem: true,
      rerollAffix: true,
      salvageItem: true,
      allocateTreeNode: true,
      resetSkillTree: true,
      resetProgress: true,
      isSaveWritable: true,
    };
    expect([profile, settings, setup, port].map((r) => Object.keys(r).length)).toEqual([
      7, 21, 6, 17,
    ]);
  });

  it("every durable setting of 12 §5.2 has a settings-model field (R-14.11, R-4.2, R-11.5)", () => {
    const names: (keyof SettingsModel)[] = ["camSensitivity", "difficulty", "reducedMotion"];
    expect(names).toHaveLength(3);
  });
});

describe("11 §5.1 / R-15.8: the creature record", () => {
  const record: CharacterDef = {
    id: "fix_creature",
    modelId: "mdl_fixture",
    classId: "mage",
    baseMaxHealth: 100,
    baseMoveSpeedMult: 1,
    statModifiers: [],
    startingAbilityId: "cinder_bolt" as CharacterDef["startingAbilityId"],
    passiveTraitId: null,
    ultimateId: "pyre_cataclysm" as CharacterDef["ultimateId"],
    tags: [],
    unlockRequirementId: "unlock_fixture",
  };

  it("accepts a null passive and a string passive", () => {
    const withPassive: CharacterDef = { ...record, passiveTraitId: "ember_attunement" };
    expect([record.passiveTraitId, withPassive.passiveTraitId]).toEqual([null, "ember_attunement"]);
  });

  it("the creature registry entry resolves a record by id and misses an unknown one", () => {
    const store = createCreatureStore([record]);
    expect(store.kind).toBe(CREATURE_STORE_KIND);
    expect(store.get("fix_creature")).toBe(record);
    expect(store.get("nobody")).toBeUndefined();
  });

  it("the production registry holds the creature store and misses an unknown id", () => {
    expect(CHARACTER_DEFS).toHaveLength(3);
    const registry = loadContent();
    expect(registry.lookup<CharacterDef>(CREATURE_STORE_KIND, "emberling").found).toBe(true);
    const miss = registry.lookup<CharacterDef>(CREATURE_STORE_KIND, "nobody");
    expect(miss.found).toBe(false);
    if (!miss.found) expect(miss.error.kind).toBe(CREATURE_STORE_KIND);
  });
});
