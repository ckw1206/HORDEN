/**
 * D-706: a Vigil of Solenne run plays a cleared copy of its map's first region. No obstacle or
 * hazard stands centred within `DEFENSE.shrineClearM` of Solenne or `DEFENSE.gateClearM` of a lane
 * gate; the rest of the region, and every other mode's region, is as authored.
 */
import { describe, expect, it } from "vitest";
import { DEFENSE, GATE_DX, GATE_DZ, vigilLayout } from "@/content/defense";
import { MAP_DEFS, inClearing, requireRegion, vigilRegionKey } from "@/content/maps";
import { createRunSim, loadRunContent } from "@/app/run/create-run-sim";

const centre = (a: { minX: number; maxX: number; minZ: number; maxZ: number }) =>
  [(a.minX + a.maxX) / 2, (a.minZ + a.maxZ) / 2] as const;

describe("the Vigil of Solenne arena", () => {
  for (const map of MAP_DEFS) {
    it(`${map.id}: clears the ground round Solenne and each gate, and nothing else`, () => {
      const base = requireRegion(map.regionOrder[0]!);
      const vigil = requireRegion(vigilRegionKey(map.id));
      expect(vigil.id).toBe(base.id);
      expect(vigil.bounds).toEqual(base.bounds);
      expect(requireRegion(vigilRegionKey(map.id))).toBe(vigil);

      const at = vigilLayout(base.bounds);
      expect(vigil.clearings).toEqual([
        { x: at.x, z: at.z, radiusM: DEFENSE.shrineClearM },
        ...GATE_DX.map((dx, i) => ({
          x: at.x + dx * at.gateR,
          z: at.z + GATE_DZ[i]! * at.gateR,
          radiusM: DEFENSE.gateClearM,
        })),
      ]);

      const cleared = base.obstacles.filter((o) => inClearing(vigil.clearings, ...centre(o.aabb)));
      expect(cleared.length, "the clearing is not vacuous").toBeGreaterThan(0);
      expect(vigil.obstacles).toEqual(base.obstacles.filter((o) => !cleared.includes(o)));
      for (const h of vigil.hazards)
        expect(inClearing(vigil.clearings, ...centre(h.aabb))).toBe(false);
      expect(base.clearings).toBeUndefined();
    });
  }

  it("is the region a defense run plays, and only a defense run", () => {
    const content = loadRunContent();
    const defense = createRunSim(
      { runSeed: 3, mode: "defense", creatureId: "emberling", difficulty: "Normal" },
      content,
    );
    expect(defense.world.stage.regionId).toBe(vigilRegionKey(MAP_DEFS[0]!.id));
    const survival = createRunSim(
      { runSeed: 3, mode: "survival", creatureId: "emberling", difficulty: "Normal" },
      content,
    );
    expect(survival.world.stage.regionId).toBe(MAP_DEFS[0]!.regionOrder[0]);
  });
});
