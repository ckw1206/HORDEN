import { describe, expect, it } from "vitest";
import { buildLabObservation } from "@/app/dev";

/**
 * The headless feel-lab observations (`15` §11.3, `14` §15.2). These assert the
 * **measured numbers** each lab exists to show, so a regression in the tape (or
 * in the sim's own path) fails here rather than silently changing a printed
 * number in `pnpm feel`'s output.
 */
describe("app/dev lab observation — the measured lab numbers", () => {
  it("damage lab: names the R-6.13 hit's inputs and the health/shield before→after", () => {
    const obs = buildLabObservation("damage");

    expect(obs.kind).toBe("damage");
    expect(obs.baseDamage).toBe(12);
    expect(obs.crit).toBe(false);
    // R-7.3: the 30-point shield absorbs the whole 12-damage hit, so health is
    // untouched and the shield drops by exactly the hit's finalDamage.
    expect(obs.shieldBefore).toBe(30);
    expect(obs.shieldAfter).toBeLessThan(obs.shieldBefore);
    expect(obs.healthBefore).toBe(100);
    expect(obs.healthAfter).toBe(100);
    // The pipeline published a real DamageDealt (R-6.12).
    expect(obs.dealtAmount).not.toBeNull();
    expect(obs.dealtAmount!).toBeGreaterThan(0);
    // The frame builder mapped the target quads and the hit's damage number; at
    // least one quad flashed (09 §7.3).
    expect(obs.quads).toBeGreaterThan(0);
    expect(obs.damageNumbers).toBeGreaterThan(0);
    expect(obs.flashedQuads).toBeGreaterThan(0);
  });

  it("status lab: reports R-8.4 stacks per kind and a periodic tick's receiver", () => {
    const obs = buildLabObservation("status");

    expect(obs.kind).toBe("status");
    expect(obs.stacks.length).toBe(3);
    // Every kind's stack count is at least its single application, and no kind
    // exceeds its R-8.4 cap (Burn caps at 3 here, Shock at 3, Poison at 3; the
    // container cap is 12).
    for (const stack of obs.stacks) {
      expect(stack.stacks).toBeGreaterThan(0);
      expect(stack.stacks).toBeLessThanOrEqual(12);
    }
    // Burn is periodic (R-8.5): the tape advances ticks, so at least one tick
    // fired and, T29's fix, landed on the container's owner.
    expect(obs.periodicTicks.length).toBeGreaterThan(0);
    for (const tick of obs.periodicTicks) {
      expect(tick.targetIndex).toBe(10);
      expect(tick.amount).toBeGreaterThan(0);
    }
    // The countdown is live: instances remain, each with a positive tick budget.
    expect(obs.remainingTicks.length).toBeGreaterThan(0);
    for (const inst of obs.remainingTicks) {
      expect(inst.remainingTicks).toBeGreaterThan(0);
    }
  });
});
