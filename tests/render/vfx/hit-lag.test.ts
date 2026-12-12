// R-25.3: a hit's number, flash and impact wait for the drawn effect to reach its impact. Instant
// delivery with a cast-and-flight look (melee arc, ground line, ground zone) lags by
// castS + travelS; a projectile's contact, a layered skill and a staged ultimate play at once.
import { describe, expect, it } from "vitest";
import {
  HIT_LAG_MAX_S,
  VFX_SETS,
  createHitLagQueue,
  hitLagOf,
  skillFxIndex,
  vfxSetIndex,
  type HeldHit,
} from "@/render/effects";

function set(id: string) {
  return VFX_SETS[vfxSetIndex(id)]!;
}

describe("hitLagOf (R-25.3)", () => {
  it("a melee arc waits for its cast and flight", () => {
    for (const id of ["cleave", "bramble_sweep", "thornstorm_flurry"]) {
      const s = set(id);
      expect(hitLagOf(id), id).toBeCloseTo((s.castS ?? 0) + (s.travelS ?? 0), 6);
      expect(hitLagOf(id), id).toBeGreaterThan(0);
    }
  });

  it("a ground zone and a ground line wait for their telegraph", () => {
    for (const id of ["stone_eruption", "skyfall_volley", "root_network", "thornline_eruption"]) {
      expect(hitLagOf(id), id).toBeCloseTo(set(id).castS ?? 0, 6);
      expect(hitLagOf(id), id).toBeGreaterThan(0);
    }
  });

  it("a projectile, a layered skill, a staged ultimate and an unknown id play at once", () => {
    for (const id of ["swiftshot", "cleaving_wave", "wheeling_blade", "ember_mote"]) {
      expect(hitLagOf(id), id).toBe(0);
    }
    for (const id of ["voltaic_arc", "flame_nova", "glacial_bloom", "inferno_maelstrom"]) {
      expect(skillFxIndex(id), id).toBeGreaterThanOrEqual(0);
      expect(hitLagOf(id), id).toBe(0);
    }
    for (const def of VFX_SETS.filter((d) => d.staged === true)) {
      expect(hitLagOf(def.skillId), def.skillId).toBe(0);
    }
    expect(hitLagOf("not_a_skill")).toBe(0);
    expect(hitLagOf(null)).toBe(0);
    expect(hitLagOf(undefined)).toBe(0);
  });

  it("no lag passes the cap", () => {
    for (const def of VFX_SETS)
      expect(hitLagOf(def.skillId), def.skillId).toBeLessThanOrEqual(HIT_LAG_MAX_S);
  });
});

function played(q: ReturnType<typeof createHitLagQueue>, nowS: number): number[] {
  const out: number[] = [];
  q.drain(nowS, (h: HeldHit) => out.push(h.handle));
  return out;
}

describe("createHitLagQueue", () => {
  it("holds a hit until it is due and plays it once", () => {
    const q = createHitLagQueue(8);
    q.push(1.0, 7, 10, false, "Fire", "cleave", 3);
    expect(played(q, 0.99)).toEqual([]);
    expect(q.live).toBe(1);
    expect(played(q, 1.0)).toEqual([7]);
    expect(q.live).toBe(0);
    expect(played(q, 9)).toEqual([]);
  });

  it("plays only the due hits and keeps the rest in order", () => {
    const q = createHitLagQueue(8);
    q.push(2.0, 1, 1, false, "", "a", -1);
    q.push(1.0, 2, 1, false, "", "a", -1);
    q.push(3.0, 3, 1, false, "", "a", -1);
    q.push(1.5, 4, 1, true, "Earth", "b", 9);
    expect(played(q, 1.6)).toEqual([2, 4]);
    expect(q.live).toBe(2);
    expect(played(q, 2.5)).toEqual([1]);
    expect(played(q, 3.5)).toEqual([3]);
  });

  it("carries every field to the replay", () => {
    const q = createHitLagQueue(2);
    q.push(0, 5, 42.5, true, "Water", "tide", 11);
    q.drain(0, (h) => {
      expect(h).toMatchObject({
        handle: 5,
        amount: 42.5,
        wasCrit: true,
        element: "Water",
        abilityId: "tide",
        sourceHandle: 11,
      });
    });
  });

  it("at capacity the oldest hit is handed back to play early, never lost", () => {
    const q = createHitLagQueue(2);
    expect(q.push(5, 1, 1, false, "", "a", -1)).toBeNull();
    expect(q.push(5, 2, 1, false, "", "a", -1)).toBeNull();
    const out = q.push(5, 3, 1, false, "", "a", -1);
    expect(out?.handle).toBe(1);
    expect(q.live).toBe(2);
    expect(q.overflowed).toBe(1);
    expect(played(q, 6)).toEqual([2, 3]);
  });

  it("clear empties it, and it reuses its slots after wrapping", () => {
    const q = createHitLagQueue(3);
    for (let round = 0; round < 10; round += 1) {
      q.push(round, round, 1, false, "", "a", -1);
      expect(played(q, round)).toEqual([round]);
    }
    q.push(99, 1, 1, false, "", "a", -1);
    q.clear();
    expect(q.live).toBe(0);
    expect(played(q, 1000)).toEqual([]);
  });
});
