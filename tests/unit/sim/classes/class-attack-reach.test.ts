/**
 * `R-20.13` — the class attack reach: each class record carries `attackRangeMax`, every player
 * ability's resolved `range` is held at or below it after the level track and the tree tunings,
 * `radiusM` and `chainRangeM` are not, and the kit validator rejects a base `range` above it.
 */
import { arrowAttributeCounts } from "@/content/arrow-attributes";
import { describe, expect, it } from "vitest";
import { ABILITY_DEFS, abilityDefsById, type AbilityDef } from "@/content/abilities";
import {
  archer,
  CLASS_DEFS,
  classPools,
  mage,
  validateKits,
  warrior,
  type ClassDef,
} from "@/content/classes";
import { CHARACTER_DEFS } from "@/content/creatures";
import type { BuildTuning } from "@/content/skill-trees";
import { UPGRADE_DEFS } from "@/content/upgrades";
import { INPUT_BUTTON, type InputFrame } from "@/core/input";
import {
  abilitySlotsFor,
  AbilitySystem,
  assignActiveSlot,
  createAbilityInstance,
  createAbilityStats,
  fireScratchFor,
  setAbilityTargetOracle,
} from "@/sim/abilities";
import { drainSpawnRequests, Promotion } from "@/sim/spawn";
import { resolveAbilityStats } from "@/sim/abilities/resolve-stats";
import { createUiProjection, publishUiProjection } from "@/sim";
import type { UpgradeDefId } from "@/core/ids";
import type { GameEvent } from "@/core/events";
import { createFixtureSpec } from "../../../harness/content-fixture";
import { makeSim } from "../../../harness/make-sim";

const BY_ID = abilityDefsById(ABILITY_DEFS);
const POOLS = classPools(UPGRADE_DEFS, BY_ID);
const def = (id: string): AbilityDef => BY_ID.get(id)!;
const reachIssues = (classes: readonly ClassDef[], pools = POOLS) =>
  validateKits(classes, BY_ID, pools, arrowAttributeCounts()).filter((i) => i.ruleId === "R-20.13");

describe("R-20.13 class attack reach", () => {
  it("R-20.13: the class records carry CLASS_ATTACK_RANGE_MAX", () => {
    expect(archer.attackRangeMax).toBe(18);
    expect(mage.attackRangeMax).toBe(16);
    expect(warrior.attackRangeMax).toBe(14);
  });

  it("R-20.13: each ceiling is its kit's longest base range, ultimate included", () => {
    for (const cls of CLASS_DEFS) {
      const creature = CHARACTER_DEFS.find((c) => c.classId === cls.id)!;
      const kit = [def(cls.basicAttackId), def(creature.ultimateId), ...POOLS.get(cls.id)!];
      expect(Math.max(...kit.map((a) => a.range))).toBe(cls.attackRangeMax);
    }
  });

  it("R-20.13: a +10 range tuning on a Warrior ability is held at 14", () => {
    const tunings: BuildTuning[] = [{ abilityId: "cleaving_wave", field: "rangeAdd", value: 10 }];
    const out = resolveAbilityStats(def("cleaving_wave"), 1, tunings, 14, createAbilityStats());
    expect(out.range).toBe(14);
  });

  it("R-20.13: a +10 range track entry on a Warrior ability is held at 14", () => {
    const base = def("cleaving_wave");
    const tracked: AbilityDef = {
      ...base,
      upgradeTrack: [{ level: 2, rangeAdd: 10, effectText: "+10 m range" }],
    };
    expect(resolveAbilityStats(tracked, 2, [], 14, createAbilityStats()).range).toBe(14);
  });

  it("R-20.13: a range below the ceiling and the area numbers are left as they are", () => {
    const tunings: BuildTuning[] = [{ abilityId: "stone_eruption", field: "radiusAdd", value: 10 }];
    const out = resolveAbilityStats(def("stone_eruption"), 1, tunings, 14, createAbilityStats());
    expect(out.radiusM).toBe(def("stone_eruption").radiusM + 10);
    expect(resolveAbilityStats(def("wheeling_blade"), 9, [], 14, createAbilityStats()).range).toBe(
      12,
    );
    const arc = resolveAbilityStats(def("voltaic_arc"), 9, [], 1, createAbilityStats());
    expect(arc.range).toBe(1);
    expect(arc.chainRangeM).toBeGreaterThan(1);
  });

  it("R-20.13: the ability system targets with the Warrior's ceiling, not the tuned range", () => {
    const h = makeSim({
      content: createFixtureSpec().build(),
      runSeed: 0xc417_0013,
      mode: "classic",
      creatureId: "thornback",
      difficulty: "Normal",
    });
    expect(h.sim.world.playerClass?.attackRangeMax).toBe(14);
    h.step(1);
    h.sim.world.progression.tunings = [{ abilityId: "cleave", field: "rangeAdd", value: 20 }];
    h.sim.targetRequests.length = 0;
    const input: InputFrame = {
      move: { x: 0, y: 0 },
      aimYaw: 0,
      aimPitch: 0,
      buttons: 0,
      pressed: 0,
      seq: 0,
    };
    AbilitySystem.run(h.sim, input);
    expect(h.sim.targetRequests.length).toBeGreaterThan(0);
    for (const request of h.sim.targetRequests) expect(request.rangeM).toBe(14);
  });

  it("R-20.13: the validator accepts the shipped kits", () => {
    expect(reachIssues(CLASS_DEFS)).toEqual([]);
  });

  it("R-20.13: the validator rejects a kit with a base range above the ceiling", () => {
    const short = CLASS_DEFS.map((c) => (c.id === "warrior" ? { ...c, attackRangeMax: 13 } : c));
    expect(reachIssues(short)).toContainEqual({
      file: "content/classes/warrior.ts",
      field: "warrior.attackRangeMax",
      ruleId: "R-20.13",
      message: "cleaving_wave has base range 14 m, above attackRangeMax 13 m",
    });
    const far: AbilityDef = {
      ...def("tide_lance"),
      id: "far_lance" as AbilityDef["id"],
      range: 19,
    };
    const pools = new Map(POOLS);
    pools.set("archer", [...POOLS.get("archer")!, far]);
    const byId = new Map(BY_ID);
    byId.set(far.id, far);
    const issues = validateKits(CLASS_DEFS, byId, pools, arrowAttributeCounts()).filter(
      (i) => i.ruleId === "R-20.13",
    );
    expect(issues.map((i) => i.message)).toEqual([
      "far_lance has base range 19 m, above attackRangeMax 18 m",
    ]);
  });

  it("R-20.13: the validator reads a pool ability's evolution output", () => {
    const rootNetwork: AbilityDef = { ...def("root_network"), range: 20 };
    expect(POOLS.get("warrior")!.some((a) => a.id === rootNetwork.id)).toBe(false);
    const byId = new Map(BY_ID);
    byId.set(rootNetwork.id, rootNetwork);
    expect(
      validateKits(CLASS_DEFS, byId, POOLS, arrowAttributeCounts()).filter(
        (i) => i.ruleId === "R-20.13",
      ),
    ).toEqual([
      {
        file: "content/classes/warrior.ts",
        field: "warrior.attackRangeMax",
        ruleId: "R-20.13",
        message: "root_network has base range 20 m, above attackRangeMax 14 m",
      },
    ]);
  });

  it("R-20.13: the projection publishes each candidate's range under the class ceiling", () => {
    const h = makeSim({
      content: createFixtureSpec().build(),
      runSeed: 0xc417_0014,
      mode: "classic",
      creatureId: "thornback",
      difficulty: "Normal",
    });
    h.step(1);
    const world = h.sim.world;
    world.progression.tunings = [
      { abilityId: "cleaving_wave", field: "rangeAdd", value: 10 },
      { abilityId: "wheeling_blade", field: "rangeAdd", value: 1 },
    ];
    world.progression.openOffer = [
      { upgradeDefId: "up_new_cleaving_wave" as UpgradeDefId, rarity: "Common", drawnIndex: 0 },
      { upgradeDefId: "up_new_wheeling_blade" as UpgradeDefId, rarity: "Common", drawnIndex: 1 },
      { upgradeDefId: "up_attr_crit" as UpgradeDefId, rarity: "Common", drawnIndex: 2 },
    ];
    world.progression.openOfferSource = "level";
    world.progression.levelUpState = "LU_PRESENT";
    world.run.phase = "LEVEL_UP";
    const out = createUiProjection();
    publishUiProjection(h.sim, out);
    expect(out.choice?.rangesM).toEqual([14, 11, Number.NaN]);
    const list = out.choice!.rangesM;
    publishUiProjection(h.sim, out);
    expect(out.choice!.rangesM).toBe(list);
  });
});

const IDLE: InputFrame = {
  move: { x: 0, y: 0 },
  aimYaw: 0,
  aimPitch: 0,
  buttons: 0,
  pressed: 0,
  seq: 0,
};

/** A Warrior run one tick in, with `tunings` on the progression. */
function warriorRun(tunings: BuildTuning[]) {
  const h = makeSim({
    content: createFixtureSpec().build(),
    runSeed: 0xc417_0015,
    mode: "classic",
    creatureId: "thornback",
    difficulty: "Normal",
  });
  h.step(1);
  h.sim.world.progression.tunings = tunings;
  h.drainEvents();
  return h;
}

/** Place one hostile `basic_crawler` `dx` metres east of the player. */
function placeHostile(h: ReturnType<typeof warriorRun>, dx: number): void {
  const requests = h.sim.spawnScratch.requests;
  const progression = h.sim.world.progression;
  requests.count = 1;
  requests.archetypeIds[0] = "basic_crawler" as never;
  requests.xs[0] = progression.playerX + dx;
  requests.ys[0] = 0;
  requests.zs[0] = progression.playerZ;
  requests.costs[0] = 1;
  requests.promotions[0] = Promotion.None;
  requests.usedAnchor[0] = false;
  requests.ds[0] = 1;
  expect(drainSpawnRequests(h.sim.world, requests, h.sim.spawnDrainScratch)).toBe(1);
}

describe("R-20.13 the reach ceiling on the cast paths", () => {
  it("R-20.13: an automatic cast resolves the tuned basic attack's range at 14", () => {
    const h = warriorRun([{ abilityId: "cleave", field: "rangeAdd", value: 20 }]);
    setAbilityTargetOracle(h.sim.world, () => true);
    const scratch = fireScratchFor(h.sim.world, ABILITY_DEFS);
    scratch.stats.range = -1;
    AbilitySystem.run(h.sim, IDLE);
    expect(abilitySlotsFor(h.sim.world)!.active[0]!.cooldownRemainingTicks).toBeGreaterThan(0);
    expect(scratch.stats.range).toBe(14);
  });

  it("R-20.13: the ultimate resolves its tuned range at 14", () => {
    const h = warriorRun([{ abilityId: "sundering_arc", field: "rangeAdd", value: 20 }]);
    setAbilityTargetOracle(h.sim.world, () => false);
    abilitySlotsFor(h.sim.world)!.ultimate!.resetCooldown();
    const scratch = fireScratchFor(h.sim.world, ABILITY_DEFS);
    scratch.stats.range = -1;
    AbilitySystem.run(h.sim, { ...IDLE, pressed: INPUT_BUTTON.ULTIMATE, seq: 7 });
    expect(h.drainEvents().some((e) => e.kind === "UltimateUsed")).toBe(true);
    expect(scratch.stats.range).toBe(14);
  });

  it("R-20.13: a self-centred ability tuned past 14 m is not ready for a hostile at 15 m", () => {
    const fired = (dx: number): boolean => {
      const h = warriorRun([{ abilityId: "flame_nova", field: "rangeAdd", value: 20 }]);
      assignActiveSlot(abilitySlotsFor(h.sim.world)!, createAbilityInstance(def("flame_nova"), 1));
      placeHostile(h, dx);
      AbilitySystem.run(h.sim, IDLE);
      return h
        .drainEvents()
        .some(
          (e) =>
            e.kind === "AbilityFired" &&
            (e as GameEvent<"AbilityFired">).abilityId === "flame_nova",
        );
    };
    expect(fired(13)).toBe(true);
    expect(fired(15)).toBe(false);
  });
});
