import { describe, expect, it } from "vitest";
import {
  ANIM_PROFILES,
  ENEMY_INSTANCE_CAPACITY,
  MESH_KIND,
  MESH_KIND_COUNT,
  MESH_KIND_IDS,
  PLAYER_INSTANCE_CAPACITY,
  LOOT_INSTANCE_CAPACITY,
  POOL_ORB_CAPACITY,
  PROJECTILE_INSTANCE_CAPACITY,
  TINT_COUNT,
  TINT_PALETTE_LINEAR,
  TINT_PALETTE_SRGB,
  VISUALS,
  srgbToLinear,
  tintIndex,
  visualIndexForMeshKind,
  writeTintColor,
} from "@/render/scene";

/** 10 §8 R14 (presentation registry), 09 §11.11 rule 5 (fallback), 16 §12.1 (lanes). */
describe("mesh-kind registry — 10 §8 R14, 16 §12.1", () => {
  it("has a visual for every mesh kind the contract names, at the index equal to its lane", () => {
    const named = Object.values(MESH_KIND);
    expect(named).toHaveLength(26);
    expect(MESH_KIND_COUNT).toBe(named.length);
    expect(VISUALS).toHaveLength(named.length);
    for (const lane of named) {
      const visual = VISUALS[lane];
      expect(visual, `kind ${lane}`).toBeDefined();
      expect(visual!.meshKind).toBe(lane);
      expect(visual!.recipe.meshKind).toBe(lane);
    }
    expect([...MESH_KIND_IDS]).toEqual(named.slice().sort((a, b) => a - b));
  });

  it("gives every kind a unique id, a model height and a capacity from its class cap", () => {
    const ids = new Set<string>();
    const capacityByClass = {
      player: PLAYER_INSTANCE_CAPACITY,
      enemy: ENEMY_INSTANCE_CAPACITY,
      projectile: PROJECTILE_INSTANCE_CAPACITY,
      pickup: POOL_ORB_CAPACITY,
      loot: LOOT_INSTANCE_CAPACITY,
    } as const;
    for (const v of VISUALS) {
      ids.add(v.id);
      expect(v.heightM, v.id).toBeGreaterThan(0);
      expect(v.capacity, v.id).toBe(capacityByClass[v.cls]);
    }
    expect(ids.size).toBe(VISUALS.length);
  });

  it("classes the three creature lanes as players and the boss lanes as enemies", () => {
    for (const lane of [MESH_KIND.PLAYER, MESH_KIND.PLAYER_AQUAFIN, MESH_KIND.PLAYER_THORNBACK]) {
      expect(VISUALS[lane]!.cls).toBe("player");
    }
    for (const lane of [MESH_KIND.BOSS, MESH_KIND.BOSS_FINAL, MESH_KIND.ELITE_STORMSHELL]) {
      expect(VISUALS[lane]!.cls).toBe("enemy");
    }
  });

  it("lifts only the models centred on their pivot (projectiles and pickups)", () => {
    for (const lane of [
      MESH_KIND.UNSPECIFIED_OR_PROJECTILE,
      MESH_KIND.PROJECTILE_HOSTILE,
      MESH_KIND.XP_ORB,
      MESH_KIND.HEAL_GLOBE,
    ]) {
      expect(VISUALS[lane]!.liftM, VISUALS[lane]!.id).toBeGreaterThan(0);
    }
    for (const v of VISUALS) {
      if (v.cls === "player" || v.cls === "enemy") expect(v.liftM, v.id).toBe(0);
    }
  });

  it("draws a lane it does not define as kind 0 and a defined lane as itself", () => {
    for (const lane of MESH_KIND_IDS) expect(visualIndexForMeshKind(lane)).toBe(lane);
    for (const bad of [-1, 26, 999, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(visualIndexForMeshKind(bad), String(bad)).toBe(MESH_KIND.UNSPECIFIED_OR_PROJECTILE);
    }
  });

  it("derives one animation profile per lane from its recipe", () => {
    expect(ANIM_PROFILES).toHaveLength(VISUALS.length);
    VISUALS.forEach((v, i) => {
      expect(ANIM_PROFILES[i]!.bobHz).toBe(v.recipe.anim.bobHz);
      expect(ANIM_PROFILES[i]!.heightM).toBe(v.heightM);
    });
  });
});

describe("tint palette — 09 §10.9, 09 §10.3", () => {
  it("converts sRGB to linear light (IEC 61966-2-1 reference points)", () => {
    expect(srgbToLinear(0)).toBe(0);
    expect(srgbToLinear(1)).toBeCloseTo(1, 6);
    expect(srgbToLinear(0.5)).toBeCloseTo(0.2140411, 6);
    expect(srgbToLinear(0.04)).toBeCloseTo(0.04 / 12.92, 8);
  });

  it("holds lane 0 as white so a model is untinted, and every other lane in linear light", () => {
    expect(TINT_PALETTE_LINEAR).toHaveLength(TINT_COUNT * 3);
    expect(Array.from(TINT_PALETTE_LINEAR.slice(0, 3))).toEqual([1, 1, 1]);
    for (let lane = 1; lane < TINT_COUNT; lane += 1) {
      for (let c = 0; c < 3; c += 1) {
        const srgb = TINT_PALETTE_SRGB[lane]![c]!;
        expect(TINT_PALETTE_LINEAR[lane * 3 + c]).toBeCloseTo(srgbToLinear(srgb), 6);
        expect(TINT_PALETTE_LINEAR[lane * 3 + c]!).toBeLessThan(srgb);
      }
    }
  });

  it("wraps a lane past the table and sends a non-finite lane to untinted", () => {
    expect(tintIndex(0)).toBe(0);
    expect(tintIndex(TINT_COUNT)).toBe(0);
    expect(tintIndex(TINT_COUNT + 2)).toBe(2);
    expect(tintIndex(-1)).toBe(TINT_COUNT - 1);
    expect(tintIndex(Number.NaN)).toBe(0);
  });

  it("writes one lane's linear colour at the offset it is given", () => {
    const out = new Float32Array(6);
    writeTintColor(out, 3, 2);
    expect(Array.from(out.slice(0, 3))).toEqual([0, 0, 0]);
    expect(out[3]).toBeCloseTo(TINT_PALETTE_LINEAR[6]!, 6);
    expect(out[5]).toBeCloseTo(TINT_PALETTE_LINEAR[8]!, 6);
  });

  it("keeps the lanes distinct so tints read apart", () => {
    const seen = new Set<string>();
    for (const rgb of TINT_PALETTE_SRGB) seen.add(rgb.join(","));
    expect(seen.size).toBe(TINT_COUNT);
  });
});
