/**
 * `R-5.16` / `DECISIONS.md` D-273 — the guardian `verdant_maw` summons cleaves.
 *
 * The summon is a stationary entity with a lifetime (`R-5.16`); its cleave lands on every
 * hostile within `radiusM` of the cast point each `areaTickIntervalS`, for the summon's
 * `lifetimeS`, through the ordinary damage queue (so it publishes `DamageDealt`). A hostile
 * outside the radius is never hit, and nothing is hit once the summon has expired. The taunt
 * (`DECISIONS.md` D-453) is asserted in `tests/unit/ai/taunt-movement.test.ts`.
 */

import { describe, expect, it } from "vitest";
import { verdantMaw } from "@/content/abilities";
import { INPUT_BUTTON, type InputFrame } from "@/core/input";
import { secondsToTicks } from "@/core/time";
import { summonStoreFor } from "@/sim/abilities";
import {
  DUMMY_HP,
  damageEvents,
  drive,
  equip,
  healthOf,
  immortal,
  newHarness,
  spawnDummy,
} from "../abilities/ability-harness";

/**
 * A tape that presses the ultimate only on `tick`. Each fed frame carries its
 * tick as `seq` — one distinct latched frame per tick (R-14.6) — so that press
 * is a fresh edge for once-per-frame consumption (R-18.2).
 */
function pressAt(tick: number): { at(seq: number): InputFrame } {
  return {
    at: (t) => {
      const down = t === tick ? INPUT_BUTTON.ULTIMATE : 0;
      return { move: { x: 0, y: 0 }, aimYaw: 0, aimPitch: 0, buttons: down, pressed: down, seq: t };
    },
  };
}

function cast() {
  const h = newHarness(4242, true);
  immortal(h.sim);
  const inside = spawnDummy(h.sim, 2, 0);
  const outside = spawnDummy(h.sim, verdantMaw.radiusM + 1.5, 0);
  equip(h.sim, [], verdantMaw);
  drive(h, 10, pressAt(3));
  return { h, inside, outside };
}

describe("verdant_maw — the guardian's cleave (D-273)", () => {
  it("hits the hostile inside its radius every areaTickIntervalS and not the one outside", () => {
    const { h, inside, outside } = cast();
    drive(h, secondsToTicks(4), pressAt(-1));
    const hits = damageEvents(h.drainEvents(), inside).filter((e) => e.abilityId === "verdant_maw");
    expect(hits.length).toBeGreaterThanOrEqual(4);
    const gaps = hits.slice(1).map((e, i) => e.tick - hits[i]!.tick);
    for (const gap of gaps) expect(gap).toBe(secondsToTicks(verdantMaw.areaTickIntervalS));
    expect(healthOf(h.sim, inside)).toBeLessThan(DUMMY_HP);
    expect(healthOf(h.sim, outside), "outside the radius").toBe(DUMMY_HP);
  });

  it("stops cleaving when the summon expires, after summon.lifetimeS", () => {
    const { h, inside } = cast();
    const lifetime = secondsToTicks(verdantMaw.summon!.lifetimeS);
    drive(h, lifetime + secondsToTicks(verdantMaw.impactDelayS ?? 0) + 120, pressAt(-1));
    expect(summonStoreFor(h.sim.world).liveCount()).toBe(0);
    const all = damageEvents(h.drainEvents(), inside).filter((e) => e.abilityId === "verdant_maw");
    const last = all[all.length - 1]!;
    // The guardians arrive after the impact delay (R-5.20); the last cleave lands at most one interval
    // before their 12 s are up.
    const arrival = secondsToTicks(verdantMaw.impactDelayS ?? 0);
    expect(last.tick).toBeLessThanOrEqual(3 + arrival + lifetime + 1);
    expect(all.length).toBeGreaterThan(secondsToTicks(verdantMaw.summon!.lifetimeS) / 60 / 2);
    const healthAtEnd = healthOf(h.sim, inside);
    drive(h, 300, pressAt(-1));
    expect(healthOf(h.sim, inside), "no damage after expiry").toBe(healthAtEnd);
  });
});
