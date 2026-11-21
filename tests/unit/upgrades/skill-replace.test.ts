/**
 * Replacing a learned skill with a new one when the active slots are full (R-10.9, R-10.6,
 * R-5.1, R-5.17; `DECISIONS.md` D-568). Driven through the registered `LevelUpSystem` and the
 * named selection source `deliverLevelUpSelection`, so the offer, the refusal and the apply are
 * the production paths.
 */
import { describe, expect, it } from "vitest";
import { ABILITY_DEFS, abilityDefsById, SLOTS_ACTIVE_MAX } from "@/content/abilities";
import { UPGRADE_DEFS, upgradesById } from "@/content/upgrades";
import { applyLevelUpSelection } from "@/sim";
import { lowestFreeActiveSlot } from "@/sim/abilities";
import {
  deliverLevelUpSelection,
  ensureProgression,
  LEVEL_UP_GRACE_TICKS,
  startRunLoadout,
} from "@/sim/progression";
import { RUN_PROGRESSION_PLACEMENT, stateHash } from "@/sim/hash";
import { buildOfferInput } from "@/sim/systems/level-up-system";
import { eligiblePool, isEligible } from "@/sim/upgrades";
import { makeSim, type SimHarness } from "../../harness/make-sim";
import { createFixtureSpec } from "../../harness/content-fixture";

const ABILITY = abilityDefsById(ABILITY_DEFS);
const UPGRADE = upgradesById(UPGRADE_DEFS);
const up = (id: string) => UPGRADE.get(id)!;

/** A run with the basic attack in slot 0 and flame_nova, frost_shard (Lv 3), voltaic_arc in 1..3. */
function fullRun(seed = 4242): SimHarness {
  const harness = makeSim({
    content: createFixtureSpec(),
    runSeed: seed,
    mode: "classic",
    creatureId: "creature.default",
    difficulty: "Normal",
  });
  const { sim } = harness;
  startRunLoadout(sim.world, ABILITY.get("ember_mote")!);
  const run = ensureProgression(sim.world);
  for (const id of [
    "up_new_flame_nova",
    "up_new_frost_shard",
    "up_new_voltaic_arc",
    "up_ability_frost_shard",
    "up_ability_frost_shard",
  ]) {
    applyLevelUpSelection(sim, run, { kind: "apply", upgradeDefId: id });
  }
  const slots = sim.world.slots!;
  expect(lowestFreeActiveSlot(slots)).toBe(-1);
  expect(slots.active.map((s) => s?.defId)).toEqual([
    "ember_mote",
    "flame_nova",
    "frost_shard",
    "voltaic_arc",
  ]);
  expect(slots.active[2]!.level).toBe(3);
  return harness;
}

/** Open one XP level-up screen (LU_PRESENT). */
function openOffer(harness: SimHarness): void {
  const run = ensureProgression(harness.sim.world);
  run.pendingLevelCount = 1;
  harness.step(LEVEL_UP_GRACE_TICKS + 1);
  expect(run.levelUpState).toBe("LU_PRESENT");
}

const isNewAbility = (id: string): boolean => up(id).category === "NewAbility";

describe("skill replace (R-10.9, D-568)", () => {
  it("R-16.5: the replace target is folded only when present, so a selection without one folds as before", () => {
    const harness = fullRun();
    const run = ensureProgression(harness.sim.world);
    const reader = RUN_PROGRESSION_PLACEMENT.pendingLevelUpSelection.reader;
    run.pendingLevelUpSelection = { kind: "apply", upgradeDefId: "up_new_cinder_bolt" };
    expect(reader(run)).toEqual(["apply", "up_new_cinder_bolt"]);
    const plain = stateHash(harness.sim.world);
    run.pendingLevelUpSelection = { kind: "skip" };
    expect(reader(run)).toEqual(["skip", null]);
    run.pendingLevelUpSelection = {
      kind: "apply",
      upgradeDefId: "up_new_cinder_bolt",
      replaceSlot: 2,
    };
    expect(reader(run)).toEqual(["apply", "up_new_cinder_bolt", 2]);
    const two = stateHash(harness.sim.world);
    run.pendingLevelUpSelection = { ...run.pendingLevelUpSelection, replaceSlot: 3 };
    const three = stateHash(harness.sim.world);
    expect(new Set([plain, two, three]).size).toBe(3);
  });

  it("R-10.9/R-10.6: with every active slot full a NewAbility is eligible and appears on a real screen", () => {
    const harness = fullRun();
    const run = ensureProgression(harness.sim.world);
    const pool = eligiblePool(buildOfferInput(run, harness.sim.world.slots), []);
    expect(pool.some((d) => d.category === "NewAbility")).toBe(true);
    // The owned abilities' own NewAbility records are spent (R-10.8), full or not.
    expect(pool.some((d) => d.id === "up_new_frost_shard")).toBe(false);

    // A seeded screen draws one: the first seed in 1..20 whose screen holds a NewAbility.
    let found: string | undefined;
    for (let seed = 1; seed <= 20 && found === undefined; seed += 1) {
      const h = fullRun(seed);
      openOffer(h);
      found = ensureProgression(h.sim.world)
        .openOffer.map((c) => c.upgradeDefId as string)
        .find(isNewAbility);
    }
    expect(found, "a full-slot screen offers a new ability").toBeDefined();
  });

  it("R-10.9/R-5.17: applying a NewAbility with slot 2 puts it there at Lv 1, ready; the old skill is gone and never offered again", () => {
    const harness = fullRun();
    const { sim } = harness;
    const run = ensureProgression(sim.world);
    const slots = sim.world.slots!;
    slots.active[2]!.startCooldown();
    expect(slots.active[2]!.cooldownRemainingTicks).toBeGreaterThan(0);
    openOffer(harness);
    harness.drainEvents();

    deliverLevelUpSelection(
      run,
      { kind: "apply", upgradeDefId: "up_new_cinder_bolt", replaceSlot: 2 },
      slots,
    );
    expect(run.levelUpState).toBe("LU_APPLY");
    harness.step(2);

    const placed = slots.active[2]!;
    expect(placed.defId).toBe("cinder_bolt");
    expect(placed.slotIndex).toBe(2);
    expect(placed.level).toBe(1);
    expect(placed.cooldownRemainingTicks).toBe(0);
    expect(slots.active.map((s) => s?.defId)).toEqual([
      "ember_mote",
      "flame_nova",
      "cinder_bolt",
      "voltaic_arc",
    ]);
    const applied = harness.drainEvents().filter((e) => e.kind === "UpgradeApplied");
    expect(applied).toHaveLength(1);
    expect(applied[0]).toMatchObject({
      upgradeDefId: "up_new_cinder_bolt",
      category: "NewAbility",
    });
    expect(run.levelUpState).toBe("LU_IDLE");

    // The replaced ability cannot come back: its NewAbility count stays 1 and its upgrade
    // fails abilityOwned.
    expect(run.appliedCounts.find((c) => c.id === "up_new_frost_shard")?.count).toBe(1);
    const input = buildOfferInput(run, slots);
    expect(isEligible(up("up_new_frost_shard"), input)).toBe(false);
    expect(isEligible(up("up_ability_frost_shard"), input)).toBe(false);
    const pool = eligiblePool(input, []).map((d) => d.id);
    expect(pool).not.toContain("up_new_frost_shard");
    expect(pool).not.toContain("up_ability_frost_shard");
    expect(pool).toContain("up_ability_cinder_bolt");
  });

  it("R-5.1/R-10.9: slot 0, a missing target, an empty or out-of-range slot are refused; the offer stays open and no level is consumed", () => {
    const harness = fullRun();
    const { sim } = harness;
    const run = ensureProgression(sim.world);
    const slots = sim.world.slots!;
    openOffer(harness);
    const offer = run.openOffer.map((c) => c.upgradeDefId);
    expect(offer).toHaveLength(3);

    const refused = [
      { kind: "apply", upgradeDefId: "up_new_cinder_bolt", replaceSlot: 0 },
      { kind: "apply", upgradeDefId: "up_new_cinder_bolt" },
      { kind: "apply", upgradeDefId: "up_new_cinder_bolt", replaceSlot: SLOTS_ACTIVE_MAX },
      { kind: "apply", upgradeDefId: "up_new_cinder_bolt", replaceSlot: 1.5 },
      // An upgrade that places nothing takes no target.
      { kind: "apply", upgradeDefId: "up_ability_flame_nova", replaceSlot: 1 },
    ] as const;
    for (const selection of refused) {
      deliverLevelUpSelection(run, selection, slots);
      expect(run.levelUpState, JSON.stringify(selection)).toBe("LU_PRESENT");
      expect(run.openOffer.map((c) => c.upgradeDefId)).toEqual(offer);
      expect(run.pendingLevelCount).toBe(1);
      expect(run.pendingLevelUpSelection).toBeNull();
    }
    // With null slots (a run that has none yet) only the range is checked: slot 0 is still refused.
    deliverLevelUpSelection(
      run,
      { kind: "apply", upgradeDefId: "up_new_cinder_bolt", replaceSlot: 0 },
      null,
    );
    expect(run.levelUpState).toBe("LU_PRESENT");

    // The apply itself refuses a full-slot NewAbility with no target: nothing changes.
    applyLevelUpSelection(sim, run, { kind: "apply", upgradeDefId: "up_new_cinder_bolt" });
    expect(run.appliedCounts.find((c) => c.id === "up_new_cinder_bolt")).toBeUndefined();
    expect(slots.active.map((s) => s?.defId)).not.toContain("cinder_bolt");

    // A legal target is taken.
    deliverLevelUpSelection(
      run,
      { kind: "apply", upgradeDefId: "up_new_cinder_bolt", replaceSlot: 3 },
      slots,
    );
    expect(run.levelUpState).toBe("LU_APPLY");
  });

  it("R-10.9: an apply cannot be delivered without the run's slots, so a missing target never consumes a level", () => {
    const harness = fullRun();
    const { sim } = harness;
    const run = ensureProgression(sim.world);
    openOffer(harness);
    const missing = { kind: "apply", upgradeDefId: "up_new_cinder_bolt" } as const;
    // Typecheck fails if an apply can be delivered without the slots (never called).
    // @ts-expect-error An apply must name the run's slots, so the full-slot check always runs.
    void (() => deliverLevelUpSelection(run, missing));
    deliverLevelUpSelection(run, missing, sim.world.slots);
    expect(run.levelUpState).toBe("LU_PRESENT");
    expect(run.pendingLevelCount).toBe(1);
    expect(run.pendingLevelUpSelection).toBeNull();
    // Stepping on leaves the offer open; nothing was applied.
    harness.step(5);
    expect(run.levelUpState).toBe("LU_PRESENT");
    expect(run.appliedCounts.find((c) => c.id === "up_new_cinder_bolt")).toBeUndefined();
  });

  it("R-10.12: replacing an evolution ingredient disarms its recipe; an evolved ability can be replaced and is lost", () => {
    const harness = fullRun();
    const { sim } = harness;
    const run = ensureProgression(sim.world);
    const slots = sim.world.slots!;
    // Arm evo_inferno_maelstrom: cinder_bolt in slot 1 at Lv 5, plus flame_core.
    applyLevelUpSelection(sim, run, {
      kind: "apply",
      upgradeDefId: "up_new_cinder_bolt",
      replaceSlot: 1,
    });
    for (let i = 0; i < 4; i += 1) {
      applyLevelUpSelection(sim, run, { kind: "apply", upgradeDefId: "up_ability_cinder_bolt" });
    }
    applyLevelUpSelection(sim, run, { kind: "apply", upgradeDefId: "flame_core" });
    expect(slots.active[1]).toMatchObject({ defId: "cinder_bolt", level: 5 });
    const evo = up("up_evo_inferno_maelstrom");
    expect(isEligible(evo, buildOfferInput(run, slots))).toBe(true);

    // Evolve, then replace the evolved output: it is gone and its upgrade is spent.
    applyLevelUpSelection(sim, run, { kind: "apply", upgradeDefId: evo.id });
    const at = slots.active.findIndex((s) => s?.defId === "inferno_maelstrom");
    expect(at).toBeGreaterThan(0);
    expect(slots.active[at]!.evolved).toBe(true);
    applyLevelUpSelection(sim, run, {
      kind: "apply",
      upgradeDefId: "up_new_glacial_bloom",
      replaceSlot: at,
    });
    expect(slots.active.map((s) => s?.defId)).not.toContain("inferno_maelstrom");
    expect(slots.active[at]).toMatchObject({ defId: "glacial_bloom", level: 1, evolved: false });
    expect(isEligible(evo, buildOfferInput(run, slots))).toBe(false);

    // A second run: replacing the armed ingredient itself disarms the recipe.
    const other = fullRun();
    const run2 = ensureProgression(other.sim.world);
    const slots2 = other.sim.world.slots!;
    applyLevelUpSelection(other.sim, run2, {
      kind: "apply",
      upgradeDefId: "up_new_cinder_bolt",
      replaceSlot: 1,
    });
    for (let i = 0; i < 4; i += 1) {
      applyLevelUpSelection(other.sim, run2, {
        kind: "apply",
        upgradeDefId: "up_ability_cinder_bolt",
      });
    }
    applyLevelUpSelection(other.sim, run2, { kind: "apply", upgradeDefId: "flame_core" });
    expect(isEligible(evo, buildOfferInput(run2, slots2))).toBe(true);
    applyLevelUpSelection(other.sim, run2, {
      kind: "apply",
      upgradeDefId: "up_new_glacial_bloom",
      replaceSlot: 1,
    });
    expect(isEligible(evo, buildOfferInput(run2, slots2))).toBe(false);
  });
});
