/**
 * `solidsFor` takes each ramp's rise direction from `PlatformDef.riseAxis` (`07` §4.4,
 * `DECISIONS.md` D-133), not from `buildSolidSet`'s footprint heuristic, so the player's
 * footing agrees with `sampleGroundHeight`.
 *
 * Rule: R-2.13 (support surface), R-3.10 (a slope higher than a step blocks).
 */

import { describe, expect, it } from "vitest";
import { solidsFor } from "@/sim/player/kinematics";
import { sampleSupportHeight } from "@/sim/world";
import { VERDANT_REGION_ORDER, requireRegion } from "@/content/maps/verdant_wilds";

type Axis = "+x" | "-x" | "+z" | "-z";

/** A 6 m (x) by 2 m (z) ramp, 0..2 m high. With no neighbour the heuristic rises toward +x. */
function regionWithRamp(riseAxis: Axis | undefined) {
  return {
    floorY: 0,
    elevation: [
      {
        aabb: { minX: 0, maxX: 6, minY: 0, maxY: 2, minZ: 0, maxZ: 2 },
        isRamp: true,
        riseAxis,
      },
    ],
    obstacles: [],
  };
}

const RADIUS = 0.001;
const HIGH = 100;

function topAt(region: ReturnType<typeof regionWithRamp>, x: number, z: number): number {
  return sampleSupportHeight(solidsFor(region), x, z, RADIUS, HIGH);
}

describe("solidsFor reads PlatformDef.riseAxis (R-2.13)", () => {
  it("-x rises toward the min-x face even though the longer axis would rise toward +x", () => {
    const region = regionWithRamp("-x");
    expect(topAt(region, 0.5, 1)).toBeGreaterThan(topAt(region, 5.5, 1));
    expect(topAt(region, 0.5, 1)).toBeCloseTo(2 * (1 - 0.5 / 6), 6);
  });

  it("+x rises toward the max-x face", () => {
    const region = regionWithRamp("+x");
    expect(topAt(region, 5.5, 1)).toBeGreaterThan(topAt(region, 0.5, 1));
    expect(topAt(region, 5.5, 1)).toBeCloseTo(2 * (5.5 / 6), 6);
  });

  it("+z and -z rise along z, across the ramp's shorter side", () => {
    const up = regionWithRamp("+z");
    expect(topAt(up, 3, 1.9)).toBeGreaterThan(topAt(up, 3, 0.1));
    expect(topAt(up, 3, 1.9)).toBeCloseTo(2 * (1.9 / 2), 6);
    const down = regionWithRamp("-z");
    expect(topAt(down, 3, 0.1)).toBeGreaterThan(topAt(down, 3, 1.9));
    expect(topAt(down, 3, 0.1)).toBeCloseTo(2 * (1 - 0.1 / 2), 6);
  });

  it("a ramp with no riseAxis keeps the inferred direction (toward +x here)", () => {
    const region = regionWithRamp(undefined);
    expect(topAt(region, 5.5, 1)).toBeGreaterThan(topAt(region, 0.5, 1));
  });

  it("every ramp of the content regions has the direction its riseAxis names", () => {
    let ramps = 0;
    for (const id of VERDANT_REGION_ORDER) {
      const region = requireRegion(id);
      const boxes = solidsFor(region).boxes;
      region.elevation.forEach((platform, i) => {
        if (!platform.isRamp) return;
        ramps += 1;
        const box = boxes[i]!;
        const axis = platform.riseAxis!;
        expect(box.riseAlongX, `${id}/${platform.id}`).toBe(axis.endsWith("x"));
        expect(box.riseSign, `${id}/${platform.id}`).toBe(axis.startsWith("+") ? 1 : -1);
      });
    }
    expect(ramps, "no content ramp was checked").toBeGreaterThan(0);
  });
});
