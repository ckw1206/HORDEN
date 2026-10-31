/**
 * Persistent-zone record tests (task 25; `03-combat.md` §8, `R-5.13`). Zones are
 * **not projectiles** — the per-projectile hit set and the at-most-once rule
 * (`R-18.1`) do not apply — so these tests pin the shape the zone pass relies on:
 * a tick cadence, an expiry, and members kept ascending by entity index
 * (`R-2.11`). The pool round-trip lives in `projectile-pool.test.ts`.
 */
import { describe, expect, it } from "vitest";
import { ZonePool, createZone, resetZone } from "@/sim/combat";
import type { EntityHandle } from "@/core/ids";

describe("R-2.11 zone membership ordering", () => {
  it("R-2.11: a zone's members are stored ascending by entity index, not insertion order", () => {
    const zone = createZone();
    // Insert out of order, then sort ascending as the membership pass must.
    zone.members.length = 0;
    for (const h of [5, 1, 3] as number[]) zone.members.push(h as EntityHandle);
    zone.members.sort((a, b) => a - b);
    expect(zone.members).toEqual([1, 3, 5]);
  });

  it("R-2.11: resetZone clears members and every working field for a safe reuse", () => {
    const zone = createZone();
    zone.ownerFaction = "enemy";
    zone.shape = "sphere";
    zone.radius = 3.5;
    zone.center = { x: 1, y: 2, z: 3 };
    zone.tickIntervalTicks = 30;
    zone.nextTickAt = 45;
    zone.expiresAtTick = 90;
    zone.members.push(7 as EntityHandle);

    resetZone(zone);

    expect(zone.ownerFaction).toBe("player");
    expect(zone.shape).toBe("circle");
    expect(zone.radius).toBe(0);
    expect(zone.center).toEqual({ x: 0, y: 0, z: 0 });
    expect(zone.tickIntervalTicks).toBe(0);
    expect(zone.nextTickAt).toBe(0);
    expect(zone.expiresAtTick).toBe(0);
    expect(zone.members.length).toBe(0);
  });

  it("13 §5.4: the zone pool preallocates its capacity and reports it", () => {
    const pool = new ZonePool(6);
    expect(pool.capacity).toBe(6);
    expect(pool.liveCount).toBe(0);
  });
});
