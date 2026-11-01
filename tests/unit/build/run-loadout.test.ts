import { describe, expect, it } from "vitest";
import { cinderBolt, pyreCataclysm } from "@/content/abilities";
import { abilitySlotsFor, setAbilityTargetOracle } from "@/sim/abilities";
import { startRunLoadout } from "@/sim/progression";
import { makeSim, type SimHarness } from "../../harness/make-sim";
import { createFixtureSpec } from "../../harness/content-fixture";

/**
 * The loadout integration: a run now has a starting loadout (`R-5.2`), so the
 * registered `AbilitySystem` (`02` §5.3 row 7) has slots to fire and an ability
 * genuinely fires in a stepped simulation. Before T45 the `AbilitySystem` saw no
 * slots in production and was unreachable (T42's honest report); this proves the
 * path is reachable.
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

describe("run loadout wiring (R-5.2)", () => {
  it("R-5.2: startRunLoadout publishes a non-empty slot set the AbilitySystem sees", () => {
    const harness = simForFix();
    expect(abilitySlotsFor(harness.sim.world)).toBeNull();

    startRunLoadout(harness.sim.world, cinderBolt, pyreCataclysm);

    const slots = abilitySlotsFor(harness.sim.world);
    expect(slots).not.toBeNull();
    expect(slots?.active[0]?.defId).toBe("cinder_bolt");
  });

  it("R-5.3: an ability fires in a stepped simulation once the run has a loadout", () => {
    const harness = simForFix();
    startRunLoadout(harness.sim.world, cinderBolt, pyreCataclysm);
    setAbilityTargetOracle(harness.sim.world, () => true);

    const instance = abilitySlotsFor(harness.sim.world)!.active[0]!;
    expect(instance.cooldownRemainingTicks).toBe(0);

    harness.step(1);

    // The registered AbilitySystem fired: the anchor became the cadence (R-5.3).
    expect(instance.cooldownRemainingTicks).toBe(instance.cadenceTicks);
  });
});
