import { describe, expect, it } from "vitest";
import { cinderBolt } from "@/content/abilities";
import { UPGRADE_DEFS, attrDamage, attrMaxHealth } from "@/content/upgrades";
import type { ChoiceCandidate, GameEvent } from "@/core/events";
import {
  LEVEL_UP_GRACE_TICKS,
  PLAYER_LEVEL_CAP,
  deliverLevelUpSelection,
  ensureProgression,
  openChoiceSource,
  startRunLoadout,
} from "@/sim/progression";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim, type SimHarness } from "../../harness/make-sim";

/**
 * The round-end choice through the registered `LevelUpSystem` (`05` §3.7,
 * `R-19.9`, `R-19.10`, `R-19.11`). `RoundSystem` is T1's; here the test plays its
 * part by setting `world.round.pendingRoundChoice`, the one request it makes.
 */

function newHarness(seed = 4242): SimHarness {
  const harness = makeSim({
    content: createFixtureSpec(),
    runSeed: seed,
    mode: "classic",
    creatureId: "creature.default",
    difficulty: "Normal",
  });
  startRunLoadout(harness.sim.world, cinderBolt);
  return harness;
}

function kinds(events: readonly GameEvent[], kind: GameEvent["kind"]): GameEvent[] {
  return events.filter((e) => e.kind === kind);
}

function categoryOf(id: string): string {
  return UPGRADE_DEFS.find((d) => d.id === id)!.category;
}

/** Request a round-end choice the way a round clear does (`R-19.10`). */
function requestRoundChoice(harness: SimHarness, roundIndex: number): void {
  harness.sim.world.round.roundIndex = roundIndex;
  harness.sim.world.round.pendingRoundChoice = true;
}

describe("round-end choice entry and presentation (R-19.9, R-19.10)", () => {
  it("R-19.10: a round choice with no XP level-up opens at once, with no grace, as RoundChoiceOffered", () => {
    const harness = newHarness();
    const { world } = harness.sim;
    const run = ensureProgression(world);
    requestRoundChoice(harness, 3);

    harness.step(1);

    expect(world.run.phase).toBe("LEVEL_UP");
    expect(run.levelUpState).toBe("LU_PRESENT");
    expect(LEVEL_UP_GRACE_TICKS).toBeGreaterThan(0);
    expect(world.round.pendingRoundChoice).toBe(false);
    const events = harness.drainEvents();
    expect(kinds(events, "LevelUpOffered")).toHaveLength(0);
    const offered = kinds(events, "RoundChoiceOffered");
    expect(offered).toHaveLength(1);
    expect(offered[0]).toMatchObject({ kind: "RoundChoiceOffered", roundIndex: 3 });
    const candidates = (offered[0] as unknown as { candidates: ChoiceCandidate[] }).candidates;
    expect(candidates).toHaveLength(3);
    expect(run.openOffer.map((c) => c.upgradeDefId)).toEqual(candidates.map((c) => c.upgradeDefId));
    expect(openChoiceSource(run)).toBe("round");
    expect(run.openOfferSource).toBe("round");
  });

  it("R-19.10: a level-up offer records source level, and closing an offer resets it", () => {
    const harness = newHarness();
    const run = ensureProgression(harness.sim.world);
    run.pendingLevelCount = 1;
    harness.step(LEVEL_UP_GRACE_TICKS + 1);
    expect(run.openOfferSource).toBe("level");
    requestRoundChoice(harness, 1);
    deliverLevelUpSelection(run, { kind: "skip" });
    harness.step(1);
    harness.step(1);
    expect(run.openOfferSource).toBe("round");
    deliverLevelUpSelection(run, { kind: "skip" });
    expect(run.openOffer).toHaveLength(0);
    expect(run.openOfferSource).toBe("level");
  });

  it("R-19.10: without a request nothing opens (control for the entry test)", () => {
    const harness = newHarness();
    harness.step(5);
    expect(harness.sim.world.run.phase).toBe("RUN_ACTIVE");
    expect(ensureProgression(harness.sim.world).levelUpState).toBe("LU_IDLE");
  });

  it("R-9.9, R-19.9: the real round offer holds no Passive, a power first and an attribute second", () => {
    for (let seed = 1; seed <= 25; seed += 1) {
      const harness = newHarness(seed);
      requestRoundChoice(harness, 1);
      harness.step(1);
      const run = ensureProgression(harness.sim.world);
      const cats = run.openOffer.map((c) => categoryOf(c.upgradeDefId));
      expect(cats, `seed ${seed}`).toHaveLength(3);
      expect(cats).not.toContain("Passive");
      expect(["NewAbility", "AbilityUpgrade", "Special"]).toContain(cats[0]);
      expect(cats[1]).toBe("Attribute");
    }
  });

  it("R-9.9, R-19.9: the same seed and state give the same round offer in two sims", () => {
    const offerOf = (): string[] => {
      const harness = newHarness(77);
      requestRoundChoice(harness, 2);
      harness.step(1);
      return ensureProgression(harness.sim.world).openOffer.map((c) => c.upgradeDefId);
    };
    expect(offerOf()).toEqual(offerOf());
  });

  it("R-19.10: choosing an upgrade applies it, grants no level and no XP, and returns to RUN_ACTIVE", () => {
    const harness = newHarness();
    const { world } = harness.sim;
    const run = ensureProgression(world);
    run.level = 4;
    run.xpTotal = 7.5;
    requestRoundChoice(harness, 1);
    harness.step(1);
    harness.drainEvents();

    deliverLevelUpSelection(run, { kind: "apply", upgradeDefId: attrDamage.id }, world.slots);
    harness.step(2);

    const events = harness.drainEvents();
    expect(kinds(events, "UpgradeApplied")).toHaveLength(1);
    expect(kinds(events, "LevelReached")).toHaveLength(0);
    expect(run.appliedCounts.find((c) => c.id === attrDamage.id)?.count).toBe(1);
    expect(run.level).toBe(4);
    expect(run.xpTotal).toBe(7.5);
    expect(run.pendingLevelCount).toBe(0);
    expect(run.levelUpState).toBe("LU_IDLE");
    expect(world.run.phase).toBe("RUN_ACTIVE");
  });

  it("R-19.10, R-9.10: skipping a round choice consumes it without a level and returns to RUN_ACTIVE", () => {
    const harness = newHarness();
    const run = ensureProgression(harness.sim.world);
    requestRoundChoice(harness, 1);
    harness.step(1);

    deliverLevelUpSelection(run, { kind: "skip" });
    harness.step(2);

    expect(run.pendingLevelCount).toBe(0);
    expect(run.level).toBe(1);
    expect(run.appliedCounts).toHaveLength(0);
    expect(harness.sim.world.run.phase).toBe("RUN_ACTIVE");
  });

  it("R-19.10: a round choice is offered at the level cap", () => {
    const harness = newHarness();
    const run = ensureProgression(harness.sim.world);
    run.level = PLAYER_LEVEL_CAP;
    requestRoundChoice(harness, 1);
    harness.step(1);
    expect(run.levelUpState).toBe("LU_PRESENT");
    expect(run.level).toBe(PLAYER_LEVEL_CAP);
  });
});

describe("round-end choice queueing behind XP level-ups (R-19.10)", () => {
  it("R-19.10: with two level-ups queued, the round choice opens after the last and the session never leaves LEVEL_UP", () => {
    const harness = newHarness();
    const { world } = harness.sim;
    const run = ensureProgression(world);
    // RoundSystem runs through the grace ticks (R-14.4), so the queued index must be the
    // one the stage machine is already on, or it would restart the round mid-grace.
    harness.step(1);
    const roundIndex = world.round.roundIndex;
    run.pendingLevelCount = 2;
    requestRoundChoice(harness, roundIndex);

    const phases = new Set<string>();
    const sources: string[] = [];
    const watch = (n: number): void => {
      for (let i = 0; i < n; i += 1) {
        harness.step(1);
        phases.add(world.run.phase);
      }
    };

    watch(LEVEL_UP_GRACE_TICKS + 1);
    expect(run.levelUpState).toBe("LU_PRESENT");
    expect(world.round.pendingRoundChoice).toBe(true);
    sources.push(openChoiceSource(run));
    deliverLevelUpSelection(run, { kind: "apply", upgradeDefId: attrDamage.id }, world.slots);
    watch(2);

    expect(run.levelUpState).toBe("LU_PRESENT");
    expect(world.round.pendingRoundChoice).toBe(true);
    sources.push(openChoiceSource(run));
    deliverLevelUpSelection(run, { kind: "apply", upgradeDefId: attrMaxHealth.id }, world.slots);
    watch(2);

    // The queue is spent; the round choice is now the open screen.
    expect(run.levelUpState).toBe("LU_PRESENT");
    expect(world.round.pendingRoundChoice).toBe(false);
    expect(run.pendingLevelCount).toBe(0);
    sources.push(openChoiceSource(run));
    expect(sources).toEqual(["level", "level", "round"]);
    expect([...phases]).toEqual(["LEVEL_UP"]);

    const events = harness.drainEvents();
    expect(kinds(events, "LevelUpOffered")).toHaveLength(2);
    expect(kinds(events, "RoundChoiceOffered")).toHaveLength(1);
    // The offer carries the index the request was made with; the grace ticks did not move it.
    expect(world.round.roundIndex).toBe(roundIndex);
    expect(kinds(events, "RoundChoiceOffered")[0]).toMatchObject({ roundIndex });

    deliverLevelUpSelection(run, { kind: "skip" });
    watch(2);
    expect(world.run.phase).toBe("RUN_ACTIVE");
    expect(run.levelUpState).toBe("LU_IDLE");
    expect(run.pendingLevelCount).toBe(0);
  });

  it("R-19.10: the session stays LEVEL_UP on every tick between the last level-up and the round choice", () => {
    const harness = newHarness();
    const { world } = harness.sim;
    const run = ensureProgression(world);
    run.pendingLevelCount = 1;
    requestRoundChoice(harness, 1);
    harness.step(LEVEL_UP_GRACE_TICKS + 1);
    deliverLevelUpSelection(run, { kind: "skip" });
    for (let i = 0; i < 2; i += 1) {
      harness.step(1);
      expect(world.run.phase, `tick ${i}`).toBe("LEVEL_UP");
    }
    expect(openChoiceSource(run)).toBe("round");
  });

  it("R-19.10: a round request that arrives while a level-up is open waits for it", () => {
    const harness = newHarness();
    const { world } = harness.sim;
    const run = ensureProgression(world);
    run.pendingLevelCount = 1;
    harness.step(LEVEL_UP_GRACE_TICKS + 1);
    expect(run.levelUpState).toBe("LU_PRESENT");

    requestRoundChoice(harness, 2);
    harness.step(3);

    expect(run.levelUpState).toBe("LU_PRESENT");
    expect(openChoiceSource(run)).toBe("level");
    expect(world.round.pendingRoundChoice).toBe(true);
  });
});

describe("round-end choice interruption (R-19.11, R-18.7, R-9.13)", () => {
  it("R-19.11: a death while a round choice is queued discards it", () => {
    const harness = newHarness();
    const { world } = harness.sim;
    const run = ensureProgression(world);
    requestRoundChoice(harness, 1);
    world.run.phase = "RUN_RESULTS";

    harness.step(1);

    expect(world.round.pendingRoundChoice).toBe(false);
    expect(run.levelUpState).toBe("LU_IDLE");
    expect(kinds(harness.drainEvents(), "RoundChoiceOffered")).toHaveLength(0);
  });

  it("R-19.11, R-18.7: a death while a round choice is open discards it and its offer", () => {
    const harness = newHarness();
    const { world } = harness.sim;
    const run = ensureProgression(world);
    requestRoundChoice(harness, 1);
    harness.step(1);
    expect(run.levelUpState).toBe("LU_PRESENT");
    expect(run.openOffer.length).toBeGreaterThan(0);

    world.run.phase = "RUN_RESULTS";
    harness.step(1);

    expect(run.levelUpState).toBe("LU_IDLE");
    expect(run.openOffer).toHaveLength(0);
    expect(run.pendingLevelUpSelection).toBeNull();
    expect(run.appliedCounts).toHaveLength(0);
  });

  it("R-19.11, R-9.13: a death with a level-up open and a round choice queued discards both", () => {
    const harness = newHarness();
    const { world } = harness.sim;
    const run = ensureProgression(world);
    run.pendingLevelCount = 1;
    requestRoundChoice(harness, 1);
    harness.step(LEVEL_UP_GRACE_TICKS + 1);

    world.run.phase = "RUN_RESULTS";
    harness.step(1);

    expect(run.pendingLevelCount).toBe(0);
    expect(world.round.pendingRoundChoice).toBe(false);
    expect(run.levelUpState).toBe("LU_IDLE");
  });
});
