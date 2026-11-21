import { describe, expect, it } from "vitest";
import { MESH_KIND } from "@/core/contracts";
import { PROJECTILE_PROBE_RADIUS_M } from "@/sim/combat";
import { ORB_RADIUS_M } from "@/sim/progression";
import type { ModelPart, ModelRecipe, ModelVec3 } from "@/render/models/types";
import {
  OBJECT_RECIPES,
  PORTAL_RECIPE,
  PROP_RECIPES,
  type UnlanedRecipe,
} from "@/render/models/recipes/objects";
import { PICKUP_DIAMETER_M, PROJECTILE_DIAMETER_M } from "@/render/models/recipes/objects/dims";
import { OBJ_PORTAL_HEIGHT_M, OBJ_PORTAL_RADIUS_M } from "@/render/models/recipes/objects/portal";

/**
 * Projectiles, pickups, the portal and props (`16` §12.4) against `09` §11.3's class
 * rows and `09` §3.4. Every number is computed from recipe data.
 */

/** `09` §11.3 LOD0 maxima. */
const BUDGET = { projectile: 300, pickup: 150, prop: 1500, portal: 3000 } as const;

function triangles(part: ModelPart): number {
  const s = part.segments ?? 8;
  switch (part.shape) {
    case "sphere":
    case "capsule":
      return s * (2 * s - 2); // upper bound: as many height rings as radial segments
    case "box":
      return 12;
    case "cylinder":
    case "cone":
      return 4 * s;
    case "torus":
      return 4 * s * s;
    case "octahedron":
    case "wedge":
      return 8;
    case "icosahedron":
      return 20;
  }
}

function total(recipe: UnlanedRecipe): number {
  return recipe.parts.reduce((n, p) => n + triangles(p), 0);
}

/** Half extents of a part's rotated bounding box (Euler XYZ, degrees). */
function halfExtents(part: ModelPart): ModelVec3 {
  const r = (part.rotationDeg ?? [0, 0, 0]).map((d) => (d * Math.PI) / 180);
  const [cx, sx, cy, sy, cz, sz] = [
    Math.cos(r[0]!),
    Math.sin(r[0]!),
    Math.cos(r[1]!),
    Math.sin(r[1]!),
    Math.cos(r[2]!),
    Math.sin(r[2]!),
  ];
  const m = [
    [cy * cz, -cy * sz, sy],
    [cx * sz + sx * sy * cz, cx * cz - sx * sy * sz, -sx * cy],
    [sx * sz - cx * sy * cz, sx * cz + cx * sy * sz, cx * cy],
  ];
  const h = part.size.map((v) => v / 2);
  return [0, 1, 2].map((i) =>
    [0, 1, 2].reduce((acc, j) => acc + Math.abs(m[i]![j]!) * h[j]!, 0),
  ) as unknown as ModelVec3;
}

function bounds(recipe: UnlanedRecipe): { min: number[]; max: number[] } {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const p of recipe.parts) {
    const h = halfExtents(p);
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i]!, p.offset[i]! - h[i]!);
      max[i] = Math.max(max[i]!, p.offset[i]! + h[i]!);
    }
  }
  return { min, max };
}

function extent(recipe: UnlanedRecipe, axis: 0 | 1 | 2): number {
  const b = bounds(recipe);
  return b.max[axis]! - b.min[axis]!;
}

function centre(recipe: UnlanedRecipe, axis: 0 | 1 | 2): number {
  const b = bounds(recipe);
  return (b.min[axis]! + b.max[axis]!) / 2;
}

function byId(id: string): ModelRecipe {
  const found = OBJECT_RECIPES.find((r) => r.id === id);
  if (found === undefined) throw new Error(`no recipe ${id}`);
  return found;
}

const ALL: readonly UnlanedRecipe[] = [...OBJECT_RECIPES, ...PROP_RECIPES, PORTAL_RECIPE];

describe("object recipes (16 §12.4)", () => {
  it("R-2.7 and R-9.2: the diameters equal the sim's probe and orb radii", () => {
    expect(PROJECTILE_DIAMETER_M).toBeCloseTo(2 * PROJECTILE_PROBE_RADIUS_M, 12);
    expect(PICKUP_DIAMETER_M).toBeCloseTo(2 * ORB_RADIUS_M, 12);
  });

  it("16 §12.1: the lane-bound recipes take their lanes, one each", () => {
    expect(OBJECT_RECIPES.map((r) => [r.id, r.meshKind])).toEqual([
      ["bolt_friendly", MESH_KIND.UNSPECIFIED_OR_PROJECTILE],
      ["bolt_hostile", MESH_KIND.PROJECTILE_HOSTILE],
      ["xp_orb", MESH_KIND.XP_ORB],
      ["heal_globe", MESH_KIND.HEAL_GLOBE],
      ["loot_gear_common", MESH_KIND.LOOT_GEAR_COMMON],
      ["loot_gear_rare", MESH_KIND.LOOT_GEAR_RARE],
      ["loot_gear_epic", MESH_KIND.LOOT_GEAR_EPIC],
      ["loot_gear_ultimate", MESH_KIND.LOOT_GEAR_ULTIMATE],
      ["loot_ember_shard", MESH_KIND.LOOT_EMBER_SHARD],
      ["loot_aether_core", MESH_KIND.LOOT_AETHER_CORE],
      ["gold_coin", MESH_KIND.GOLD_COIN],
      ["gold_pouch", MESH_KIND.GOLD_POUCH],
      ["gold_heap", MESH_KIND.GOLD_HEAP],
      ["loot_lodestone", MESH_KIND.LOOT_LODESTONE],
      ["loot_mending_sigil", MESH_KIND.LOOT_MENDING_SIGIL],
    ]);
  });

  it("every object has a unique id and uses palette tokens, never hex", () => {
    expect(new Set(ALL.map((r) => r.id)).size).toBe(ALL.length);
    for (const r of ALL) for (const p of r.parts) expect(p.color.startsWith("#")).toBe(false);
  });

  describe.each(["bolt_friendly", "bolt_hostile"])("projectile %s", (id) => {
    const r = byId(id);
    it("09 §11.3: within the Projectile row", () => {
      expect(total(r)).toBeGreaterThan(0);
      expect(total(r)).toBeLessThanOrEqual(BUDGET.projectile);
    });
    it("09 §3.4: covers the probe sphere on every axis it must", () => {
      const d = 2 * PROJECTILE_PROBE_RADIUS_M;
      expect(extent(r, 0)).toBeGreaterThanOrEqual(d);
      expect(extent(r, 1)).toBeGreaterThanOrEqual(d);
      expect(extent(r, 2)).toBeGreaterThanOrEqual(d);
    });
    it("16 §5.1: the pivot is the centre, and the model is unlit with no outline", () => {
      expect(Math.abs(centre(r, 0))).toBeLessThan(1e-9);
      expect(Math.abs(centre(r, 1))).toBeLessThan(1e-9);
      expect(r.outline).toBe("none");
    });
  });

  it("09 §10.11: a friendly bolt trails toward -Z; a hostile one is warning over a pale core", () => {
    const friendly = byId("bolt_friendly");
    const b = bounds(friendly);
    expect(-b.min[2]!).toBeGreaterThan(b.max[2]! * 2);
    const hostile = byId("bolt_hostile");
    expect(hostile.parts.map((p) => p.color)).toEqual(["physical", "warning"]);
    expect(friendly.parts[0]?.color).toBe("physical");
  });

  describe.each(["xp_orb", "heal_globe"])("pickup %s", (id) => {
    const r = byId(id);
    it("09 §11.3: within the XP orb / heal globe row", () => {
      expect(total(r)).toBeGreaterThan(0);
      expect(total(r)).toBeLessThanOrEqual(BUDGET.pickup);
    });
    it("09 §3.4: covers the orb collider on every axis", () => {
      for (const axis of [0, 1, 2] as const) {
        expect(extent(r, axis)).toBeGreaterThanOrEqual(2 * ORB_RADIUS_M);
      }
    });
    it("16 §5.1: the pivot is the centre, with no outline", () => {
      expect(Math.abs(centre(r, 0))).toBeLessThan(1e-9);
      expect(Math.abs(centre(r, 1))).toBeLessThan(1e-9);
      expect(r.outline).toBe("none");
    });
  });

  it("16 §12.4: the heal globe's plus sign faces +Z; the gem uses the xp token over a pale core", () => {
    const heal = byId("heal_globe");
    expect(bounds(heal).max[2]!).toBeGreaterThan(-bounds(heal).min[2]!);
    expect(heal.parts[0]?.color).toBe("orb_heal");
    expect(heal.parts.slice(1).every((p) => p.color === "flower_white")).toBe(true);
    const xp = byId("xp_orb");
    expect(xp.parts.map((p) => [p.shape, p.color])).toEqual([
      ["octahedron", "orb_xp"],
      ["icosahedron", "physical"],
    ]);
  });

  describe("portal", () => {
    it("09 §11.3: within the Portal row", () => {
      expect(total(PORTAL_RECIPE)).toBeLessThanOrEqual(BUDGET.portal);
    });
    it("09 §3.4: the lateral extent covers the ring and the height reaches OBJ_PORTAL_HEIGHT_M", () => {
      expect(extent(PORTAL_RECIPE, 0)).toBeGreaterThanOrEqual(2 * OBJ_PORTAL_RADIUS_M);
      expect(extent(PORTAL_RECIPE, 2)).toBeGreaterThanOrEqual(2 * OBJ_PORTAL_RADIUS_M);
      expect(bounds(PORTAL_RECIPE).max[1]!).toBeGreaterThanOrEqual(OBJ_PORTAL_HEIGHT_M - 1e-9);
    });
    it("09 §11.3: the pivot is the ground centre", () => {
      expect(bounds(PORTAL_RECIPE).min[1]!).toBeGreaterThanOrEqual(-0.01);
      expect(bounds(PORTAL_RECIPE).min[1]!).toBeLessThanOrEqual(0.02);
      expect(Math.abs(centre(PORTAL_RECIPE, 0))).toBeLessThan(1e-9);
      expect(Math.abs(centre(PORTAL_RECIPE, 2))).toBeLessThan(1e-9);
    });
    it("16 §12.4: the ring stands in the XY plane, so its face looks along +Z", () => {
      const ring = PORTAL_RECIPE.parts.find((p) => p.shape === "torus");
      expect(ring).toBeDefined();
      expect(ring!.size[0]).toBe(ring!.size[1]);
      expect(ring!.size[2]).toBeLessThan(ring!.size[0] / 4);
      const tokens = PORTAL_RECIPE.parts.map((p) => p.color);
      expect(tokens).toEqual(
        expect.arrayContaining(["sanctum_light", "stone", "sanctum_mid", "sky_horizon"]),
      );
      expect(PORTAL_RECIPE.parts.filter((p) => p.shape === "octahedron")).toHaveLength(2);
      expect(PORTAL_RECIPE.outline).toBe("unit");
    });
  });

  describe.each(PROP_RECIPES.map((r) => [r.id, r] as const))("prop %s", (id, recipe) => {
    it("09 §11.3: within the Prop row", () => {
      expect(total(recipe)).toBeGreaterThan(0);
      expect(total(recipe)).toBeLessThanOrEqual(BUDGET.prop);
    });
    it("07 §2.2: fits the unit decoration slot, the base on the ground", () => {
      expect(extent(recipe, 0)).toBeLessThanOrEqual(1.0 + 1e-9);
      expect(extent(recipe, 2)).toBeLessThanOrEqual(1.0 + 1e-9);
      expect(extent(recipe, 1)).toBeLessThanOrEqual(1.1);
      expect(bounds(recipe).min[1]!).toBeGreaterThanOrEqual(-0.01);
      expect(bounds(recipe).min[1]!).toBeLessThanOrEqual(0.03);
      expect(Math.abs(centre(recipe, 0))).toBeLessThan(0.1);
      expect(Math.abs(centre(recipe, 2))).toBeLessThan(0.1);
    });
    it("09 §10.9: tufts and flowers are not outlined, every other prop is", () => {
      const plain = id === "grass_tuft" || id.startsWith("flower_");
      expect(recipe.outline).toBe(plain ? "none" : "unit");
    });
  });

  it("16 §12.4: each prop kind carries its named part counts and tokens", () => {
    const get = (id: string): UnlanedRecipe => PROP_RECIPES.find((r) => r.id === id)!;
    expect(get("tree_round").parts.map((p) => [p.shape, p.color])).toEqual([
      ["cylinder", "bark"],
      ["sphere", "leaf_light"],
      ["sphere", "leaf_dark"],
    ]);
    expect(get("rock").parts.map((p) => [p.shape, p.color])).toEqual([["icosahedron", "stone"]]);
    expect(get("bush").parts).toHaveLength(3);
    expect(get("crystal_cluster").parts.every((p) => p.shape === "octahedron")).toBe(true);
    expect(get("crystal_cluster").parts).toHaveLength(3);
    expect(get("grass_tuft").parts).toHaveLength(3);
    expect(
      get("grass_tuft").parts.every((p) => p.shape === "wedge" && p.color === "grass_mid"),
    ).toBe(true);
    expect(
      ["flower_pink", "flower_gold", "flower_white"].map((id) => get(id).parts[0]?.color),
    ).toEqual(["flower_pink", "flower_gold", "flower_white"]);
  });
});
