/**
 * `R-2.5` / `07` §3.2, §4.1 — every authored ramp rises toward its authored
 * `riseAxis`, and that direction is the one that meets the platform it serves.
 *
 * A ramp is at `minY` on the edge opposite its `riseAxis` and at `maxY` on the edge
 * it rises toward; just past the high edge the ground is the adjoining platform's
 * top, so a ramp whose authored direction pointed the wrong way would sample the
 * floor there.
 */

import { describe, expect, it } from "vitest";
import {
  VERDANT_REGIONS,
  validateRegion,
  type RegionContentIssue,
  type PlatformDef,
  type RegionDef,
} from "@/content/maps/verdant_wilds";
import { sampleGroundHeight, type ElevationVolume, type GroundSurface } from "@/sim/world";

function surfaceOf(region: RegionDef): GroundSurface {
  const elevation: ElevationVolume[] = region.elevation.map((p) => ({
    ...p.aabb,
    isRamp: p.isRamp,
    riseAxis: p.riseAxis,
  }));
  return { floorY: region.floorY, elevation };
}

/** The midpoint of the ramp's edge on the side `sign` of `axis`, pushed `push` metres along it. */
function edgePoint(p: PlatformDef, high: boolean, push: number): { x: number; z: number } {
  const axis = p.riseAxis!;
  const a = p.aabb;
  const alongX = axis.endsWith("x");
  const positive = axis.startsWith("+");
  const towardHigh = high === positive ? 1 : -1;
  const edge = alongX ? (towardHigh > 0 ? a.maxX : a.minX) : towardHigh > 0 ? a.maxZ : a.minZ;
  const along = edge + towardHigh * push;
  return alongX ? { x: along, z: (a.minZ + a.maxZ) / 2 } : { x: (a.minX + a.maxX) / 2, z: along };
}

describe("R-2.5 — each ramp rises toward its authored riseAxis", () => {
  for (const region of VERDANT_REGIONS) {
    const surface = surfaceOf(region);
    const ramps = region.elevation.filter((p) => p.isRamp);
    for (const ramp of ramps) {
      it(`${region.id}/${ramp.id} rises ${ramp.riseAxis} from minY to maxY and meets its platform`, () => {
        expect(ramp.riseAxis, "a ramp names its direction").toBeDefined();
        const low = sampleGroundHeight(surface, ...xz(edgePoint(ramp, false, 0)));
        const high = sampleGroundHeight(surface, ...xz(edgePoint(ramp, true, 0)));
        const mid = sampleGroundHeight(surface, ...xz(edgePoint(ramp, false, -0.5)));
        expect(low).toBeCloseTo(ramp.aabb.minY, 9);
        expect(high).toBeCloseTo(ramp.aabb.maxY, 9);
        expect(high).toBeGreaterThan(mid);
        expect(mid).toBeGreaterThan(low);
        // Just past the high edge the ground is the platform the ramp climbs to.
        const beyond = sampleGroundHeight(surface, ...xz(edgePoint(ramp, true, 0.5)));
        expect(beyond).toBeCloseTo(ramp.aabb.maxY, 9);
      });
    }
  }

  it("the validator rejects a ramp with no direction and a flat platform with one", () => {
    const source = VERDANT_REGIONS.find((r) => r.elevation.some((p) => p.isRamp))!;
    const rampAt = source.elevation.findIndex((p) => p.isRamp);
    const flatAt = source.elevation.findIndex((p) => !p.isRamp);
    const stripped: RegionDef = {
      ...source,
      elevation: source.elevation.map((p, i) => {
        if (i !== rampAt) return p;
        const { riseAxis: _unused, ...rest } = p;
        void _unused;
        return rest;
      }),
    };
    const flatWithAxis: RegionDef = {
      ...source,
      elevation: source.elevation.map((p, i) => (i === flatAt ? { ...p, riseAxis: "+x" } : p)),
    };
    expect(issuesOf(source).filter((i) => i.field.includes("riseAxis"))).toEqual([]);
    expect(issuesOf(stripped).some((i) => i.field.includes(`elevation[${rampAt}].riseAxis`))).toBe(
      true,
    );
    expect(
      issuesOf(flatWithAxis).some((i) => i.field.includes(`elevation[${flatAt}].riseAxis`)),
    ).toBe(true);
  });

  it("with no riseAxis a hand-built ramp still rises toward its longer axis' max face", () => {
    const surface: GroundSurface = {
      floorY: 0,
      elevation: [{ minX: 0, maxX: 10, minZ: -1, maxZ: 1, minY: 0, maxY: 4, isRamp: true }],
    };
    expect(sampleGroundHeight(surface, 10, 0)).toBeCloseTo(4, 9);
    expect(sampleGroundHeight(surface, 0, 0)).toBeCloseTo(0, 9);
  });
});

function issuesOf(def: RegionDef): RegionContentIssue[] {
  const issues: RegionContentIssue[] = [];
  validateRegion({ file: "test.ts", def }, issues);
  return issues;
}

function xz(p: { x: number; z: number }): [number, number] {
  return [p.x, p.z];
}
