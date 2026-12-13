import { describe, expect, it } from "vitest";
import { ABILITY_DEFS, abilityDefsById } from "@/content/abilities";
import {
  CLASS_DEFS,
  CLASS_START_DPS_MIN,
  archer,
  basicAttackDamage,
  basicAttackRate,
  classStat,
  dashPeriodS,
  mage,
  validateClasses,
  warrior,
  type ClassDef,
} from "@/content/classes";
import { CHARACTER_DEFS } from "@/content/creatures";
import type { CharacterDef } from "@/content/creatures";
import type { ClassId, UpgradeStatKey } from "@/content/keys";
import { PLAYER_BASE_HEALTH, PLAYER_MAX_SPEED_MPS } from "@/content/player";
import {
  createContentResolver,
  validateCreature,
  validateCreatureCatalog,
} from "@/content/registry";

const ABILITIES = abilityDefsById(ABILITY_DEFS);
const basic = (def: ClassDef) => ABILITIES.get(def.basicAttackId)!;

/** The class table with `id`'s record replaced by `patch(record)`. */
function tableWith(id: ClassId, patch: (def: ClassDef) => ClassDef): ClassDef[] {
  return CLASS_DEFS.map((def) => (def.id === id ? patch(def) : def));
}

/** `def` with its `stat` entry set to `value`. */
function withStat(def: ClassDef, stat: UpgradeStatKey, value: number): ClassDef {
  const mode = stat === "damageReduction" || stat === "evadeChance" ? "flat" : "pct";
  return {
    ...def,
    statModifiers: [...def.statModifiers.filter((m) => m.stat !== stat), { stat, mode, value }],
  };
}

describe("the class table (R-20.1, R-20.2, R-20.5)", () => {
  it("R-20.1: three classes, each played by exactly one creature on its basic attack", () => {
    expect(CLASS_DEFS.map((c) => c.id)).toEqual(["archer", "mage", "warrior"]);
    const played = Object.fromEntries(CHARACTER_DEFS.map((c) => [c.id, c.classId]));
    expect(played).toEqual({ aquafin: "archer", emberling: "mage", thornback: "warrior" });
    for (const creature of CHARACTER_DEFS) {
      const cls = CLASS_DEFS.find((c) => c.id === creature.classId)!;
      expect(creature.startingAbilityId).toBe(cls.basicAttackId);
      expect(creature.baseMaxHealth).toBe(PLAYER_BASE_HEALTH * cls.healthMult);
      expect(creature.baseMoveSpeedMult).toBe(cls.moveSpeedMult);
      expect(creature.statModifiers).toBe(cls.statModifiers);
    }
    expect(CHARACTER_DEFS.map((c) => c.ultimateId)).toEqual([
      "pyre_cataclysm",
      "quickening_gale",
      "sundering_arc",
    ]);
  });

  it("R-20.5: the six orderings hold on the shipped records", () => {
    const hp = (c: ClassDef) => PLAYER_BASE_HEALTH * c.healthMult;
    const dr = (c: ClassDef) => classStat(c, "damageReduction");
    expect(hp(warrior)).toBeGreaterThan(hp(archer));
    expect(hp(archer)).toBeGreaterThan(hp(mage));
    expect(dr(warrior)).toBeGreaterThan(dr(archer));
    expect(dr(archer)).toBeGreaterThan(dr(mage));

    const speed = (c: ClassDef) => PLAYER_MAX_SPEED_MPS * c.moveSpeedMult;
    const dash = (c: ClassDef) => dashPeriodS(classStat(c, "dashRechargePct"));
    expect(speed(archer)).toBeGreaterThan(speed(mage));
    expect(speed(mage)).toBeGreaterThan(speed(warrior));
    expect(dash(archer)).toBeLessThan(dash(mage));
    expect(dash(mage)).toBeLessThan(dash(warrior));

    const area = (c: ClassDef) => 1 + classStat(c, "areaDamagePct");
    expect(area(mage)).toBeGreaterThan(area(warrior));
    expect(area(warrior)).toBeGreaterThan(area(archer));

    const cast = (c: ClassDef) => 1 / (1 - classStat(c, "skillCooldownPct"));
    expect(cast(archer)).toBeGreaterThan(cast(warrior));
    expect(cast(warrior)).toBeGreaterThan(cast(mage));

    for (const weapon of warrior.weaponTypes) {
      const rate = basicAttackRate(warrior, basic(warrior), weapon);
      expect(basicAttackRate(archer, basic(archer), "bow")).toBeGreaterThan(rate);
      expect(rate).toBeGreaterThan(basicAttackRate(mage, basic(mage), "staff"));
      const damage = basicAttackDamage(warrior, basic(warrior), weapon);
      expect(damage).toBeGreaterThan(basicAttackDamage(archer, basic(archer), "bow"));
    }
    // The Mage is exempt from the per-hit ordering (R-20.5's amendment, D-594): it hits hardest.
    for (const weapon of warrior.weaponTypes) {
      expect(basicAttackDamage(mage, basic(mage), "staff")).toBeGreaterThan(
        basicAttackDamage(warrior, basic(warrior), weapon),
      );
    }
  });

  it("R-20.8: the worked figures", () => {
    expect(basicAttackDamage(warrior, basic(warrior), "sword_shield")).toBeCloseTo(33.6, 6);
    expect(basicAttackDamage(warrior, basic(warrior), "greatsword")).toBeCloseTo(40.6, 6);
    expect(basicAttackDamage(archer, basic(archer), "bow")).toBeCloseTo(16, 6);
    expect(basicAttackDamage(mage, basic(mage), "staff")).toBeCloseTo(49.87, 1);
    expect(basicAttackRate(archer, basic(archer), "bow")).toBeCloseTo(1.6, 6);
    expect(basicAttackRate(warrior, basic(warrior), "sword_shield")).toBeCloseTo(1.38, 6);
    expect(basicAttackRate(warrior, basic(warrior), "greatsword")).toBeCloseTo(1.18, 6);
    expect(basicAttackRate(mage, basic(mage), "staff")).toBeCloseTo(0.5674, 4);
    expect(dashPeriodS(classStat(archer, "dashRechargePct"))).toBeCloseTo(2.375, 6);
    expect(dashPeriodS(classStat(mage, "dashRechargePct"))).toBeCloseTo(2.5, 6);
    expect(dashPeriodS(classStat(warrior, "dashRechargePct"))).toBeCloseTo(3.0, 6);
    const dps = (c: ClassDef, w: ClassDef["weaponTypes"][number]) =>
      basicAttackDamage(c, basic(c), w) * basicAttackRate(c, basic(c), w);
    expect(dps(archer, "bow")).toBeCloseTo(25.6, 1);
    expect(dps(warrior, "sword_shield")).toBeCloseTo(46.4, 1);
    expect(dps(warrior, "greatsword")).toBeCloseTo(47.9, 1);
    expect(dps(mage, "staff")).toBeCloseTo(28.29, 1);
  });
});

describe("the class validator (R-20.5, R-20.10)", () => {
  it("is green on the shipped table", () => {
    expect(validateClasses(CLASS_DEFS, ABILITIES)).toEqual([]);
  });

  /** Each row: the field a failure names, the order, and a patch that lifts a class past any other. */
  const rows: readonly [string, readonly ClassId[], (d: ClassDef) => ClassDef][] = [
    ["healthMult", ["warrior", "archer", "mage"], (d) => ({ ...d, healthMult: 10 })],
    [
      "statModifiers.damageReduction",
      ["warrior", "archer", "mage"],
      (d) => withStat(d, "damageReduction", 0.9),
    ],
    ["moveSpeedMult", ["archer", "mage", "warrior"], (d) => ({ ...d, moveSpeedMult: 10 })],
    [
      "statModifiers.dashRechargePct",
      ["archer", "mage", "warrior"],
      (d) => withStat(d, "dashRechargePct", 0.45),
    ],
    [
      "statModifiers.areaDamagePct",
      ["mage", "warrior", "archer"],
      (d) => withStat(d, "areaDamagePct", 5),
    ],
    [
      "statModifiers.skillCooldownPct",
      ["archer", "warrior", "mage"],
      (d) => withStat(d, "skillCooldownPct", 0.9),
    ],
    [
      "statModifiers.basicAttackSpeedPct",
      ["archer", "warrior", "mage"],
      (d) => withStat(d, "basicAttackSpeedPct", 5),
    ],
    [
      "statModifiers.basicAttackDamagePct",
      ["warrior", "archer"],
      (d) => withStat(d, "basicAttackDamagePct", 5),
    ],
  ];

  for (const [field, order, lift] of rows) {
    for (let pair = 0; pair + 1 < order.length; pair += 1) {
      const lower = order[pair + 1]!;
      it(`R-20.5: ${field} is red when ${lower} is lifted past ${order[pair]}`, () => {
        const issues = validateClasses(tableWith(lower, lift), ABILITIES);
        expect(issues).toContainEqual(
          expect.objectContaining({
            file: `content/classes/${lower}.ts`,
            field: `${lower}.${field}`,
            ruleId: "R-20.5",
          }),
        );
      });
    }
  }

  it("R-20.5: the per-hit row accepts the Mage above both and rejects Archer at or above Warrior", () => {
    expect(validateClasses(CLASS_DEFS, ABILITIES)).toEqual([]);
    const archerAbove = tableWith("archer", (d) => withStat(d, "basicAttackDamagePct", 1.6));
    expect(validateClasses(archerAbove, ABILITIES).map((i) => i.field)).toContain(
      "archer.statModifiers.basicAttackDamagePct",
    );
  });

  it("R-20.5: a tie is red (every comparison is strict)", () => {
    const issues = validateClasses(
      tableWith("archer", (d) => ({ ...d, healthMult: warrior.healthMult })),
      ABILITIES,
    );
    expect(issues.map((i) => i.field)).toContain("archer.healthMult");
  });

  it("R-20.10: a basic attack below CLASS_START_DPS_MIN is red, naming the class file", () => {
    const weak = tableWith("mage", (d) => withStat(d, "basicAttackDamagePct", -0.5));
    expect(validateClasses(weak, ABILITIES)).toContainEqual(
      expect.objectContaining({ file: "content/classes/mage.ts", ruleId: "R-20.10" }),
    );
    expect(CLASS_START_DPS_MIN).toBe(25.5);
  });
});

describe("the creature record's class (R-20.1, R-20.6)", () => {
  const resolver = createContentResolver();
  const ember = CHARACTER_DEFS.find((c) => c.id === "emberling")!;

  it("R-20.6: a starting ability that is not the class's basic attack is rejected", () => {
    const def: CharacterDef = { ...ember, startingAbilityId: basic(archer).id };
    const issues = validateCreature(def, "content/creatures/emberling.ts", resolver);
    expect(issues).toContainEqual(
      expect.objectContaining({ field: "emberling.startingAbilityId", ruleId: "R-20.6" }),
    );
    expect(validateCreature(ember, "content/creatures/emberling.ts", resolver)).toEqual([]);
  });

  it("R-20.1: two creatures of one class are rejected", () => {
    const twin: CharacterDef = { ...ember, id: "twin" };
    const report = validateCreatureCatalog(
      [ember, twin].map((def) => ({ file: `content/creatures/${def.id}.ts`, def })),
      resolver,
    );
    expect(report.issues).toContainEqual(
      expect.objectContaining({ field: "twin.classId", ruleId: "R-20.1" }),
    );
  });
});
