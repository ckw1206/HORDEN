/**
 * `RunConfig.mapId` (R-26.1): absent is Verdant Wilds, a map starts the run in its region 1, and
 * an unknown map is refused with a named diagnostic.
 */
import { describe, expect, it } from "vitest";
import { regionWeightColumn } from "@/sim/systems/spawn-system";
import { createRunSim, loadRunContent } from "@/app/run/create-run-sim";

const base = {
  runSeed: 7,
  mode: "classic",
  creatureId: "emberling",
  difficulty: "Normal",
} as const;
const make = (extra: { mapId?: string } = {}, mode: "classic" | "survival" = "classic") =>
  createRunSim({ ...base, mode, ...extra }, loadRunContent(), { emit: () => undefined });

describe("run start: the map", () => {
  it("R-26.1: no mapId starts in Verdant Wilds' region 1", () => {
    expect(make().world.stage.regionId).toBe("region_verdant_outer");
  });

  it("R-26.1: map_ashen_highlands starts in its region 1, Classic and Survival", () => {
    expect(make({ mapId: "map_ashen_highlands" }).world.stage.regionId).toBe(
      "region_ashen_foothills",
    );
    expect(make({ mapId: "map_ashen_highlands" }, "survival").world.stage.regionId).toBe(
      "region_ashen_foothills",
    );
  });

  it("R-26.1: an unknown map is refused", () => {
    expect(() => make({ mapId: "map_nowhere" })).toThrow(/R-26\.1/);
  });

  it("R-26.4: the stage's region names its weight column; Verdant Wilds and Survival name none", () => {
    expect(regionWeightColumn(make({ mapId: "map_ashen_highlands" }).world.stage)).toBe("region2");
    expect(regionWeightColumn(make().world.stage)).toBeUndefined();
    expect(
      regionWeightColumn(make({ mapId: "map_ashen_highlands" }, "survival").world.stage),
    ).toBeUndefined();
  });
});
