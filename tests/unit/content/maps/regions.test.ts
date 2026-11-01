/**
 * The M5 map and region content tests (`07` §7, `R-13.1`, `R-13.4`, `R-13.8`,
 * `R-2.3`–`R-2.5`). L1 content, exercised headlessly.
 *
 * **What these tests are for.** `AGENTS.md` §4: *"Tests protect rules, not
 * lines"* and *"a test that asserts nothing is a defect — operationally, a test
 * that still passes when the implementation body is deleted."* So every test here
 * asserts a **rule**, and every rule is checked in **both directions** where the
 * rule has two (acceptance criterion 2, `AGENTS.md` §6: *"Test both directions:
 * illegal input must fail and sanctioned input must pass"*).
 *
 * The negative direction is the load-time validator's whole reason to exist
 * (`07` §9.2 makes the portal-clearance check a load-time obligation), so the
 * tests deliberately **mutate a real shipped record** rather than inventing a
 * fixture that could drift from the real shape.
 */

import { describe, expect, it } from "vitest";
import {
  MAP_DEF,
  REGION_SOURCES,
  VERDANT_REGIONS,
  VERDANT_REGION_ORDER,
  loadRegion,
  regionsById,
  requireRegion,
  validateMapAndRegions,
  validateRegion,
  type RegionContentIssue,
  type RegionDef,
  type RegionSource,
} from "@/content/maps/verdant_wilds";

/** The three regions keyed by id, for the rule tests below. */
const BY_ID = regionsById();

function region(id: (typeof VERDANT_REGION_ORDER)[number]): RegionDef {
  const found = BY_ID.get(id);
  if (found === undefined) throw new Error(`test setup: no region ${id}`);
  return found;
}

/** Run the validator against one region and return the issues it accumulated. */
function issuesFor(def: RegionDef): RegionContentIssue[] {
  const issues: RegionContentIssue[] = [];
  validateRegion(source(def), issues);
  return issues;
}

/** Wrap a region as a source so the validator can name its file. */
function source(def: RegionDef): RegionSource {
  return { file: `content/maps/verdant_wilds/${def.id}.ts`, def };
}

describe("M5 map content — R-13.1 region list and order", () => {
  it("R-13.1: MAP_DEF.regionOrder is exactly the three region ids in Classic order", () => {
    expect(MAP_DEF.regionOrder).toEqual([
      "region_verdant_outer",
      "region_verdant_deep",
      "region_rootheart_sanctum",
    ]);
    // And the order is index order, 1..3 — the sequence R-11.5/R-9.1 step by.
    expect(MAP_DEF.regionOrder.map((id) => region(id).regionIndex)).toEqual([1, 2, 3]);
  });

  it("R-13.1: all three RegionDef records exist, keyed by their own id", () => {
    expect(VERDANT_REGIONS).toHaveLength(3);
    for (const id of VERDANT_REGION_ORDER) {
      expect(loadRegion(id)).toBeDefined();
      expect(region(id).id).toBe(id);
    }
    expect(MAP_DEF.regions.size).toBe(3);
  });

  it("R-13.1: the map starts in region 1 and its bounds contain every region", () => {
    expect(MAP_DEF.startRegionId).toBe("region_verdant_outer");
    for (const r of VERDANT_REGIONS) {
      expect(r.bounds.minX).toBeGreaterThanOrEqual(MAP_DEF.bounds.minX);
      expect(r.bounds.maxX).toBeLessThanOrEqual(MAP_DEF.bounds.maxX);
      expect(r.bounds.minZ).toBeGreaterThanOrEqual(MAP_DEF.bounds.minZ);
      expect(r.bounds.maxZ).toBeLessThanOrEqual(MAP_DEF.bounds.maxZ);
    }
  });

  it("R-13.1: requireRegion throws a named diagnostic for an unknown id", () => {
    const fake = { ...MAP_DEF, regions: new Map() };
    expect(() => requireRegion("region_verdant_outer", fake)).toThrow(/violates R-13\.1/);
    // The positive direction: the real map resolves all three.
    expect(requireRegion("region_verdant_deep").id).toBe("region_verdant_deep");
  });
});

describe("M5 region content — 07 §7.1–7.3 authored composition", () => {
  it("07 §7.1/§7.2/§7.3: each region has the authored kind R-1.5 fixes", () => {
    expect(region("region_verdant_outer").kind).toBe("wave");
    expect(region("region_verdant_deep").kind).toBe("wave_gate");
    expect(region("region_rootheart_sanctum").kind).toBe("final_boss");
  });

  it("07 §4.5/§5.6: platform, ramp, blocking and step counts are the authored ones", () => {
    const expected = [
      { id: "region_verdant_outer", platforms: 3, ramps: 3, blocking: 14, step: 8 },
      { id: "region_verdant_deep", platforms: 4, ramps: 4, blocking: 18, step: 10 },
      { id: "region_rootheart_sanctum", platforms: 2, ramps: 2, blocking: 8, step: 4 },
    ] as const;

    for (const row of expected) {
      const r = region(row.id);
      const platforms = r.elevation.filter((p) => !p.isRamp).length;
      const ramps = r.elevation.filter((p) => p.isRamp).length;
      // 07 §5.1's classifier, applied the same way the validator does.
      const blocking = r.obstacles.filter((o) => o.aabb.maxY - o.aabb.minY > 0.4).length;
      const step = r.obstacles.filter((o) => o.aabb.maxY - o.aabb.minY <= 0.4).length;
      expect({ platforms, ramps, blocking, step }, `${row.id} composition (07 §4.5/§5.6)`).toEqual({
        platforms: row.platforms,
        ramps: row.ramps,
        blocking: row.blocking,
        step: row.step,
      });
    }
  });

  it("R-2.3: each region's footprint is the arena extent its index selects", () => {
    // R-2.3: ARENA_EXTENT_MAIN = 140x140 for regions 1-2, ARENA_EXTENT_BOSS = 90x90 for region 3.
    // Derived from the rulebook's extents rather than re-typed halves, so the
    // test cannot drift from R-2.3's numbers.
    const expectHalf = new Map<string, number>([
      ["region_verdant_outer", 140 / 2],
      ["region_verdant_deep", 140 / 2],
      ["region_rootheart_sanctum", 90 / 2],
    ]);
    for (const r of VERDANT_REGIONS) {
      const half = expectHalf.get(r.id);
      expect(half, `${r.id} must have an R-2.3 extent`).toBeDefined();
      expect(r.bounds, `${r.id} bounds`).toEqual({
        minX: -(half as number),
        maxX: half as number,
        minZ: -(half as number),
        maxZ: half as number,
      });
    }
  });

  it("R-13.8: region 1 has no hazard; region 2 has 5 lava; region 3 has 6 spikes", () => {
    expect(region("region_verdant_outer").hazards).toHaveLength(0);
    const deep = region("region_verdant_deep").hazards;
    const sanctum = region("region_rootheart_sanctum").hazards;
    expect(deep).toHaveLength(5);
    expect(sanctum).toHaveLength(6);
    expect(deep.every((h) => h.kind === "lava")).toBe(true);
    expect(sanctum.every((h) => h.kind === "spikes")).toBe(true);
  });

  it("R-1.4: region 3 is terminal and authors no portal; the wave regions author exactly one", () => {
    expect(region("region_rootheart_sanctum").portalAnchors).toHaveLength(0);
    expect(region("region_verdant_outer").portalAnchors).toHaveLength(1);
    expect(region("region_verdant_deep").portalAnchors).toHaveLength(1);
  });

  it("R-13.6: the final arena carries the rulebook trigger radius", () => {
    const arena = region("region_rootheart_sanctum").bossArena;
    expect(arena).toBeDefined();
    // BOSS_TRIGGER_RADIUS_M = 25.0 (R-13.6), read from its L1 declaration site.
    expect(arena!.triggerRadiusM).toBe(25.0);
    // R-12.8 / 07 §7.3: the final boss may raise bossRift adds.
    expect(arena!.addsAllowed).toBe(true);
  });
});

describe("M5 region content — R-13.4 the portal clearance floor (07 §9.2, load-time)", () => {
  it("R-13.4: every shipped portal anchor clears every spawn anchor (positive direction)", () => {
    for (const r of VERDANT_REGIONS) {
      for (const portal of r.portalAnchors) {
        for (const spawn of r.spawnAnchors) {
          const dx = portal.x - spawn.x;
          const dz = portal.z - spawn.z;
          const distance = Math.sqrt(dx * dx + dz * dz);
          expect(
            distance,
            `${r.id}: portal (${portal.x},${portal.z}) vs anchor (${spawn.x},${spawn.z})`,
          ).toBeGreaterThanOrEqual(10.0);
        }
      }
    }
  });

  it("R-13.4: the shipped catalogue validates with ZERO issues (positive direction)", () => {
    // The control for the negative tests below: if the real content did not pass,
    // a failing mutant would prove nothing.
    expect(validateMapAndRegions(MAP_DEF, REGION_SOURCES)).toEqual([]);
  });

  it("R-13.4: moving a portal anchor onto a spawn anchor FAILS, naming file+field+rule (negative direction)", () => {
    const deep = region("region_verdant_deep");
    const anchor = deep.spawnAnchors[0]!;
    // Mutate a REAL shipped record so the mutant cannot drift from the real shape.
    const bad: RegionDef = { ...deep, portalAnchors: [{ x: anchor.x, y: anchor.y, z: anchor.z }] };

    const issues = issuesFor(bad);

    expect(issues.length).toBeGreaterThan(0);
    const clearance = issues.filter((i) => i.ruleId === "R-13.4");
    expect(clearance.length).toBeGreaterThan(0);

    const issue = clearance[0]!;
    // AGENTS.md §4: the failure names the CONTENT FILE…
    expect(issue.file).toContain("region_verdant_deep");
    // …the FIELD…
    expect(issue.field).toBe("region_verdant_deep.portalAnchors[0]");
    // …and the RULE ID it violates.
    expect(issue.ruleId).toBe("R-13.4");
    // And the message names the offending distance and the rule's floor.
    expect(issue.message).toMatch(/below PORTAL_MIN_ENEMY_CLEAR_M \(10m\)/);
  });

  it("R-13.4: an anchor just BELOW the floor fails; one just ABOVE it passes (boundary, both directions)", () => {
    const deep = region("region_verdant_deep");
    const anchor = deep.spawnAnchors[0]!;

    // 9.999 m away — below PORTAL_MIN_ENEMY_CLEAR_M (10.0).
    const tooClose: RegionDef = {
      ...deep,
      portalAnchors: [{ x: anchor.x + 9.999, y: 0, z: anchor.z }],
      // Keep the anchor inside bounds so only R-13.4 can fire.
    };
    const closeIssues = issuesFor(tooClose).filter((i) => i.ruleId === "R-13.4");
    expect(closeIssues.length, "9.999m must violate R-13.4").toBeGreaterThan(0);

    // 10.001 m away — above the floor, so R-13.4's clearance clause must NOT fire.
    const farEnough: RegionDef = {
      ...deep,
      portalAnchors: [{ x: anchor.x + 10.001, y: 0, z: anchor.z }],
    };
    const farIssues = issuesFor(farEnough).filter(
      (i) => i.ruleId === "R-13.4" && i.message.includes("PORTAL_MIN_ENEMY_CLEAR_M"),
    );
    expect(farIssues, "10.001m must satisfy the clearance floor").toEqual([]);
  });

  it("R-13.4: a portal anchor outside bounds FAILS (negative direction)", () => {
    const outer = region("region_verdant_outer");
    const bad: RegionDef = { ...outer, portalAnchors: [{ x: 200, y: 0, z: 0 }] };
    const issues = issuesFor(bad).filter((i) => i.ruleId === "R-13.4");
    expect(issues.length).toBeGreaterThan(0);
    expect(issues[0]!.message).toMatch(/outside the region bounds/);
  });
});

describe("M5 region content — R-1.4 / R-13.8 / R-2.5 negative directions", () => {
  it("R-1.4: authoring a portal on region 3 FAILS; the shipped empty list passes", () => {
    const sanctum = region("region_rootheart_sanctum");
    // The real record passes.
    expect(issuesFor(sanctum).filter((i) => i.ruleId === "R-1.4")).toEqual([]);

    const bad: RegionDef = { ...sanctum, portalAnchors: [{ x: 0, y: 0, z: 0 }] };
    const issues = issuesFor(bad).filter((i) => i.ruleId === "R-1.4");
    expect(issues).toHaveLength(1);
    expect(issues[0]!.field).toBe("region_rootheart_sanctum.portalAnchors");
    expect(issues[0]!.message).toMatch(/R-1\.4 makes region 3 the final region/);
  });

  it("R-13.8: the wrong hazard kind in a region FAILS; the shipped kind passes", () => {
    const deep = region("region_verdant_deep");
    const spikes = region("region_rootheart_sanctum").hazards[0]!;
    const bad: RegionDef = { ...deep, hazards: [spikes] };

    const issues = issuesFor(bad).filter((i) => i.ruleId === "R-13.8");
    expect(issues.length).toBeGreaterThan(0);
    // Both the count and the kind are wrong, and both are reported.
    expect(issues.some((i) => i.message.includes("gives region 2"))).toBe(true);
    // The shipped set produces no R-13.8 issue.
    expect(issuesFor(deep).filter((i) => i.ruleId === "R-13.8")).toEqual([]);
  });

  it("R-2.5: a step obstacle flagged as blocking FAILS; a correctly flagged one passes", () => {
    const outer = region("region_verdant_outer");
    const step = outer.obstacles.find((o) => o.aabb.maxY - o.aabb.minY <= 0.4)!;
    const bad: RegionDef = {
      ...outer,
      obstacles: outer.obstacles.map((o) =>
        o.id === step.id ? { ...o, blocksMovement: true } : o,
      ),
    };

    const issues = issuesFor(bad).filter((i) => i.ruleId === "R-2.5");
    expect(issues.some((i) => i.field.includes("blocksMovement"))).toBe(true);

    // The shipped record passes the same check.
    expect(issuesFor(outer).filter((i) => i.ruleId === "R-2.5")).toEqual([]);
  });

  it("R-2.5: a platform above MAX_ELEVATION_M FAILS; the authored tops pass", () => {
    const outer = region("region_verdant_outer");
    const plat = outer.elevation[0]!;
    const bad: RegionDef = {
      ...outer,
      elevation: [{ ...plat, aabb: { ...plat.aabb, maxY: 99 } }],
    };
    const issues = issuesFor(bad).filter((i) => i.ruleId === "R-2.5");
    expect(issues.some((i) => i.message.includes("MAX_ELEVATION_M"))).toBe(true);
    expect(issuesFor(outer).filter((i) => i.ruleId === "R-2.5")).toEqual([]);
  });

  it("R-2.4: an obstacle outside bounds FAILS; the shipped geometry passes", () => {
    const outer = region("region_verdant_outer");
    const rock = outer.obstacles[0]!;
    const bad: RegionDef = {
      ...outer,
      obstacles: [
        { ...rock, aabb: { ...rock.aabb, minX: -999, maxX: -900 } },
        ...outer.obstacles.slice(1),
      ],
    };
    const issues = issuesFor(bad).filter((i) => i.ruleId === "R-2.4");
    expect(issues.some((i) => i.message.includes("outside the region bounds"))).toBe(true);
    expect(issuesFor(outer).filter((i) => i.ruleId === "R-2.4")).toEqual([]);
  });

  it("R-13.8: a hazard authored for another map FAILS; the shipped mapId passes", () => {
    const deep = region("region_verdant_deep");
    const bad: RegionDef = {
      ...deep,
      hazards: deep.hazards.map((h) => ({ ...h, mapId: "map_somewhere_else" })),
    };
    const issues = issuesFor(bad).filter((i) => i.ruleId === "R-13.8");
    expect(issues.length).toBeGreaterThan(0);
    expect(issues[0]!.message).toMatch(/mapId is "map_somewhere_else"/);
  });

  it("R-13.1: a wrong regionOrder position FAILS; the shipped order passes", () => {
    // Swap regions 1 and 2 in the order — R-13.1 fixes the classic sequence.
    const swapped = {
      ...MAP_DEF,
      regionOrder: [
        "region_verdant_deep",
        "region_verdant_outer",
        "region_rootheart_sanctum",
      ] as typeof MAP_DEF.regionOrder,
    };
    const issues = validateMapAndRegions(swapped, REGION_SOURCES).filter(
      (i) => i.ruleId === "R-13.1" && i.field.startsWith("regionOrder"),
    );
    expect(issues.length).toBeGreaterThan(0);
    expect(issues[0]!.file).toBe("content/maps/verdant_wilds/map.ts");
    expect(validateMapAndRegions(MAP_DEF, REGION_SOURCES)).toEqual([]);
  });

  it("R-13.1: an orphan region (authored but not in regionOrder) FAILS", () => {
    const trimmed = { ...MAP_DEF, regionOrder: MAP_DEF.regionOrder.slice(0, 2) };
    const issues = validateMapAndRegions(trimmed, REGION_SOURCES);
    expect(issues.some((i) => i.message.includes("absent from the map's regionOrder"))).toBe(true);
  });
});
