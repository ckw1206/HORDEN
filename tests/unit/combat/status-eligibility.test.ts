/**
 * Status eligibility, cleanse and stun tests (`R-8.2`, `R-8.9`, `R-8.10`,
 * `R-8.11`; task 24). These are the container-level rules the per-effect and
 * stacking tests do not reach, and each test name contains the `R-*` it asserts
 * (`15` §5). Every assertion here drives the real implementation — a test that
 * passed with the function's body deleted would assert nothing (`AGENTS.md` §4).
 */
import { describe, expect, it } from "vitest";
import type { EntityHandle } from "@/core/ids";
import {
  StatusContainer,
  canReceiveStatus,
  cleanse,
  instanceAppliesStatus,
  StunState,
} from "@/sim/combat";

const SOURCE = 9 as EntityHandle;

function apply(
  container: StatusContainer,
  kind: Parameters<StatusContainer["applyStatus"]>[0],
): void {
  container.applyStatus(kind, {
    sourceHandle: SOURCE,
    sourceDamage: 100,
    nowTick: 0,
    element: "Physical",
  });
}

describe("status eligibility (R-8.2, R-8.11)", () => {
  it("R-8.2: a DYING or invulnerable entity may not receive a status", () => {
    // The gate is the predicate the caller consults before applyStatus; both
    // halves must be exercised so a one-directional implementation fails.
    expect(canReceiveStatus({ alive: true, invulnerable: false })).toBe(true);
    expect(canReceiveStatus({ alive: false, invulnerable: false })).toBe(false);
    expect(canReceiveStatus({ alive: true, invulnerable: true })).toBe(false);
  });

  it("R-8.11: an instance capped to zero applies no status", () => {
    expect(instanceAppliesStatus(true)).toBe(false); // capped to zero
    expect(instanceAppliesStatus(false)).toBe(true);
  });
});

describe("cleanse (R-8.10)", () => {
  it("R-8.10: Cleanse removes the removable kinds but never Freeze", () => {
    const container = new StatusContainer();
    apply(container, "Burn");
    apply(container, "Poison");
    apply(container, "Slow");
    apply(container, "Shock");
    apply(container, "Vulnerability");
    apply(container, "Freeze");

    cleanse(container);

    const kinds = container.instances.map((x) => x.kind);
    expect(kinds).toEqual(["Freeze"]); // only the non-cleanseable kind survives
    expect(kinds).not.toContain("Burn");
    expect(kinds).not.toContain("Poison");
    expect(kinds).not.toContain("Slow");
    expect(kinds).not.toContain("Shock");
    expect(kinds).not.toContain("Vulnerability");
  });
});

describe("stun (R-8.9)", () => {
  it("R-8.9: a new stun takes the MAX remaining duration, never a sum", () => {
    const stun = new StunState();
    stun.apply(120);
    stun.apply(60); // shorter: the 120 stands, not 180
    expect(stun.remainingTicks).toBe(120);
    stun.apply(200); // longer: replaced
    expect(stun.remainingTicks).toBe(200);
  });

  it("R-8.9: a stunned entity is gated until the duration elapses", () => {
    const stun = new StunState();
    expect(stun.stunned).toBe(false);
    stun.apply(2);
    expect(stun.stunned).toBe(true);
    stun.tick();
    expect(stun.remainingTicks).toBe(1);
    expect(stun.stunned).toBe(true);
    stun.tick();
    expect(stun.remainingTicks).toBe(0);
    expect(stun.stunned).toBe(false);
    stun.tick(); // clamps at zero, never negative
    expect(stun.remainingTicks).toBe(0);
  });
});
