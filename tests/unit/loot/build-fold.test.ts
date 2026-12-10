import { describe, expect, it } from "vitest";
import { foldBuildEntries, foldEquippedGear } from "@/sim/build";
import { createRunSim, P1_RUN_SETUP } from "@/app/run";
import { stateHash } from "@/sim/hash";
import { derivedStatBlock, runBasicAttackIntervalFactor } from "@/sim/progression/derived-stats";
import {
  PERMANENT_BUILD_CHANCE_MAX,
  PERMANENT_BUILD_PCT_MAX,
  PERMANENT_BUILD_PCT_MIN,
  type GearLevelled,
} from "@/content/gear";

const gloves: GearLevelled = {
  baseId: "wildgrip_gloves",
  rarity: "epic",
  upgradeLevel: 3,
  affixes: [
    { affixId: "honed", q: 0.9 },
    { affixId: "fierce", q: 1.0 },
    { affixId: "sweeping", q: 0.85 },
  ],
};

describe("R-22.8 the permanent-build clamp", () => {
  it("R-22.8: sums lines per stat key and clamps pct keys to [PERMANENT_BUILD_PCT_MIN, PERMANENT_BUILD_PCT_MAX]", () => {
    const out = foldBuildEntries([
      { stat: "damagePct", mode: "pct", value: 0.7 },
      { stat: "damagePct", mode: "pct", value: 0.6 },
      { stat: "moveSpeedPct", mode: "pct", value: -0.9 },
      { stat: "areaDamagePct", mode: "pct", value: 0.25 },
    ]);
    expect(out).toEqual([
      { stat: "damagePct", mode: "pct", value: PERMANENT_BUILD_PCT_MAX },
      { stat: "moveSpeedPct", mode: "pct", value: PERMANENT_BUILD_PCT_MIN },
      { stat: "areaDamagePct", mode: "pct", value: 0.25 },
    ]);
  });
  it("R-22.8: clamps a chance key to [0, PERMANENT_BUILD_CHANCE_MAX] and leaves flat-unit keys unclamped", () => {
    const out = foldBuildEntries([
      { stat: "critChance", mode: "flat", value: 0.2 },
      { stat: "critChance", mode: "flat", value: 0.2 },
      { stat: "evadeChance", mode: "flat", value: -0.1 },
      { stat: "maxHealthFlat", mode: "flat", value: 900 },
    ]);
    expect(out).toEqual([
      { stat: "maxHealthFlat", mode: "flat", value: 900 },
      { stat: "critChance", mode: "flat", value: PERMANENT_BUILD_CHANCE_MAX },
      { stat: "evadeChance", mode: "flat", value: 0 },
    ]);
  });
  it("R-22.8: clamps each element of elementPct on its own and orders the output by stat key, then element", () => {
    const out = foldBuildEntries([
      { stat: "elementPct", mode: "pct", value: 0.8, element: "Water" },
      { stat: "elementPct", mode: "pct", value: 0.8, element: "Water" },
      { stat: "elementPct", mode: "pct", value: 0.1, element: "Fire" },
      { stat: "damagePct", mode: "pct", value: 0.1 },
    ]);
    expect(out.map((e) => [e.stat, e.element, e.value])).toEqual([
      ["damagePct", undefined, 0.1],
      ["elementPct", "Fire", 0.1],
      ["elementPct", "Water", PERMANENT_BUILD_PCT_MAX],
    ]);
  });
  it("R-22.8: is deterministic: the same lines in a different order fold to the same entries", () => {
    const a = foldBuildEntries([
      { stat: "damagePct", mode: "pct", value: 0.1 },
      { stat: "critChance", mode: "flat", value: 0.05 },
    ]);
    const b = foldBuildEntries([
      { stat: "critChance", mode: "flat", value: 0.05 },
      { stat: "damagePct", mode: "pct", value: 0.1 },
    ]);
    expect(a).toEqual(b);
  });
});

describe("R-23.15 gear in a run", () => {
  it("R-23.15: folds the equipped items' implicit and affix values at their current level", () => {
    const { buildEntries, weaponType } = foldEquippedGear("archer", [gloves]);
    expect(weaponType).toBeUndefined();
    const speed = buildEntries.find((e) => e.stat === "basicAttackSpeedPct")!;
    expect(speed.value).toBeCloseTo(0.0558, 4);
    expect(buildEntries.map((e) => e.stat)).toEqual([
      "damagePct",
      "critChance",
      "basicAttackSpeedPct",
      "areaDamagePct",
    ]);
  });
  it("R-23.15: the equipped weapon's type is the run's weapon type (R-23.3)", () => {
    const sword: GearLevelled = {
      baseId: "dawnsplitter_greatsword",
      rarity: "common",
      upgradeLevel: 0,
      affixes: [],
    };
    expect(foldEquippedGear("warrior", [sword]).weaponType).toBe("greatsword");
  });
  it("R-23.15: an item of another class, of an unknown base or of a slot the class lacks is ignored", () => {
    const robe: GearLevelled = {
      baseId: "ashweave_robe",
      rarity: "common",
      upgradeLevel: 0,
      affixes: [],
    };
    const staff: GearLevelled = {
      baseId: "emberwood_staff",
      rarity: "common",
      upgradeLevel: 0,
      affixes: [],
    };
    const gone: GearLevelled = { baseId: "gone", rarity: "common", upgradeLevel: 0, affixes: [] };
    expect(foldEquippedGear("warrior", [robe, staff, gone])).toEqual({
      buildEntries: [],
      weaponType: undefined,
    });
  });
  it("R-23.15: a run built with equipped gear carries the lines in its pools and spawns with the extra health", () => {
    const plain = createRunSim({ ...P1_RUN_SETUP, runSeed: 5 });
    const geared = createRunSim({ ...P1_RUN_SETUP, runSeed: 5 }, undefined, undefined, {
      equippedGear: [
        gloves,
        { baseId: "emberheart_pendant", rarity: "ultimate", upgradeLevel: 10, affixes: [] },
      ],
    });
    const before = derivedStatBlock(plain.world.progression);
    const after = derivedStatBlock(geared.world.progression);
    expect(after.critChance).toBeGreaterThan(before.critChance);
    expect(after.damagePctPool).toBeGreaterThan(before.damagePctPool);
    expect(runBasicAttackIntervalFactor(geared.world.progression)).toBeLessThan(
      runBasicAttackIntervalFactor(plain.world.progression),
    );
  });
});

describe("R-16.5 the gear layer reaches the replay hash", () => {
  const hashOf = (equippedGear?: readonly GearLevelled[], creatureId = "thornback"): bigint => {
    const sim = createRunSim(
      { ...P1_RUN_SETUP, creatureId, runSeed: 9 },
      undefined,
      undefined,
      equippedGear === undefined ? {} : { equippedGear },
    );
    return stateHash(sim.world);
  };
  const axe: GearLevelled = {
    baseId: "ironroot_sword_shield",
    rarity: "common",
    upgradeLevel: 0,
    affixes: [],
  };
  const sword: GearLevelled = {
    baseId: "dawnsplitter_greatsword",
    rarity: "common",
    upgradeLevel: 0,
    affixes: [],
  };
  it("R-16.5: equipped gear, and the weapon type, each change the hash", () => {
    expect(hashOf([axe])).not.toBe(hashOf());
    expect(hashOf([sword])).not.toBe(hashOf([axe]));
    expect(hashOf([axe])).toBe(hashOf([axe]));
  });
});
