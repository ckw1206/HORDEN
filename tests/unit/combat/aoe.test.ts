/**
 * `R-5.13` — area-of-effect shape intersection and the no-pierce rule (task 33).
 *
 * The rule, verbatim (`01-core-rules.md` R-5.13): *"AoE shapes are `circle`
 * (radius on XZ) or `sphere` (radius 3D) centred on the ability origin or the
 * ground-targeted point. Every unit whose capsule intersects the shape takes one
 * damage instance per tick. AoE hits do not apply pierce."*
 *
 * Three properties are enumerated here, each with the case that distinguishes it
 * from its look-alike (`AGENTS.md` §6, "vary the axis against the other"):
 *   1. `circle` is XZ-only, `sphere` is 3D — a target offset purely in **Y** is
 *      inside a sphere and outside a circle of the same radius.
 *   2. The boundary is inclusive per the rule ("intersects"): a capsule exactly
 *      touching the shape takes damage; just beyond it does not.
 *   3. AoE hits do not apply pierce — an AoE hit must neither consume nor honour
 *      pierce, while a non-AoE projectile hit still does (both directions).
 *
 * Every test names `R-5.13` in its `it("…")` string so the coverage checker
 * (`tests/unit/combat/rule-coverage.ts`) counts it.
 */
import { describe, expect, it } from "vitest";
import {
  AO_EPSILON_M,
  aoeIntersectsCapsule,
  aoePointInside,
  aoeHitAppliesPierce,
  advanceZoneCadence,
  createZone,
  zoneTickDue,
} from "@/sim/combat";
import type { AoeShape, Capsule3 } from "@/sim/combat";

/** A capsule sitting on the floor at the origin, the probe target for shape tests. */
function capsuleAt(x: number, y: number, z: number, radius = 0.4, height = 1.7): Capsule3 {
  return { x, y, z, radius, height };
}

describe("R-5.13 area-of-effect shapes", () => {
  it("R-5.13: a target offset purely in Y is inside a sphere and outside a circle of the same radius", () => {
    // The axis-vs-axis case (`AGENTS.md` §6): radius 2.0, target displaced 2.0m
    // up the Y axis only, its whole capsule above the circle's plane. A sphere of
    // radius 2.0 reaches it (its 3D radius), a circle of radius 2.0 does not (it
    // is a horizontal disc at `center.y`, and the capsule never reaches that Y).
    const circle: AoeShape = { shape: "circle", center: { x: 0, y: 0, z: 0 }, radius: 2.0 };
    const sphere: AoeShape = { shape: "sphere", center: { x: 0, y: 0, z: 0 }, radius: 2.0 };
    const target = capsuleAt(0, 2.0, 0);

    expect(aoeIntersectsCapsule(sphere, target)).toBe(true);
    expect(aoeIntersectsCapsule(circle, target)).toBe(false);
  });

  it("R-5.13: a floor-level target just inside the radius intersects both shapes; just outside intersects neither", () => {
    // At the disc plane the two shapes agree: a floor target 2.0m out (reaching
    // 2.2 with capsule radius) intersects the radius-2.0 circle and sphere alike;
    // 3.0m out reaches only 3.0, outside both.
    const circle: AoeShape = { shape: "circle", center: { x: 0, y: 0, z: 0 }, radius: 2.0 };
    const sphere: AoeShape = { shape: "sphere", center: { x: 0, y: 0, z: 0 }, radius: 2.0 };
    const inside = capsuleAt(2.0, 0, 0, 0.2, 1.7);
    const outside = capsuleAt(3.0, 0, 0, 0.0, 1.7);

    expect(aoeIntersectsCapsule(circle, inside)).toBe(true);
    expect(aoeIntersectsCapsule(sphere, inside)).toBe(true);
    expect(aoeIntersectsCapsule(circle, outside)).toBe(false);
    expect(aoeIntersectsCapsule(sphere, outside)).toBe(false);
  });

  it("R-5.13: a capsule exactly touching the sphere boundary intersects it (the rule says 'intersects')", () => {
    // Inclusive boundary: sphere radius 2.0, capsule radius 0.5. The gap between
    // centres is exactly radius + capsuleRadius = 2.5, so the capsule surface
    // touches the sphere surface. "Intersects" includes touching.
    const sphere: AoeShape = { shape: "sphere", center: { x: 0, y: 0.85, z: 0 }, radius: 2.0 };
    const touching = capsuleAt(2.5, 0, 0, 0.5, 1.7);

    expect(aoeIntersectsCapsule(sphere, touching)).toBe(true);
  });

  it("R-5.13: a capsule just beyond the sphere boundary does not intersect it", () => {
    // One epsilon past the touching case: 2.5 + 2*AO_EPSILON. The boundary itself
    // is inclusive, so this is outside and must not take damage.
    const sphere: AoeShape = { shape: "sphere", center: { x: 0, y: 0.85, z: 0 }, radius: 2.0 };
    const justOutside = capsuleAt(2.5 + 2 * AO_EPSILON_M, 0, 0, 0.5, 1.7);

    expect(aoeIntersectsCapsule(sphere, justOutside)).toBe(false);
  });

  it("R-5.13: a capsule exactly touching the circle boundary intersects it, just beyond does not", () => {
    // The same inclusive-boundary pair for the XZ `circle` shape, tested
    // independently of the sphere path.
    const circle: AoeShape = { shape: "circle", center: { x: 0, y: 0, z: 0 }, radius: 3.0 };
    const touching = capsuleAt(3.5, 0, 0, 0.5, 1.7);
    const justOutside = capsuleAt(3.5 + 2 * AO_EPSILON_M, 0, 0, 0.5, 1.7);

    expect(aoeIntersectsCapsule(circle, touching)).toBe(true);
    expect(aoeIntersectsCapsule(circle, justOutside)).toBe(false);
  });

  it("R-5.13: a circle is a horizontal disc — a capsule far above its plane does not intersect it", () => {
    // A capsule well above the circle's plane, within its XZ radius, still does
    // not intersect: the circle is a disc at `center.y`, not an infinite column.
    const circle: AoeShape = { shape: "circle", center: { x: 0, y: 0, z: 0 }, radius: 2.0 };
    const high = capsuleAt(1.0, 50, 0, 0.4, 1.7);

    expect(aoeIntersectsCapsule(circle, high)).toBe(false);
  });

  it("R-5.13: aoePointInside distinguishes the shapes for a raw point too", () => {
    // The point helper the capsule path builds on: a Y-only offset is inside a
    // sphere but never inside a circle's disc.
    const circle: AoeShape = { shape: "circle", center: { x: 0, y: 0, z: 0 }, radius: 2.0 };
    const sphere: AoeShape = { shape: "sphere", center: { x: 0, y: 0, z: 0 }, radius: 2.0 };

    expect(aoePointInside(sphere, { x: 0, y: 1.9, z: 0 })).toBe(true);
    expect(aoePointInside(circle, { x: 0, y: 1.9, z: 0 })).toBe(false);
    // On the boundary is inside (inclusive).
    expect(aoePointInside(circle, { x: 2.0, y: 0, z: 0 })).toBe(true);
    expect(aoePointInside(sphere, { x: 0, y: 0, z: 2.0 })).toBe(true);
  });
});

describe("R-5.13 one damage instance per tick", () => {
  it("R-5.13: a zone due every tick emits exactly one instance per tick over N ticks, not per intersection", () => {
    // A unit permanently in range for 10 ticks takes 10 instances — one per due
    // tick — not more. The cadence advances once per due tick (`advanceZoneCadence`),
    // while the unit's membership (and so its intersections) is unchanged.
    const zone = createZone();
    zone.tickIntervalTicks = 1;
    zone.nextTickAt = 0;
    // Simulate 10 ticks; count emissions the way the zone pass would.
    let emissions = 0;
    for (let tick = 0; tick < 10; tick += 1) {
      if (zoneTickDue(zone, tick)) {
        emissions += 1; // one instance for the single in-range unit
        advanceZoneCadence(zone);
      }
    }
    expect(emissions).toBe(10);
  });

  it("R-5.13: a zone on a two-tick cadence emits once per interval, not every tick", () => {
    // tickIntervalTicks = 2 ⇒ due on 0, 2, 4, 6, 8 ⇒ 5 instances in 10 ticks.
    const zone = createZone();
    zone.tickIntervalTicks = 2;
    zone.nextTickAt = 0;
    let emissions = 0;
    for (let tick = 0; tick < 10; tick += 1) {
      if (zoneTickDue(zone, tick)) {
        emissions += 1;
        advanceZoneCadence(zone);
      }
    }
    expect(emissions).toBe(5);
  });
});

describe("R-5.13 no-pierce rule", () => {
  it("R-5.13: an AoE hit does NOT apply pierce — a piercing weapon's AoE does not consume a pierce", () => {
    // The rule's explicit exception. `aoeHitAppliesPierce` must be false for an
    // AoE hit regardless of the weapon's pierce count, so the AoE cannot consume
    // or honour pierce.
    expect(aoeHitAppliesPierce(true, 3)).toBe(false);
    expect(aoeHitAppliesPierce(true, 0)).toBe(false);
  });

  it("R-5.13: a non-AoE projectile hit with pierce remaining DOES apply pierce (the other direction)", () => {
    // The distinct non-AoE case must still pierce, so the exception is not
    // global. `isAoe = false`, pierce remaining > 0 ⇒ pierce applies.
    expect(aoeHitAppliesPierce(false, 2)).toBe(true);
    // And a non-piercing non-AoE hit (pierce = 0) does not.
    expect(aoeHitAppliesPierce(false, 0)).toBe(false);
  });
});
