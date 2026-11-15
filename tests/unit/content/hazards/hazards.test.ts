/**
 * The M5 hazard content tests (`07` §6, `R-2.6`, `R-13.8`). L1.
 *
 * **What these protect.** `R-2.6` fixes the two MVP hazards' elements and tick
 * numbers; `R-13.8` fixes the region-to-hazard mapping (5 `lava`, 6 `spikes`);
 * `07` §6.2 makes both persistent with no windup; `07` §6.3 makes both damage
 * both factions. `content/hazards/validate.ts` exists to hold those, and these
 * tests exercise it **in both directions** (`AGENTS.md` §6): the shipped records
 * pass with zero issues, and a mutated record fails with a diagnostic that names
 * file, field and rule (`AGENTS.md` §4, acceptance criterion 3).
 */

import { describe, expect, it } from "vitest";
import { requireRegion, type VerdantRegionId } from "@/content/maps/verdant_wilds";
import { PLAYER_CAPSULE_RADIUS_M } from "@/content/player";
import {
  HAZARD_DEFS,
  HAZARD_KINDS,
  HAZARD_SOURCES,
  LAVA_PATCHES,
  PORTAL_ACTIVATION_RADIUS_M,
  SPIKE_CLUSTERS,
  assertValidHazardCatalog,
  hazardDefsById,
  validateHazard,
  validateHazardCatalog,
  type HazardDef,
  type HazardSource,
} from "@/content/hazards";

/** Wrap a hazard so the validator can name its file. */
function source(def: HazardDef): HazardSource {
  return { file: "content/hazards/lava-patch.ts", def };
}

/** Run the per-record validator and return what it accumulated. */
function issuesFor(def: HazardDef): ReturnType<typeof validateHazardCatalog> {
  const issues: ReturnType<typeof validateHazardCatalog> = [];
  validateHazard(source(def), issues);
  return issues;
}

describe("M5 hazards — R-2.6 the MVP hazard roster", () => {
  it("R-2.6: HAZARD_KINDS is exactly the two MVP kinds", () => {
    expect(HAZARD_KINDS).toEqual(["lava", "spikes"]);
  });

  it("R-2.6: the catalogue is R-13.8's eleven records — 5 lava and 6 spikes", () => {
    expect(HAZARD_DEFS).toHaveLength(11);
    expect(LAVA_PATCHES).toHaveLength(5);
    expect(SPIKE_CLUSTERS).toHaveLength(6);
    expect(LAVA_PATCHES.every((h) => h.kind === "lava")).toBe(true);
    expect(SPIKE_CLUSTERS.every((h) => h.kind === "spikes")).toBe(true);
  });

  it("R-2.6: lava is Fire/8-per-tick and spikes is Physical/12-per-tick, at 0.5s", () => {
    for (const lava of LAVA_PATCHES) {
      expect(lava.element, `${lava.id} element`).toBe("Fire");
      expect(lava.tickDamage, `${lava.id} tickDamage`).toBe(8);
      expect(lava.tickIntervalS, `${lava.id} tickIntervalS`).toBe(0.5);
    }
    for (const spike of SPIKE_CLUSTERS) {
      expect(spike.element, `${spike.id} element`).toBe("Physical");
      expect(spike.tickDamage, `${spike.id} tickDamage`).toBe(12);
      expect(spike.tickIntervalS, `${spike.id} tickIntervalS`).toBe(0.5);
    }
  });

  it("07 §6.3/§6.2: every MVP hazard affects both factions and has no windup", () => {
    for (const hazard of HAZARD_DEFS) {
      expect(hazard.appliesTo, `${hazard.id} appliesTo`).toBe("both");
      expect(hazard.telegraph.windupS, `${hazard.id} windupS`).toBe(0);
    }
  });

  it("R-16.4: ids are unique, and hazardDefsById keys by the record's own id", () => {
    const ids = HAZARD_DEFS.map((h) => h.id);
    expect(new Set(ids).size).toBe(ids.length);
    const byId = hazardDefsById();
    for (const hazard of HAZARD_DEFS) {
      expect(byId.get(hazard.id)).toBe(hazard);
    }
  });

  it("R-2.7: every hazard AABB is a real, non-degenerate volume", () => {
    for (const hazard of HAZARD_DEFS) {
      const a = hazard.aabb;
      expect(a.minX, `${hazard.id} minX<maxX`).toBeLessThan(a.maxX);
      expect(a.minY, `${hazard.id} minY<maxY`).toBeLessThan(a.maxY);
      expect(a.minZ, `${hazard.id} minZ<maxZ`).toBeLessThan(a.maxZ);
    }
  });
});

describe("M5 hazards — the load-time validator, both directions", () => {
  it("the shipped catalogue validates with ZERO issues (positive direction)", () => {
    // The control for every negative test below.
    expect(validateHazardCatalog(HAZARD_SOURCES)).toEqual([]);
    expect(() => assertValidHazardCatalog(HAZARD_SOURCES)).not.toThrow();
  });

  it("R-2.6: a lava patch authored with the WRONG element FAILS, naming file+field+rule", () => {
    const lava = LAVA_PATCHES[0]!;
    const bad: HazardDef = { ...lava, element: "Physical" };

    const issues = issuesFor(bad);
    expect(issues.length).toBeGreaterThan(0);
    const issue = issues.find((i) => i.field.endsWith("element"))!;
    expect(issue).toBeDefined();
    // AGENTS.md §4 / acceptance criterion 3: file + field + rule ID, all asserted.
    expect(issue.file).toBe("content/hazards/lava-patch.ts");
    expect(issue.field).toBe("hazard_lava_patch_1.element");
    expect(issue.ruleId).toBe("R-2.6");
    expect(issue.message).toMatch(/R-2\.6 fixes lava as Fire/);
  });

  it("R-2.6: a per-record tickDamage override FAILS; the imported value passes", () => {
    const spike = SPIKE_CLUSTERS[0]!;
    // The shipped record carries the imported value and passes.
    expect(issuesFor(spike)).toEqual([]);

    const bad: HazardDef = { ...spike, tickDamage: 999 };
    const issues = issuesFor(bad);
    const issue = issues.find((i) => i.field.endsWith("tickDamage"))!;
    expect(issue.ruleId).toBe("R-2.6");
    expect(issue.message).toMatch(/R-2\.6 fixes spikes's tick damage at 12/);
  });

  it("R-2.6: an unknown hazard kind FAILS and short-circuits (negative direction)", () => {
    const lava = LAVA_PATCHES[0]!;
    // A kind outside HAZARD_KINDS — the union is the authoritative roster.
    const bad = { ...lava, kind: "quicksand" } as unknown as HazardDef;

    const issues = issuesFor(bad);
    expect(issues).toHaveLength(1);
    expect(issues[0]!.ruleId).toBe("R-2.6");
    expect(issues[0]!.message).toMatch(/not one of R-2\.6's MVP hazard kinds/);
  });

  it("07 §6.2: a non-zero windup on a persistent hazard FAILS; zero passes", () => {
    const lava = LAVA_PATCHES[0]!;
    expect(issuesFor(lava)).toEqual([]);

    const bad: HazardDef = { ...lava, telegraph: { ...lava.telegraph, windupS: 1.0 } };
    const issue = issuesFor(bad).find((i) => i.field.endsWith("telegraph.windupS"))!;
    expect(issue.ruleId).toBe("R-2.6");
    expect(issue.message).toMatch(/persistent ground zones with no windup/);
  });

  it("R-2.6: a degenerate AABB FAILS; one-sided appliesTo FAILS", () => {
    const lava = LAVA_PATCHES[0]!;

    const degenerate: HazardDef = {
      ...lava,
      aabb: { ...lava.aabb, minX: lava.aabb.maxX },
    };
    expect(issuesFor(degenerate).some((i) => i.message.includes("degenerate"))).toBe(true);

    const oneSided: HazardDef = { ...lava, appliesTo: "player" };
    const issue = issuesFor(oneSided).find((i) => i.field.endsWith("appliesTo"))!;
    expect(issue.ruleId).toBe("R-2.6");
  });

  it("R-13.8: dropping a lava patch from the catalogue FAILS the count check", () => {
    // Four lava patches instead of five — a set-level defect no per-record check
    // can see, which is why the catalogue pass exists.
    const short = HAZARD_SOURCES.filter((s) => s.def.id !== LAVA_PATCHES[0]!.id);
    const issues = validateHazardCatalog(short);
    const countIssue = issues.find((i) => i.field.includes("HAZARD_DEFS"))!;
    expect(countIssue).toBeDefined();
    expect(countIssue.ruleId).toBe("R-13.8");
    expect(countIssue.message).toMatch(
      /declares 4 "lava" record\(s\), but R-13\.8's region-to-hazard mapping places exactly 5/,
    );
  });

  it("R-16.4: a duplicate hazard id FAILS the catalogue check", () => {
    const dup: HazardSource[] = [...HAZARD_SOURCES, HAZARD_SOURCES[0]!];
    const issues = validateHazardCatalog(dup);
    expect(issues.some((i) => i.ruleId === "R-16.4" && i.message.includes("share the id"))).toBe(
      true,
    );
  });

  it("assertValidHazardCatalog throws a diagnostic naming file, field and rule", () => {
    const bad = LAVA_PATCHES[0]!;
    const sources: HazardSource[] = [
      { file: "content/hazards/lava-patch.ts", def: { ...bad, element: "Shadow" } },
    ];
    expect(() => assertValidHazardCatalog(sources)).toThrow(/lava-patch\.ts/);
    expect(() => assertValidHazardCatalog(sources)).toThrow(/element/);
    expect(() => assertValidHazardCatalog(sources)).toThrow(/R-2\.6/);
  });
});

describe("M5 hazards — 07 §6.6 placement constraints", () => {
  it("07 §6.6: every lava patch is an 8x8 m to 14x14 m AABB", () => {
    for (const lava of LAVA_PATCHES) {
      const w = lava.aabb.maxX - lava.aabb.minX;
      const d = lava.aabb.maxZ - lava.aabb.minZ;
      expect(w, `${lava.id} width`).toBeGreaterThanOrEqual(8);
      expect(w, `${lava.id} width`).toBeLessThanOrEqual(14);
      expect(d, `${lava.id} depth`).toBeGreaterThanOrEqual(8);
      expect(d, `${lava.id} depth`).toBeLessThanOrEqual(14);
    }
  });

  it("07 §6.6: every lava patch is off the direct playerStart -> portalAnchor path", () => {
    // Read from region 2's record, so a moved anchor is checked where it stands.
    const deep = requireRegion("region_verdant_deep" as VerdantRegionId);
    const ax = deep.playerStart.x;
    const az = deep.playerStart.z;
    const portal = deep.portalAnchors[0]!;
    const steps = 1000;
    for (const lava of LAVA_PATCHES) {
      // Nearest point of the patch's footprint to the segment, sampled along it.
      let nearest = Number.POSITIVE_INFINITY;
      for (let i = 0; i <= steps; i += 1) {
        const x = ax + ((portal.x - ax) * i) / steps;
        const z = az + ((portal.z - az) * i) / steps;
        const dx = Math.max(lava.aabb.minX - x, 0, x - lava.aabb.maxX);
        const dz = Math.max(lava.aabb.minZ - z, 0, z - lava.aabb.maxZ);
        nearest = Math.min(nearest, Math.sqrt(dx * dx + dz * dz));
      }
      // Off the path with room to spare: the player's capsule (`R-2.7`) charging
      // anywhere inside the portal's activation radius (`R-1.9`) stays off the lava.
      expect(nearest, `${lava.id} clearance from the direct path`).toBeGreaterThanOrEqual(
        PORTAL_ACTIVATION_RADIUS_M + PLAYER_CAPSULE_RADIUS_M,
      );
    }
  });

  it("07 §6.6: the six spike clusters ring the centre on a 24 m circle with six lanes", () => {
    const centres = SPIKE_CLUSTERS.map((s) => ({
      x: (s.aabb.minX + s.aabb.maxX) / 2,
      z: (s.aabb.minZ + s.aabb.maxZ) / 2,
    }));
    for (const c of centres) {
      const r = Math.sqrt(c.x * c.x + c.z * c.z);
      expect(r).toBeCloseTo(24, 2);
    }
    // Every cluster is 6x6 m.
    for (const spike of SPIKE_CLUSTERS) {
      expect(spike.aabb.maxX - spike.aabb.minX).toBeCloseTo(6, 6);
      expect(spike.aabb.maxZ - spike.aabb.minZ).toBeCloseTo(6, 6);
    }
    // Six evenly spaced lanes: no two neighbouring clusters are close enough to
    // close a lane off (the chord between 60 deg-spaced points is ~24 m).
    for (let i = 0; i < centres.length; i += 1) {
      for (let j = i + 1; j < centres.length; j += 1) {
        const dx = centres[i]!.x - centres[j]!.x;
        const dz = centres[i]!.z - centres[j]!.z;
        expect(Math.sqrt(dx * dx + dz * dz), `clusters ${i},${j} spacing`).toBeGreaterThan(20);
      }
    }
  });

  it("R-13.8: each hazard sits inside the arena its region owns", () => {
    // Region 2 is ARENA_EXTENT_MAIN (140x140), region 3 is ARENA_EXTENT_BOSS (90x90).
    for (const lava of LAVA_PATCHES) {
      expect(Math.abs(lava.aabb.minX)).toBeLessThanOrEqual(70);
      expect(Math.abs(lava.aabb.maxX)).toBeLessThanOrEqual(70);
      expect(Math.abs(lava.aabb.minZ)).toBeLessThanOrEqual(70);
      expect(Math.abs(lava.aabb.maxZ)).toBeLessThanOrEqual(70);
    }
    for (const spike of SPIKE_CLUSTERS) {
      expect(Math.abs(spike.aabb.minX)).toBeLessThanOrEqual(45);
      expect(Math.abs(spike.aabb.maxX)).toBeLessThanOrEqual(45);
      expect(Math.abs(spike.aabb.minZ)).toBeLessThanOrEqual(45);
      expect(Math.abs(spike.aabb.maxZ)).toBeLessThanOrEqual(45);
    }
  });
});
