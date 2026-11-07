import { describe, expect, it } from "vitest";
import {
  dropCountFor,
  effectivePickupRadius,
  magnetRadius,
  orbValueAtSpawn,
  stepOrbMagnetAndPickup,
  type OrbState,
} from "@/sim/progression";
import {
  MAGNET_PULL_SPEED_MPS,
  MAGNET_RADIUS_MULT,
  ORB_RADIUS_M,
  PICKUP_RADIUS_BASE_M,
  XP_PER_TIER,
  XP_REGION_MULTIPLIER_SLOPE,
} from "@/sim/progression";
import { TICKS_PER_SECOND } from "@/core/time";

/** One fixed-timestep tick, in seconds (R-1.1). */
const DT = 1 / TICKS_PER_SECOND;

/**
 * `R-9.1`–`R-9.4` — the XP orb: its tier value, the region multiplier applied at
 * spawn, the pickup radius, and the magnet-then-collect order. The helpers are
 * pure so each rule is exercised without a whole sim.
 *
 * Every `it("…")` names its rule ID, whole-token (`15` §5 M3).
 */
describe("sim/progression xp-orb", () => {
  it("R-9.1: the orb base value follows the enemy-tier table", () => {
    expect(XP_PER_TIER.basic).toBe(4);
    expect(XP_PER_TIER.fast).toBe(2);
    expect(XP_PER_TIER.tank).toBe(6);
    expect(XP_PER_TIER.elite).toBe(25);
    expect(XP_PER_TIER.guardian).toBe(250);
    expect(XP_PER_TIER.finalboss).toBe(800);
  });

  it("R-9.1: an orb's value is multiplied by the region XP multiplier at spawn", () => {
    // Region 1 = ×1.0; region 2 = ×1.15; region 3 = ×1.30 (R-9.1).
    expect(orbValueAtSpawn("basic", 1)).toBe(4);
    expect(orbValueAtSpawn("basic", 2)).toBeCloseTo(4 * (1 + XP_REGION_MULTIPLIER_SLOPE));
    expect(orbValueAtSpawn("elite", 3)).toBeCloseTo(25 * (1 + 2 * XP_REGION_MULTIPLIER_SLOPE));
  });

  it("R-9.3: an enemy drops dropCount orbs, defaulting to 1", () => {
    expect(dropCountFor(undefined)).toBe(1);
    expect(dropCountFor(1)).toBe(1);
    expect(dropCountFor(3)).toBe(3);
  });

  it("R-9.2: the effective pickup radius is PICKUP_RADIUS_BASE_M × (1 + ΣpickupRadiusPct)", () => {
    expect(effectivePickupRadius(0)).toBe(PICKUP_RADIUS_BASE_M);
    expect(effectivePickupRadius(0.5)).toBeCloseTo(PICKUP_RADIUS_BASE_M * 1.5);
    // A sum of per-source percentages is applied once (the caller passes Σ).
    expect(effectivePickupRadius(0.1 + 0.2)).toBeCloseTo(PICKUP_RADIUS_BASE_M * 1.3);
  });

  it("R-9.4: the magnet radius is pickupRadius × MAGNET_RADIUS_MULT (equal unless upgraded)", () => {
    expect(MAGNET_RADIUS_MULT).toBe(1.0);
    expect(magnetRadius(0)).toBe(PICKUP_RADIUS_BASE_M);
    expect(magnetRadius(0.5)).toBeCloseTo(PICKUP_RADIUS_BASE_M * 1.5);
  });

  it("R-9.4: an orb inside the magnet radius is pulled at MAGNET_PULL_SPEED_MPS per tick", () => {
    const player = { x: 0, y: 0, z: 0 };
    // An orb just inside the magnet radius (2.5 m), on +x.
    const orb: OrbState = {
      value: 3,
      magnetState: "idle",
      x: PICKUP_RADIUS_BASE_M - 0.1,
      y: 0,
      z: 0,
    };
    const result = stepOrbMagnetAndPickup(orb, player.x, player.z, 0, DT);
    expect(orb.magnetState).toBe("pulled");
    expect(orb.x).toBeCloseTo(PICKUP_RADIUS_BASE_M - 0.1 - MAGNET_PULL_SPEED_MPS * DT);
    // One step inward from 2.4 ends at 2.167, inside the pickup radius (2.5).
    expect(result).toBe(true);
  });

  it("R-9.4: magnet pull is evaluated before the collection test each tick", () => {
    const player = { x: 0, y: 0, z: 0 };
    // With the magnet radius widened (an upgraded magnet), an orb can start
    // OUTSIDE the pickup radius but INSIDE the magnet radius. A single pull
    // step (14/60 ≈ 0.233 m) carries it inside the collection radius, so it is
    // collected the SAME tick. Under "test collection first" it would not be.
    const orb: OrbState = {
      value: 3,
      magnetState: "idle",
      x: PICKUP_RADIUS_BASE_M + 0.1,
      y: 0,
      z: 0,
    };
    const collected = stepOrbMagnetAndPickup(orb, player.x, player.z, 0, DT, 1.5);
    expect(orb.magnetState).toBe("pulled");
    expect(orb.x).toBeLessThan(PICKUP_RADIUS_BASE_M);
    expect(collected).toBe(true);
  });

  it("R-9.4: an orb outside the magnet radius is not pulled and not collected", () => {
    const player = { x: 0, y: 0, z: 0 };
    const orb: OrbState = {
      value: 3,
      magnetState: "idle",
      x: PICKUP_RADIUS_BASE_M + 5,
      y: 0,
      z: 0,
    };
    const collected = stepOrbMagnetAndPickup(orb, player.x, player.z, 0, DT);
    expect(orb.magnetState).toBe("idle");
    expect(orb.x).toBe(PICKUP_RADIUS_BASE_M + 5);
    expect(collected).toBe(false);
  });

  it("R-9.2: an orb already within pickupRadius is collected", () => {
    const player = { x: 0, y: 0, z: 0 };
    const orb: OrbState = { value: 3, magnetState: "idle", x: 1, y: 0, z: 0 };
    const collected = stepOrbMagnetAndPickup(orb, player.x, player.z, 0, DT);
    expect(collected).toBe(true);
  });

  it("R-9.2: ORB_RADIUS_M is 0.15", () => {
    expect(ORB_RADIUS_M).toBe(0.15);
  });
});
