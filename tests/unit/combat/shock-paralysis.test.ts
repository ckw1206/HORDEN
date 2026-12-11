/**
 * `R-8.3` — Shock is paralysis (麻痺): a shocked enemy acts at `SHOCK_PARALYSIS_ACTION_RATE`
 * (D-662). The container reports it, and the rate is the share of ticks the attack timers run.
 */
import { describe, expect, it } from "vitest";
import type { EntityHandle } from "@/core/ids";
import {
  SHOCK_PARALYSIS_ACTION_RATE,
  SHOCK_PARALYSIS_TICKS_ON,
  SHOCK_PARALYSIS_TICKS_PERIOD,
  StatusContainer,
} from "@/sim/combat";

describe("R-8.3 paralysis", () => {
  it("R-8.3: the timers run on the same share of ticks as the action rate", () => {
    expect(SHOCK_PARALYSIS_TICKS_ON / SHOCK_PARALYSIS_TICKS_PERIOD).toBeCloseTo(
      SHOCK_PARALYSIS_ACTION_RATE,
      9,
    );
  });

  it("R-8.3: a container is paralysed exactly while it carries a Shock instance", () => {
    const container = new StatusContainer();
    expect(container.isParalysed()).toBe(false);
    container.applyStatus("Slow", {
      sourceHandle: 9 as EntityHandle,
      sourceDamage: 10,
      nowTick: 0,
      element: "Physical",
    });
    expect(container.isParalysed()).toBe(false);
    container.applyStatus("Shock", {
      sourceHandle: 9 as EntityHandle,
      sourceDamage: 10,
      nowTick: 0,
      element: "Lightning",
    });
    expect(container.isParalysed()).toBe(true);
  });
});
