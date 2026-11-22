/**
 * The mid-build fixture (`tests/harness/mid-build`, `DECISIONS.md` D-569) holds only legal tree
 * points and legal items, and `createRunSim` folds it into the run's build.
 */
import { describe, expect, it } from "vitest";

import { createRunSim } from "@/app/run/create-run-sim";
import { classById } from "@/content/classes";
import {
  GEAR_AFFIX_COUNT,
  GEAR_AFFIX_ROLL_MIN,
  GEAR_UPGRADE_MAX,
  affixById,
  baseItemById,
  implicitKey,
  itemStatEntries,
} from "@/content/gear";
import { treeByClass, TREE_POINTS_MAX } from "@/content/skill-trees";
import { foldBuild } from "@/sim/build";
import { midBuild, MID_BUILD_TREE_POINTS, MID_BUILD_UPGRADE_LEVEL } from "./mid-build";
import { replayFill } from "./tree-fill";

const CLASSES = ["archer", "mage", "warrior"] as const;

describe("mid build", () => {
  it.each(CLASSES)(
    "R-22.13 R-22.14: %s holds 25 tree points bought in a legal order",
    (classId) => {
      const tree = treeByClass(classId)!;
      const build = midBuild(classId);
      expect(MID_BUILD_TREE_POINTS).toBeLessThanOrEqual(TREE_POINTS_MAX);
      expect(build.treeOrder).toHaveLength(MID_BUILD_TREE_POINTS);
      expect(Object.values(build.allocatedNodes).reduce((a, b) => a + b, 0)).toBe(
        MID_BUILD_TREE_POINTS,
      );
      expect(replayFill(tree, build.treeOrder)).not.toBeNull();
      // The same points bought last-first are refused: the check can fail.
      expect(replayFill(tree, [...build.treeOrder].reverse())).toBeNull();
    },
  );

  it.each(CLASSES)(
    "R-23.1 R-23.5 R-23.6: %s wears one legal Rare +5 item in every slot it holds",
    (classId) => {
      const def = classById(classId)!;
      const gear = midBuild(classId).equippedGear;
      const slots = gear.map((item) => baseItemById(item.baseId)?.slot);
      expect(slots).toEqual(def.slots);
      for (const item of gear) {
        const base = baseItemById(item.baseId)!;
        expect([undefined, classId]).toContain(base.classId);
        expect(item.rarity).toBe("rare");
        expect(item.upgradeLevel).toBe(MID_BUILD_UPGRADE_LEVEL);
        expect(item.upgradeLevel).toBeLessThanOrEqual(GEAR_UPGRADE_MAX.rare);
        expect(item.affixes).toHaveLength(GEAR_AFFIX_COUNT.rare);
        const stats = [implicitKey(base.slot)].map((k) => `${k.stat}:${k.element ?? ""}`);
        for (const roll of item.affixes) {
          const affix = affixById(roll.affixId)!;
          expect(affix.slots).toContain(base.slot);
          const key = `${affix.stat}:${affix.element ?? ""}`;
          expect(stats).not.toContain(key);
          stats.push(key);
          expect(roll.q).toBeGreaterThanOrEqual(GEAR_AFFIX_ROLL_MIN);
          expect(roll.q).toBeLessThanOrEqual(1);
        }
        expect(itemStatEntries(item).length).toBe(1 + GEAR_AFFIX_COUNT.rare);
      }
    },
  );

  it("R-23.15 R-22.8: createRunSim folds the Emberling's mid build into the run's build", () => {
    const setup = {
      runSeed: 1,
      mode: "classic",
      creatureId: "emberling",
      difficulty: "Normal",
    } as const;
    const build = midBuild("mage");
    const sim = createRunSim(setup, undefined, undefined, {
      allocatedNodes: build.allocatedNodes,
      equippedGear: build.equippedGear,
    });
    const expected = foldBuild("mage", build.equippedGear, build.allocatedNodes).buildEntries;
    expect(expected.length).toBeGreaterThan(0);
    expect(sim.world.progression.buildEntries).toEqual(expected);
    expect(createRunSim(setup).world.progression.buildEntries).toEqual([]);
  });
});
