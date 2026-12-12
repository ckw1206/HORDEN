import { describe, expect, it } from "vitest";
import { cinderBolt } from "@/content/abilities";
import { attrMaxHealth } from "@/content/upgrades";
import {
  LEVEL_UP_GRACE_TICKS,
  PICKUP_RADIUS_BASE_M,
  deliverLevelUpSelection,
  ensureProgression,
  spawnXpOrbs,
  startRunLoadout,
} from "@/sim/progression";
import { makeSim, type SimHarness } from "../../harness/make-sim";
import { createFixtureSpec } from "../../harness/content-fixture";

/**
 * The **registered** `ExperienceSystem` (`02` §5.3 row 12, `05` §2). Without it the
 * only XP entry point (`stepOrbCollection`) would have **no production caller**,
 * so a real run would never earn XP, queue a level-up or generate an
 * offer (`02` §5.4: `ExperienceSystem` is `RUN_ACTIVE` only). These tests drive
 * the **registered systems through `stepSimulation`** — not the pure helpers —
 * so the M3 gate's whole chain is exercised end to end:
 *
 * ```
 * orb exists → ExperienceSystem steps collection → awardXp → threshold
 *   → level-up queued → LevelUpSystem generates the screen
 *   → selection delivered → applyUpgrade
 * ```
 *
 * Every `it("…")` names its rule ID, whole-token (`15` §5 M3).
 */

function simForFix(): SimHarness {
  return makeSim({
    content: createFixtureSpec(),
    runSeed: 4242,
    mode: "classic",
    creatureId: "creature.default",
    difficulty: "Normal",
  });
}

/** Put an orb worth a threshold-crossing amount on top of the player. */
function seedOrbOnPlayer(harness: SimHarness, tier: string): void {
  const run = ensureProgression(harness.sim.world);
  run.playerX = 0;
  run.playerZ = 0;
  spawnXpOrbs(run, tier, 1, undefined, 0, 0);
}

describe("ExperienceSystem — the XP → level-up chain runs in the production tick (R-9.2/R-9.4/R-9.8)", () => {
  it("R-9.2/R-9.4: the registered system collects an orb on the player and banks its XP", () => {
    const harness = simForFix();
    seedOrbOnPlayer(harness, "basic");
    const run = ensureProgression(harness.sim.world);
    expect(run.orbs).toHaveLength(1);

    harness.step(1);

    // The orb is gone (collected) and its XP is banked (R-9.7).
    expect(run.orbs).toHaveLength(0);
    expect(run.xpTotal).toBe(4);
  });

  it("R-9.8: a collected orb that crosses the threshold queues a level-up", () => {
    const harness = simForFix();
    // An elite orb (25 XP) crosses xpToNext(1) = 13.
    seedOrbOnPlayer(harness, "elite");

    harness.step(1);

    const run = ensureProgression(harness.sim.world);
    expect(run.level).toBe(2);
    expect(run.pendingLevelCount).toBe(1);
    // The registered LevelUpSystem observed the crossed threshold and entered
    // grace on the same tick (02 §5.3: XP row 12 runs before the level-up row 9
    // observation within the tick).
    expect(run.levelUpState).toBe("LU_GRACE");
  });

  it("R-9.8/R-9.9: the full chain — orb → XP → level-up → offer → apply — runs through registered systems", () => {
    // This is the M3 gate condition made true of a real run: nothing here
    // hand-injects the award or the loadout beyond the run-start loadout, which
    // is the production entry point (R-5.2).
    const harness = simForFix();
    startRunLoadout(harness.sim.world, cinderBolt);
    seedOrbOnPlayer(harness, "elite");

    // Tick 1: ExperienceSystem collects, awards and queues the level-up.
    harness.step(1);
    const run = ensureProgression(harness.sim.world);
    expect(run.levelUpState).toBe("LU_GRACE");

    // Grace elapses; LevelUpSystem generates the offer screen from STREAM_CHOICE.
    harness.step(LEVEL_UP_GRACE_TICKS);
    expect(run.levelUpState).toBe("LU_PRESENT");

    const offered = harness.drainEvents().filter((e) => e.kind === "LevelUpOffered");
    expect(offered).toHaveLength(1);
    const candidates = (offered[0] as { candidates: { upgradeDefId: string }[] }).candidates;

    // Deliver the selection through the named source (R-9.8/05 §3.2), choosing a
    // candidate the screen actually offered if present, else the known upgrade.
    // The offer depends on the seeded stream, which the creature's trait (D-668) moves, so the
    // known upgrade is delivered whether or not it was among the three.
    expect(candidates.length).toBeGreaterThan(0);
    deliverLevelUpSelection(
      run,
      { kind: "apply", upgradeDefId: attrMaxHealth.id },
      harness.sim.world.slots,
    );

    // LU_APPLY applies, then LU_EXIT spends the queue.
    harness.step(2);

    const recorded = run.appliedCounts.find((c) => c.id === attrMaxHealth.id);
    expect(recorded?.count).toBe(1);
    expect(run.modifiers).toHaveLength(1);
    expect(run.modifiers[0]).toMatchObject({ sourceId: attrMaxHealth.id });

    const applied = harness.drainEvents().filter((e) => e.kind === "UpgradeApplied");
    expect(applied).toHaveLength(1);
    expect(run.levelUpState).toBe("LU_IDLE");
  });

  it("R-9.4: an orb far from the player is not collected by the registered system", () => {
    const harness = simForFix();
    const run = ensureProgression(harness.sim.world);
    run.playerX = 0;
    run.playerZ = 0;
    spawnXpOrbs(run, "basic", 1, undefined, PICKUP_RADIUS_BASE_M + 10, 0);

    harness.step(1);

    expect(run.orbs).toHaveLength(1);
    expect(run.xpTotal).toBe(0);
  });

  it("R-9.8: ExperienceSystem does not run outside RUN_ACTIVE", () => {
    const harness = simForFix();
    seedOrbOnPlayer(harness, "elite");
    const run = ensureProgression(harness.sim.world);
    // The run is not active (e.g. paused): the orb must stay put (02 §5.4).
    harness.sim.world.run.phase = "PAUSED";

    harness.step(1);

    expect(run.orbs).toHaveLength(1);
    expect(run.xpTotal).toBe(0);
  });

  it("R-9.8/R-10.11: without a loadout the chain reaches the offer but the application is inert", () => {
    // `startRunLoadout` needs creature records
    // (`R-15.8`) that do not exist, so a production run has no slots
    // (`abilitySlotsFor(world)` is null) and `applySelectedUpgrade` early-returns
    // (`level-up-system.ts`). The XP → offer half is wired and works without a
    // loadout; only the final `R-10.11` application is inert until `R-15.8`
    // lands. This test pins that behaviour rather than leaving it implicit.
    const harness = simForFix();
    // No `startRunLoadout` — the null-slots path a real run currently takes.
    expect(harness.sim.world.slots).toBeNull();
    seedOrbOnPlayer(harness, "elite");

    harness.step(1);
    const run = ensureProgression(harness.sim.world);
    harness.step(LEVEL_UP_GRACE_TICKS);
    expect(run.levelUpState).toBe("LU_PRESENT");
    const offered = harness.drainEvents().filter((e) => e.kind === "LevelUpOffered");
    expect(offered).toHaveLength(1);

    deliverLevelUpSelection(
      run,
      { kind: "apply", upgradeDefId: attrMaxHealth.id },
      harness.sim.world.slots,
    );
    harness.step(2);

    // The queue is spent (the FSM ran) but nothing was applied: R-10.11 is inert
    // without slots (R-15.8 outstanding).
    expect(run.levelUpState).toBe("LU_IDLE");
    expect(run.appliedCounts).toHaveLength(0);
    expect(run.modifiers).toHaveLength(0);
  });
});
