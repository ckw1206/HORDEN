/**
 * D-651 / R-1.9 — the walk-in charge latches the portal; the transition then fires after the hold
 * wherever the player stands, so the loot the charge vacuumed can land first.
 */
import { describe, expect, it } from "vitest";
import {
  PORTAL_CHARGE_TICKS,
  PORTAL_HOLD_TICKS,
  PORTAL_TOTAL_TICKS,
  createPortalTickResult,
  createStageFsm,
  tickPortal,
  type PortalState,
} from "@/sim/stage";
import { TICKS_PER_SECOND } from "@/core/time";

const portal: PortalState = {
  regionId: "region_verdant_outer",
  position: { x: 25, y: 0, z: -25 },
  portalFxId: "fx",
};
const IN = { x: 25, y: 0, z: -25 };
const OUT = { x: 0, y: 0, z: 0 };

function fsm() {
  const f = createStageFsm("classic", "region_verdant_outer" as never);
  f.portalLive = true;
  return f;
}

describe("D-651 portal hold", () => {
  it("holds about four seconds after the walk-in charge", () => {
    expect(PORTAL_HOLD_TICKS).toBe(4 * TICKS_PER_SECOND);
    expect(PORTAL_TOTAL_TICKS).toBe(PORTAL_CHARGE_TICKS + PORTAL_HOLD_TICKS);
  });

  it("does not activate when the walk-in charge completes", () => {
    const f = fsm();
    const out = createPortalTickResult();
    for (let i = 0; i < PORTAL_CHARGE_TICKS; i += 1) tickPortal(f, portal, IN, out);
    expect(out.activated).toBe(false);
    expect(f.portalChargeTicks).toBe(PORTAL_CHARGE_TICKS);
  });

  it("activates exactly at the end of the hold, and the ring fills across all of it", () => {
    const f = fsm();
    const out = createPortalTickResult();
    for (let i = 1; i < PORTAL_TOTAL_TICKS; i += 1) {
      tickPortal(f, portal, IN, out);
      expect(out.activated).toBe(false);
    }
    tickPortal(f, portal, IN, out);
    expect(out.activated).toBe(true);
    expect(out.chargeFraction).toBe(1);
  });

  it("keeps counting when the player walks out after the latch", () => {
    const f = fsm();
    const out = createPortalTickResult();
    for (let i = 0; i < PORTAL_CHARGE_TICKS; i += 1) tickPortal(f, portal, IN, out);
    for (let i = PORTAL_CHARGE_TICKS; i < PORTAL_TOTAL_TICKS; i += 1)
      tickPortal(f, portal, OUT, out);
    expect(out.activated).toBe(true);
  });

  it("still resets to zero when the player leaves before the latch", () => {
    const f = fsm();
    const out = createPortalTickResult();
    for (let i = 0; i < PORTAL_CHARGE_TICKS - 1; i += 1) tickPortal(f, portal, IN, out);
    tickPortal(f, portal, OUT, out);
    expect(f.portalChargeTicks).toBe(0);
    expect(out.reset).toBe(true);
  });
});
