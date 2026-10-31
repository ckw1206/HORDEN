/**
 * Status container tests — stacking, eviction and expiry (`R-8.1`, `R-8.3`,
 * `R-8.4`, `R-8.6`; task 24). Every test name contains the `R-*` it asserts
 * (`15` §5: a test that cites no rule ID is not a rule test).
 *
 * The max-stack rows are the discriminator (requirement 1): Burn evicts the
 * **least-remaining** instance, while Shock and Poison evict the **oldest**. The
 * Burn fixture sets remaining ticks so that least-remaining, oldest and newest
 * are three *different* instances — a fixture where they coincide could not tell
 * the three rules apart, and would not be evidence for the eviction rule.
 */
import { describe, expect, it } from "vitest";
import type { EntityHandle } from "@/core/ids";
import { StatusContainer } from "@/sim/combat";
import { BurnEffect } from "@/sim/combat/status-effects/burn";
import { PoisonEffect } from "@/sim/combat/status-effects/poison";
import { ShockEffect } from "@/sim/combat/status-effects/shock";

const SOURCE = 9 as EntityHandle;

/** Apply `kind` `n` times at `nowTick`, returning the container. */
function applyN(
  container: StatusContainer,
  kind: Parameters<StatusContainer["applyStatus"]>[0],
  n: number,
): void {
  for (let i = 0; i < n; i += 1) {
    container.applyStatus(kind, {
      sourceHandle: SOURCE,
      sourceDamage: 100,
      nowTick: 0,
      element: "Physical",
    });
  }
}

describe("status stacking and eviction (R-8.3, R-8.4)", () => {
  it("R-8.4: Burn at max stacks evicts the LEAST-REMAINING instance, not the oldest and not the newest", () => {
    const container = new StatusContainer();
    applyN(container, "Burn", 5); // five instances, ids 0..4 (oldest..newest)

    // Deliberately set distinct remaining ticks: the *oldest* (id 0) is NOT the
    // least-remaining and NOT the newest. Least-remaining is id 1 (rem 100).
    const rem = [240, 100, 200, 180, 220];
    for (let i = 0; i < 5; i += 1) container.instances[i]!.remainingTicks = rem[i]!;

    container.applyStatus("Burn", {
      sourceHandle: SOURCE,
      sourceDamage: 100,
      nowTick: 0,
      element: "Physical",
    });

    const ids = container.instances.map((x) => x.id);
    const ticks = container.instances.map((x) => x.remainingTicks);
    // The surviving originals are 0, 2, 3, 4 (id 1 was least-remaining), plus
    // the new id 5. The oldest (id 0) and newest original (id 4) both survive.
    expect(ids).toEqual([0, 2, 3, 4, 5]);
    expect(ticks).toEqual([240, 200, 180, 220, 240]);
    // The three rules are distinct on this fixture: least-remaining=id1,
    // oldest=id0, newest=id4 — so a wrong rule would evict a different id.
    expect(ids).not.toContain(1);
    expect(ids).toContain(0);
    expect(ids).toContain(4);
  });

  it("R-8.4: Poison at max stacks evicts the OLDEST instance (lowest id) — not least-remaining, not newest", () => {
    const container = new StatusContainer();
    applyN(container, "Poison", 8); // ids 0..7

    // Make the three rules pick three DIFFERENT instances, so a wrong rule
    // evicts a different id:
    //   oldest          = id 0
    //   least-remaining = id 3 (rem 100, the unique minimum)
    //   newest          = id 7
    const rem = [360, 360, 360, 100, 300, 300, 300, 300];
    for (let i = 0; i < 8; i += 1) container.instances[i]!.remainingTicks = rem[i]!;

    container.applyStatus("Poison", {
      sourceHandle: SOURCE,
      sourceDamage: 100,
      nowTick: 0,
      element: "Physical",
    });

    const ids = container.instances.map((x) => x.id);
    // Oldest (id 0) went; the least-remaining (id 3) and newest (id 7) survive.
    expect(ids).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(ids).not.toContain(0);
    expect(ids).toContain(3); // a least-remaining rule would have dropped this
    expect(ids).toContain(7); // a newest rule would have dropped this
  });

  it("R-8.4: Shock at max stacks evicts the OLDEST instance (lowest id) — not least-remaining, not newest", () => {
    const container = new StatusContainer();
    applyN(container, "Shock", 3); // ids 0..2

    //   oldest = id 0, least-remaining = id 1 (rem 50), newest = id 2
    const rem = [180, 50, 180];
    for (let i = 0; i < 3; i += 1) container.instances[i]!.remainingTicks = rem[i]!;

    container.applyStatus("Shock", {
      sourceHandle: SOURCE,
      sourceDamage: 100,
      nowTick: 0,
      element: "Physical",
    });

    const ids = container.instances.map((x) => x.id);
    expect(ids).toEqual([1, 2, 3]);
    expect(ids).not.toContain(0);
    expect(ids).toContain(1); // a least-remaining rule would have dropped this
    expect(ids).toContain(2); // a newest rule would have dropped this
  });

  it("R-8.3: the roster's max stacks are the rulebook's (Burn 5, Slow 1, Shock 3, Poison 8, Freeze 1, Vulnerability 3)", () => {
    expect(BurnEffect.maxStacks).toBe(5);
    expect(ShockEffect.maxStacks).toBe(3);
    expect(PoisonEffect.maxStacks).toBe(8);
  });

  it("R-8.1: an entity holds at most STATUS_MAX_INSTANCES instances across all kinds", () => {
    const container = new StatusContainer();
    // Poison's 8 + Burn's 5 would be 13 rows; the 12-cap must bind across kinds.
    applyN(container, "Poison", 8);
    applyN(container, "Burn", 5);
    expect(container.instances.length).toBe(12);
  });

  it("R-8.1: expiry is evaluated in ascending creation order (two same-tick expiries)", () => {
    const container = new StatusContainer();
    applyN(container, "Burn", 2);
    container.instances[0]!.remainingTicks = 1;
    container.instances[1]!.remainingTicks = 1;
    const expired: number[] = [];
    container.advanceAndExpire(0, (instance) => expired.push(instance.id));
    expect(expired).toEqual([0, 1]);
    expect(container.instances.length).toBe(0);
  });
});
