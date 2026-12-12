/**
 * Ashen Highlands content (`07b`, `R-26.1`–`R-26.5`): the registry, the validator, the layout
 * integrity of the three regions and the Verdant-is-default guarantee.
 */

import { describe, expect, it } from "vitest";

import {
  DEFAULT_MAP_ID,
  MAP_DEFS,
  loadRegion,
  mapById,
  requireMap,
  requireRegion,
} from "@/content/maps";
import {
  ASHEN_MAP_DEF,
  ASHEN_REGIONS,
  ASHEN_REGION_ENTRIES,
  assertValidAshenHighlands,
  validateAshenHighlands,
} from "@/content/maps/ashen_highlands";
import {
  MAP_DEF,
  VERDANT_REGIONS,
  validateMapAndRegions,
  REGION_SOURCES,
} from "@/content/maps/verdant_wilds";
import { gateBossForKind } from "@/sim/spawn";
import { regionIdAt } from "@/sim/stage";
import type { Aabb, RegionDef } from "@/content/maps/verdant_wilds";

function overlapsXZ(a: Aabb, x: number, z: number, pad = 0): boolean {
  return x > a.minX - pad && x < a.maxX + pad && z > a.minZ - pad && z < a.maxZ + pad;
}
function boxesOverlapXZ(a: Aabb, b: Aabb): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
}
const blockers = (r: RegionDef) => r.obstacles.filter((o) => o.blocksMovement);

describe("R-26.1: the map registry", () => {
  it("R-26.1: lists Verdant Wilds first and as the default; Ashen Highlands second", () => {
    expect(MAP_DEFS.map((m) => m.id)).toEqual(["map_verdant_wilds", "map_ashen_highlands"]);
    expect(DEFAULT_MAP_ID).toBe(MAP_DEF.id);
    expect(mapById("map_ashen_highlands")).toBe(ASHEN_MAP_DEF);
    expect(mapById("map_nowhere")).toBeUndefined();
    expect(() => requireMap("map_nowhere")).toThrow(/R-26\.1/);
  });

  it("R-26.1: has as many regions as Verdant Wilds (R-1.4) in the order the rulebook gives", () => {
    expect(ASHEN_MAP_DEF.regionOrder).toEqual([
      "region_ashen_foothills",
      "region_ashen_caldera",
      "region_cinder_throne",
    ]);
    expect(ASHEN_MAP_DEF.regionOrder.length).toBe(MAP_DEF.regionOrder.length);
    expect(ASHEN_REGIONS.map((r) => r.regionIndex)).toEqual([1, 2, 3]);
    expect(ASHEN_MAP_DEF.startRegionId).toBe("region_ashen_foothills");
  });

  it("R-26.1: resolves a region id to its record on either map, and to nothing otherwise", () => {
    for (const r of [...VERDANT_REGIONS, ...ASHEN_REGIONS]) {
      const played = requireRegion(r.id);
      expect(played.id).toBe(r.id);
      // The played region is the authored one plus the generated prop colliders, after the authored obstacles.
      expect(played.obstacles.slice(0, r.obstacles.length)).toEqual(r.obstacles);
      expect(played.elevation).toBe(r.elevation);
    }
    expect(loadRegion("region_nowhere" as never)).toBeUndefined();
  });

  it("R-26.1: keeps region ids unique across maps", () => {
    const ids = [...VERDANT_REGIONS, ...ASHEN_REGIONS].map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("R-26.1: sim/stage reads the order of the map it is given and defaults to Verdant Wilds", () => {
    expect(regionIdAt(2)).toBe("region_verdant_deep");
    expect(regionIdAt(2, "map_ashen_highlands")).toBe("region_ashen_caldera");
    expect(() => regionIdAt(4, "map_ashen_highlands")).toThrow(/R-13\.1/);
  });
});

describe("R-26.2/R-26.3: the content validates, and the validator can fail", () => {
  it("R-26.2: Ashen Highlands has no validation issue", () => {
    expect(validateAshenHighlands()).toEqual([]);
    expect(() => assertValidAshenHighlands()).not.toThrow();
  });

  it("R-26.2: Verdant Wilds still validates against its own order", () => {
    expect(validateMapAndRegions(MAP_DEF, REGION_SOURCES)).toEqual([]);
  });

  it("flags a region placing the wrong hazards (R-26.3)", () => {
    const caldera = ASHEN_REGIONS[1]!;
    const broken = { ...caldera, hazards: caldera.hazards.slice(1) };
    const entries = ASHEN_REGION_ENTRIES.map((e) =>
      e.def === caldera ? { ...e, def: broken } : e,
    );
    const issues = validateAshenHighlands(ASHEN_MAP_DEF, entries);
    expect(issues.map((i) => i.ruleId)).toContain("R-26.3");
  });

  it("flags a weight column the rulebook does not have (R-26.4)", () => {
    const foothills = ASHEN_REGIONS[0]!;
    const broken = { ...foothills, weightColumn: "region9" as never };
    const entries = ASHEN_REGION_ENTRIES.map((e) =>
      e.def === foothills ? { ...e, def: broken } : e,
    );
    expect(validateAshenHighlands(ASHEN_MAP_DEF, entries).map((i) => i.ruleId)).toContain("R-26.4");
  });

  it("flags a wrong region order under R-26.1", () => {
    const reversed = { ...ASHEN_MAP_DEF, regionOrder: [...ASHEN_MAP_DEF.regionOrder].reverse() };
    const issues = validateMapAndRegions(
      reversed,
      ASHEN_REGIONS.map((def) => ({ file: "x.ts", def })),
      { mapFile: "m.ts", orderRuleId: "R-26.1", expectedOrder: ASHEN_MAP_DEF.regionOrder },
    );
    expect(issues.some((i) => i.ruleId === "R-26.1")).toBe(true);
  });
});

describe("R-26.3/R-26.4: hazards and the enemy columns", () => {
  it("R-26.3: places 3 lava, 4 lava and 6 spikes, each carrying the map id", () => {
    expect(ASHEN_REGIONS.map((r) => [r.hazards.length, r.hazards[0]!.kind])).toEqual([
      [3, "lava"],
      [4, "lava"],
      [6, "spikes"],
    ]);
    for (const r of ASHEN_REGIONS)
      for (const h of r.hazards) expect(h.mapId).toBe(ASHEN_MAP_DEF.id);
  });

  it("R-26.3: copies the R-2.6 damage values rather than restating them", () => {
    const verdantLava = VERDANT_REGIONS[1]!.hazards[0]!;
    const ashenLava = ASHEN_REGIONS[0]!.hazards[0]!;
    expect(ashenLava.tickDamage).toBe(verdantLava.tickDamage);
    expect(ashenLava.tickIntervalS).toBe(verdantLava.tickIntervalS);
    expect(ashenLava.element).toBe(verdantLava.element);
  });

  it("R-26.4: names the region2, region3, region3 columns; the final region names none", () => {
    expect(ASHEN_REGIONS.map((r) => r.weightColumn)).toEqual(["region2", "region3", undefined]);
    for (const r of VERDANT_REGIONS) expect(r.weightColumn).toBeUndefined();
  });
});

describe("layout integrity (R-2.3–R-2.5, R-13.4)", () => {
  it.each(ASHEN_REGIONS.map((r) => [r.id, r] as const))("R-26.2: %s", (_id, r) => {
    const blocking = blockers(r);
    expect(blocking.length).toBe(
      r.id === "region_ashen_foothills" ? 24 : r.id === "region_ashen_caldera" ? 23 : 8,
    );
    expect(r.obstacles.length - blocking.length).toBe(4);

    // Nothing the player or an enemy must stand on sits inside a blocker.
    const stand = [r.playerStart, ...r.spawnAnchors, ...r.portalAnchors];
    for (const p of stand)
      for (const o of blocking)
        expect(overlapsXZ(o.aabb, p.x, p.z, 1), `${o.id} @ (${p.x}, ${p.z})`).toBe(false);
    for (const h of r.hazards) {
      for (const p of stand) expect(overlapsXZ(h.aabb, p.x, p.z, 1), `${h.id}`).toBe(false);
      for (const o of blocking)
        expect(boxesOverlapXZ(h.aabb, o.aabb), `${h.id} / ${o.id}`).toBe(false);
    }
    // Blockers do not overlap each other or a platform's footprint.
    for (let i = 0; i < blocking.length; i += 1) {
      for (let j = i + 1; j < blocking.length; j += 1)
        expect(boxesOverlapXZ(blocking[i]!.aabb, blocking[j]!.aabb)).toBe(false);
      for (const p of r.elevation) expect(boxesOverlapXZ(blocking[i]!.aabb, p.aabb)).toBe(false);
    }
    // The arena centre is clear of blockers (the player starts, or the boss fights, there).
    for (const o of blocking) expect(overlapsXZ(o.aabb, 0, 0, 8)).toBe(false);
    // One ramp reaches each raised ledge.
    const ledges = r.elevation.filter((p) => !p.isRamp).length;
    expect(r.elevation.filter((p) => p.isRamp).length).toBe(ledges);
  });
});

describe("R-26.5: gates", () => {
  it("R-26.5: each Ashen region's gate is the boss its kind runs on Verdant Wilds", () => {
    const gates = ASHEN_REGIONS.map((r) => gateBossForKind(r.kind)?.id);
    expect(gates).toEqual([undefined, "guardian_rootbeast", "finalboss_rootheart"]);
    expect(gates).toEqual(VERDANT_REGIONS.map((r) => gateBossForKind(r.kind)?.id));
  });
});

describe("R-26.1: Verdant Wilds is unchanged", () => {
  it("R-26.1: its three regions keep their ids, order and map", () => {
    expect(MAP_DEF.regionOrder).toEqual([
      "region_verdant_outer",
      "region_verdant_deep",
      "region_rootheart_sanctum",
    ]);
    for (const r of VERDANT_REGIONS) expect(r.mapId).toBe("map_verdant_wilds");
  });
});
