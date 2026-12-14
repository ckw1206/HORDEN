/**
 * The world builds the region of the map a frame names (R-26.1): a frame with no `mapId` is
 * Verdant Wilds, a frame naming Ashen Highlands rebuilds that map's region, and every Ashen
 * region has a ground look and a terrain material.
 */
import { describe, expect, it } from "vitest";
import { ASHEN_REGIONS } from "@/content/maps/ashen_highlands";
import { REGION_LOOKS } from "@/render/world";
import { MATERIAL_IDS } from "@/render/materials";
import { REGION_TERRAIN } from "@/render/scene/material-binding";
import type { DefenseRenderView } from "@/core/contracts";
import { makeFrame, makeWorld } from "./world-fixture";

describe("render world: the map a frame names", () => {
  it("R-26.1: no mapId is Verdant Wilds; an Ashen frame swaps the region and back", () => {
    const { world } = makeWorld();
    expect(world.region.id).toBe("region_verdant_outer");
    world.update(makeFrame({ regionIndex: 1 }));
    expect(world.region.id).toBe("region_verdant_outer");
    expect(world.update(makeFrame({ regionIndex: 1, mapId: "map_ashen_highlands" }))).toBe(true);
    expect(world.region.id).toBe("region_ashen_foothills");
    world.update(makeFrame({ regionIndex: 3, mapId: "map_ashen_highlands" }));
    expect(world.region.id).toBe("region_cinder_throne");
    // Survival (regionIndex 0) keeps the arena already shown.
    world.update(makeFrame({ regionIndex: 0, mapId: "map_ashen_highlands" }));
    expect(world.region.id).toBe("region_cinder_throne");
    world.update(makeFrame({ regionIndex: 2 }));
    expect(world.region.id).toBe("region_verdant_deep");
  });

  it("R-26.1: Survival on a fresh Ashen world shows the map's region 1", () => {
    const { world } = makeWorld();
    world.update(makeFrame({ regionIndex: 0, mapId: "map_ashen_highlands" }));
    expect(world.region.id).toBe("region_ashen_foothills");
  });

  it("D-706: a defense frame draws the cleared Vigil arena, and the arena comes back after it", () => {
    const { world } = makeWorld();
    const authored = world.entries.length;
    const defense: DefenseRenderView = {
      x: 0,
      z: 0,
      hpFrac: 1,
      wardFrac: 0,
      phase: 0,
      round: 1,
      boltSeq: 0,
      boltX: 0,
      boltZ: 0,
      pulseSeq: 0,
      starfallSeq: 0,
      hurtSeq: 0,
      domeOn: false,
      tiers: [0, 0, 0, 0],
      sanctuaryR: 6,
      boltRangeM: 11,
      gateR: 70,
      lanesMask: 1,
      marks: new Float32Array(4),
      markCount: 0,
    };
    expect(world.update(makeFrame({ regionIndex: 0, defense }))).toBe(true);
    expect(world.region.id).toBe("region_verdant_outer");
    expect(world.region.clearings).toBeDefined();
    expect(world.entries.length).toBeLessThan(authored);
    expect(world.update(makeFrame({ regionIndex: 0, defense }))).toBe(false);
    expect(world.update(makeFrame({ regionIndex: 0 }))).toBe(true);
    expect(world.region.clearings).toBeUndefined();
    expect(world.entries.length).toBe(authored);
  });

  it("07b §6: every Ashen region has a ground look and its own terrain material", () => {
    for (const r of ASHEN_REGIONS) {
      expect(REGION_LOOKS[r.id]).toBeDefined();
      expect(MATERIAL_IDS).toContain(REGION_TERRAIN[r.id]);
    }
    const terrains = ASHEN_REGIONS.map((r) => REGION_TERRAIN[r.id]);
    expect(new Set(terrains).size).toBe(terrains.length);
  });
});
