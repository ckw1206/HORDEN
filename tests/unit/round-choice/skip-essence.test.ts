import { describe, expect, it } from "vitest";
import { cinderBolt } from "@/content/abilities";
import {
  SKIP_ESSENCE,
  awardXp,
  deliverLevelUpSelection,
  ensureProgression,
  startRunLoadout,
} from "@/sim/progression";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim, type SimHarness } from "../../harness/make-sim";

/**
 * `R-9.10` and `R-19.10`: skipping an offer screen banks `SKIP_ESSENCE` Essence and
 * applies no upgrade; an apply selection banks none.
 */

function newHarness(): SimHarness {
  const harness = makeSim({
    content: createFixtureSpec(),
    runSeed: 4242,
    mode: "classic",
    creatureId: "creature.default",
    difficulty: "Normal",
  });
  startRunLoadout(harness.sim.world, cinderBolt);
  return harness;
}

function openLevelUp(harness: SimHarness): void {
  const run = ensureProgression(harness.sim.world);
  awardXp(run, 13);
  for (let i = 0; i < 20 && run.levelUpState !== "LU_PRESENT"; i += 1) harness.step(1);
  expect(run.levelUpState).toBe("LU_PRESENT");
}

function openRoundChoice(harness: SimHarness): void {
  const run = ensureProgression(harness.sim.world);
  harness.sim.world.round.roundIndex = 2;
  harness.sim.world.round.pendingRoundChoice = true;
  harness.step(1);
  expect(run.levelUpState).toBe("LU_PRESENT");
}

describe("skip banks SKIP_ESSENCE (R-9.10, R-19.10)", () => {
  it("R-9.10: skipping an XP level-up banks SKIP_ESSENCE Essence", () => {
    const harness = newHarness();
    const run = ensureProgression(harness.sim.world);
    openLevelUp(harness);
    const before = run.essenceEarned;

    deliverLevelUpSelection(run, { kind: "skip" });
    harness.step(2);

    expect(SKIP_ESSENCE).toBe(2);
    expect(run.essenceEarned - before).toBe(SKIP_ESSENCE);
  });

  it("R-19.10: skipping a round-end choice banks SKIP_ESSENCE Essence", () => {
    const harness = newHarness();
    const run = ensureProgression(harness.sim.world);
    openRoundChoice(harness);
    const before = run.essenceEarned;

    deliverLevelUpSelection(run, { kind: "skip" });
    harness.step(2);

    expect(run.essenceEarned - before).toBe(SKIP_ESSENCE);
  });

  it("R-9.10: choosing an offer banks no skip Essence (the control moves with the selection kind)", () => {
    const harness = newHarness();
    const run = ensureProgression(harness.sim.world);
    openLevelUp(harness);
    const before = run.essenceEarned;
    const offered = run.openOffer[0]?.upgradeDefId;
    expect(offered).toBeDefined();

    deliverLevelUpSelection(
      run,
      { kind: "apply", upgradeDefId: offered as string },
      harness.sim.world.slots,
    );
    harness.step(2);

    expect(run.essenceEarned - before).toBe(0);
  });
});
