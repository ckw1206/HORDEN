/**
 * The constants and kit composition of branch B2, each against the rulebook's own tables
 * (`01` §20.7, `R-21.1`, `R-21.13`, `R-23.3`): the values are transcribed here from the rule
 * text, so a drifted record fails.
 */
import { describe, expect, it } from "vitest";
import { ABILITY_DEFS, abilityDefsById } from "@/content/abilities";
import {
  BASIC_ATTACK_INTERVAL_FLOOR_S,
  BLINK_IFRAME_S,
  CLASS_DEFS,
  CLASS_START_DPS_MIN,
  EVADE_CHANCE_CAP,
  LEAP_DISTANCE_M,
  LEAP_DURATION_S,
  LEAP_LANDING_DAMAGE,
  LEAP_LANDING_KNOCKBACK_MPS,
  LEAP_LANDING_RADIUS_M,
  SKILL_CDR_CAP,
  SKILL_CDR_FLOOR,
  WEAPON_TYPE_MODIFIERS,
  archer,
  basicAttackDamage,
  basicAttackRate,
  classById,
  mage,
  warrior,
  type ClassDef,
} from "@/content/classes";
import { CHARACTER_DEFS } from "@/content/creatures";
import type { UpgradeStatKey } from "@/content/keys";
import { NEW_ABILITY_UPGRADES } from "@/content/upgrades";

const sum = (def: ClassDef, stat: UpgradeStatKey): number =>
  def.statModifiers.filter((m) => m.stat === stat).reduce((total, m) => total + m.value, 0);

/** `R-20.7`, transcribed: health, move, then each stat's Archer / Mage / Warrior value. */
const R20_7: Record<string, readonly [number, number, number]> = {
  health: [1.0, 0.8, 1.3],
  move: [1.15, 1.0, 0.9],
  damageReduction: [0.05, 0.0, 0.12],
  dashRechargePct: [0.22, 0.0, -0.2],
  areaDamagePct: [-0.1, 0.25, 0.1],
  skillCooldownPct: [0.15, -0.1, 0.05],
  basicAttackSpeedPct: [0.28, -0.13, 0.1],
  basicAttackDamagePct: [0.0, -0.15, 0.3],
  evadeChance: [0.08, 0.0, 0.0],
};

describe("R-20.7 constants of the class stat block", () => {
  const classes = [archer, mage, warrior] as const;

  for (const [stat, values] of Object.entries(R20_7)) {
    it(`R-20.7: ${stat} is ${values.join(" / ")} for the Archer, Mage and Warrior`, () => {
      classes.forEach((def, i) => {
        const actual =
          stat === "health"
            ? def.healthMult
            : stat === "move"
              ? def.moveSpeedMult
              : sum(def, stat as UpgradeStatKey);
        expect(actual, `${def.id}.${stat}`).toBeCloseTo(values[i]!, 10);
      });
    });
  }

  it("R-20.7: the interval floor and the cooldown clamps", () => {
    expect(BASIC_ATTACK_INTERVAL_FLOOR_S).toBe(0.2);
    expect(SKILL_CDR_CAP).toBe(0.6);
    expect(SKILL_CDR_FLOOR).toBe(0.5);
  });

  it("R-20.7: every creature record carries exactly its class's stat entries", () => {
    for (const creature of CHARACTER_DEFS) {
      const def = classById(creature.classId)!;
      expect(creature.statModifiers).toEqual(def.statModifiers);
      expect(creature.baseMoveSpeedMult).toBe(def.moveSpeedMult);
    }
  });
});

describe("R-20.11 the starting damage floor constant", () => {
  const abilities = abilityDefsById(ABILITY_DEFS);

  it("R-20.11: CLASS_START_DPS_MIN is 25.5 and each class clears it with each weapon type", () => {
    expect(CLASS_START_DPS_MIN).toBe(25.5);
    for (const def of CLASS_DEFS) {
      const basic = abilities.get(def.basicAttackId)!;
      for (const weapon of def.weaponTypes) {
        const dps = basicAttackDamage(def, basic, weapon) * basicAttackRate(def, basic, weapon);
        expect(dps, `${def.id} ${weapon}`).toBeGreaterThanOrEqual(CLASS_START_DPS_MIN);
      }
    }
  });
});

describe("R-21.13 constants of the dash styles and evasion", () => {
  it("R-21.13: the blink, leap and evasion values", () => {
    expect(BLINK_IFRAME_S).toBe(0.15);
    expect(LEAP_DISTANCE_M).toBe(7.0);
    expect(LEAP_DURATION_S).toBe(0.4);
    expect(LEAP_LANDING_RADIUS_M).toBe(2.5);
    expect(LEAP_LANDING_DAMAGE).toBe(24);
    expect(LEAP_LANDING_KNOCKBACK_MPS).toBe(4.0);
    expect(EVADE_CHANCE_CAP).toBe(0.5);
  });
});

describe("R-21.1 kit composition", () => {
  const poolOf = (classId: string): string[] =>
    NEW_ABILITY_UPGRADES.filter((d) =>
      (d.classIds as readonly string[] | undefined)?.includes(classId),
    )
      .flatMap((d) => d.effects)
      .flatMap((e) => (e.kind === "grantAbility" ? [e.abilityId as string] : []))
      .sort();

  it("R-21.1: each class's pool, ultimate, dash style and basic attack", () => {
    expect(poolOf("archer")).toEqual([
      "ember_arrow",
      "rime_arrow",
      "skyfall_volley",
      "storm_arrow",
      "tide_lance",
      "umbral_darts",
      "venom_arrow",
    ]);
    expect(poolOf("mage")).toEqual([
      "cinder_bolt",
      "creeping_blight",
      "flame_nova",
      "frost_shard",
      "glacial_bloom",
      "voltaic_arc",
    ]);
    expect(poolOf("warrior")).toEqual([
      "bramble_sweep",
      "cleaving_wave",
      "stone_eruption",
      "thornline_eruption",
      "thornstorm_flurry",
      "wheeling_blade",
    ]);
    const kit = Object.fromEntries(
      CHARACTER_DEFS.map((c) => [c.classId, [c.startingAbilityId, c.ultimateId]]),
    );
    expect(kit).toEqual({
      archer: ["swiftshot", "quickening_gale"],
      mage: ["ember_mote", "pyre_cataclysm"],
      warrior: ["cleave", "sundering_arc"],
    });
    expect(CLASS_DEFS.map((d) => d.dashStyle)).toEqual(["dash", "blink", "leap"]);
  });

  it("R-21.1: bulwark_tide and verdant_maw belong to no creature record", () => {
    for (const creature of CHARACTER_DEFS) {
      expect(["bulwark_tide", "verdant_maw"]).not.toContain(creature.ultimateId);
      expect(["bulwark_tide", "verdant_maw"]).not.toContain(creature.startingAbilityId);
    }
  });
});

describe("R-23.3 weapon types", () => {
  it("R-23.3: the four rows and each class's default type", () => {
    expect(WEAPON_TYPE_MODIFIERS.bow).toEqual([]);
    expect(WEAPON_TYPE_MODIFIERS.staff).toEqual([]);
    expect(WEAPON_TYPE_MODIFIERS.axe).toEqual([
      { stat: "basicAttackSpeedPct", mode: "pct", value: 0.08 },
      { stat: "basicAttackDamagePct", mode: "pct", value: -0.1 },
    ]);
    expect(WEAPON_TYPE_MODIFIERS.greatsword).toEqual([
      { stat: "basicAttackSpeedPct", mode: "pct", value: -0.12 },
      { stat: "basicAttackDamagePct", mode: "pct", value: 0.15 },
    ]);
    expect(archer.weaponTypes).toEqual(["bow"]);
    expect(mage.weaponTypes).toEqual(["staff"]);
    expect(warrior.weaponTypes).toEqual(["axe", "greatsword"]);
  });
});
