import { describe, expect, it } from "vitest";
import { BOSS_DEFS } from "@/content/bosses";
import { CHARACTER_DEFS } from "@/content/creatures";
import {
  META_STAT_MULT_CAP,
  META_UPGRADE_DEFS,
  META_UPGRADE_SOURCES,
  UNLOCK_DEFS,
  UNLOCK_SOURCES,
  type MetaUpgradeDef,
  type UnlockDef,
} from "@/content/meta";
import {
  loadContent,
  metaUpgradeCost,
  validateAuthoredContent,
  validateMetaUpgrade,
  validateMetaUpgradeCatalog,
  validateUnlock,
  validateUnlockCatalog,
  type UnlockContext,
} from "@/content/registry";
import { META_UPGRADE_LEVEL_MAX } from "@/services/save/validate";
import { defaultProfile } from "@/services/save/defaults";

/** R-15.5's table, written out independently of the records. */
const R_15_5 = {
  vitality: { stat: "maxHealthPct", effect: 0.04, base: 50 },
  power: { stat: "damagePct", effect: 0.03, base: 50 },
  agility: { stat: "moveSpeedPct", effect: 0.02, base: 50 },
  precision: { stat: "critChance", effect: 0.015, base: 60 },
  recovery: { stat: "healingEffectivenessPct", effect: 0.05, base: 40 },
} as const;

const CTX: UnlockContext = {
  creatures: CHARACTER_DEFS,
  bossIds: new Set(BOSS_DEFS.map((b) => b.id)),
  runModes: ["classic", "survival"],
};

const vitality = META_UPGRADE_DEFS.find((d) => d.id === "vitality") as MetaUpgradeDef;
const aquafin = UNLOCK_DEFS.find((d) => d.creatureId === "aquafin") as UnlockDef;

function upgradeIssues(def: MetaUpgradeDef) {
  return validateMetaUpgrade(def, "content/meta/upgrades/x.ts");
}
function expectRejected(
  issues: readonly { file: string; field: string; ruleId: string }[],
  field: string,
  ruleId: string,
) {
  const hit = issues.find((i) => i.field.endsWith(field) && i.ruleId === ruleId);
  expect(hit, JSON.stringify(issues)).toBeDefined();
  expect(hit?.file).toMatch(/^content\/meta\//);
}

describe("permanent upgrade records (R-15.5, R-15.13)", () => {
  it("are exactly the five D2 save keys", () => {
    const keys = Object.keys(defaultProfile().metaUpgrades.levels).sort();
    expect(META_UPGRADE_DEFS.map((d) => d.id).sort()).toEqual(keys);
  });

  it("match R-15.5's stat, effect and level cap", () => {
    for (const def of META_UPGRADE_DEFS) {
      const row = R_15_5[def.id];
      expect([def.stat, def.effectPerLevel, def.costBase]).toEqual([
        row.stat,
        row.effect,
        row.base,
      ]);
      expect(def.levelMax).toBe(META_UPGRADE_LEVEL_MAX);
    }
  });

  it("reproduce R-15.5's price at every level, strictly increasing", () => {
    for (const def of META_UPGRADE_DEFS) {
      let prev = 0;
      for (let level = 0; level < META_UPGRADE_LEVEL_MAX; level++) {
        const price = metaUpgradeCost(def, level);
        expect(price).toBe(R_15_5[def.id].base * (level + 1));
        expect(price).toBeGreaterThan(prev);
        prev = price;
      }
    }
  });

  it("ship with no validation issue", () => {
    expect(validateMetaUpgradeCatalog(META_UPGRADE_SOURCES)).toEqual({ issues: [], ok: true });
    expect(() => validateAuthoredContent()).not.toThrow();
    expect(() => loadContent()).not.toThrow();
  });

  it("keep every stat's level-max sum consistent with the R-15.9 clamp", () => {
    for (const def of META_UPGRADE_DEFS) {
      expect(def.effectPerLevel).toBeLessThanOrEqual(META_STAT_MULT_CAP - 1);
    }
  });
});

describe("permanent upgrade validator rejections name file, field and rule", () => {
  it("rejects a wrong id set", () => {
    const rest = META_UPGRADE_SOURCES.slice(1);
    const missing = validateMetaUpgradeCatalog(rest);
    expectRejected(missing.issues, "vitality.id", "R-15.5");
    const extra = { file: "content/meta/upgrades/luck.ts", def: { ...vitality, id: "luck" } };
    const wrong = validateMetaUpgradeCatalog([...META_UPGRADE_SOURCES, extra as never]);
    expectRejected(wrong.issues, "luck.id", "R-15.5");
  });

  it("rejects a duplicate id", () => {
    const dup = validateMetaUpgradeCatalog([...META_UPGRADE_SOURCES, META_UPGRADE_SOURCES[0]!]);
    expectRejected(dup.issues, "vitality.id", "R-15.5");
  });

  it("rejects a cost ladder that does not ascend", () => {
    expectRejected(upgradeIssues({ ...vitality, costBase: 0 }), "costBase", "R-15.5");
    expectRejected(upgradeIssues({ ...vitality, costBase: -50 }), "costBase", "R-15.5");
  });

  it("rejects a ladder that does not reproduce R-15.5", () => {
    expectRejected(upgradeIssues({ ...vitality, costBase: 55 }), "costBase", "R-15.5");
  });

  it("rejects a wrong levelMax, effect, stat and a non-positive effect", () => {
    expectRejected(upgradeIssues({ ...vitality, levelMax: 9 }), "levelMax", "R-15.5");
    expectRejected(
      upgradeIssues({ ...vitality, effectPerLevel: 0.05 }),
      "effectPerLevel",
      "R-15.5",
    );
    expectRejected(upgradeIssues({ ...vitality, effectPerLevel: 0 }), "effectPerLevel", "R-15.5");
    expectRejected(upgradeIssues({ ...vitality, stat: "damagePct" }), "stat", "R-15.13");
    expectRejected(upgradeIssues({ ...vitality, stat: "bogus" as never }), "stat", "R-15.13");
  });

  it("rejects an effect whose single level exceeds the R-15.9 clamp", () => {
    expectRejected(upgradeIssues({ ...vitality, effectPerLevel: 0.3 }), "effectPerLevel", "R-15.9");
  });
});

describe("unlock records (R-15.7, R-15.11)", () => {
  it("equal R-15.7's table", () => {
    const byCreature = Object.fromEntries(UNLOCK_DEFS.map((d) => [d.creatureId, d]));
    expect(Object.keys(byCreature).sort()).toEqual(["aquafin", "emberling", "thornback"]);
    expect(byCreature.emberling?.trigger).toEqual({ kind: "starter" });
    expect(byCreature.aquafin?.trigger).toEqual({
      kind: "bossDefeat",
      bossId: "guardian_rootbeast",
    });
    expect(byCreature.thornback?.trigger).toEqual({ kind: "stageCompletion", mode: "classic" });
    for (const def of UNLOCK_DEFS) {
      expect(def.id).toBe(`unlock_${def.creatureId}`);
      expect(def.requirementText).not.toBe("");
    }
  });

  it("is named by every creature's unlockRequirementId", () => {
    const ids = new Set(UNLOCK_DEFS.map((d) => d.id));
    for (const c of CHARACTER_DEFS) expect(ids.has(c.unlockRequirementId as never)).toBe(true);
  });

  it("ship with no validation issue", () => {
    expect(validateUnlockCatalog(UNLOCK_SOURCES, CTX)).toEqual({ issues: [], ok: true });
  });
});

describe("unlock validator rejections name file, field and rule", () => {
  const file = "content/meta/unlocks/unlock-aquafin.ts";
  const check = (def: UnlockDef) => validateUnlock(def, file, CTX);

  it("rejects an unresolved boss id", () => {
    const bad = { ...aquafin, trigger: { kind: "bossDefeat", bossId: "nobody" } } as UnlockDef;
    expectRejected(check(bad), "trigger.bossId", "R-15.7");
  });

  it("rejects a purchasable unlock", () => {
    const bad = { ...aquafin, trigger: { kind: "essencePurchase", cost: 100 } } as UnlockDef;
    expectRejected(check(bad), "trigger.kind", "R-15.11");
  });

  it("rejects the other post-MVP triggers", () => {
    for (const trigger of [
      { kind: "challenge", challengeId: "c" },
      { kind: "exploration", regionId: "r", milestoneId: "m" },
      { kind: "achievement", achievementId: "a" },
    ]) {
      expectRejected(check({ ...aquafin, trigger } as UnlockDef), "trigger.kind", "R-15.11");
    }
  });

  it("rejects a second starter, an unknown creature and an empty line", () => {
    expectRejected(check({ ...aquafin, trigger: { kind: "starter" } }), "trigger.kind", "R-15.7");
    expectRejected(check({ ...aquafin, creatureId: "ghost" }), "creatureId", "R-15.7");
    expectRejected(check({ ...aquafin, requirementText: " " }), "requirementText", "R-15.7");
  });

  it("rejects a unlock id that is not the creature's unlockRequirementId", () => {
    expectRejected(check({ ...aquafin, id: "unlock_other" }), "id", "R-15.7");
  });

  it("rejects a bad mode, a duplicate creature, a missing creature and a drifted trigger", () => {
    const badMode = {
      ...aquafin,
      trigger: { kind: "stageCompletion", mode: "endless" },
    } as unknown as UnlockDef;
    expectRejected(check(badMode), "trigger.mode", "R-15.7");
    const twice = validateUnlockCatalog([...UNLOCK_SOURCES, UNLOCK_SOURCES[1]!], CTX);
    expectRejected(twice.issues, "creatureId", "R-15.7");
    const missing = validateUnlockCatalog(UNLOCK_SOURCES.slice(1), CTX);
    expectRejected(missing.issues, "emberling.unlock", "R-15.7");
    const drift = {
      ...aquafin,
      trigger: { kind: "stageCompletion", mode: "classic" },
    } as UnlockDef;
    const drifted = validateUnlockCatalog(
      [{ file, def: drift }, ...UNLOCK_SOURCES.slice(0, 1)],
      CTX,
    );
    expectRejected(drifted.issues, "unlock_aquafin.trigger", "R-15.7");
  });
});
