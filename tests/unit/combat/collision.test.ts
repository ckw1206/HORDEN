/**
 * `sim/combat/collision` tests (task 23, `R-2.4`/`R-2.8`). Every test name
 * contains the `R-*` it asserts. Both directions are covered: an inside input
 * passes and an outside input fails, so a clamp or mask test that always
 * returned one answer would fail one of the pair.
 */
import { describe, expect, it } from "vitest";
import {
  ARENA_WALL_HEIGHT_M,
  COLLISION_LAYER,
  ENEMY_MOVEMENT_MASK,
  PLAYER_MOVEMENT_MASK,
  capsulesOverlapXZ,
  circleOverlapsAabbXZ,
  clampToBounds,
  layersOverlap,
  projectileHitMask,
  sphereOverlapsCapsuleXZ,
  withinBounds,
} from "@/sim/combat";

// R-2.3's ARENA_EXTENT_MAIN: 140 x 140 centred on origin.
const MAIN_BOUNDS = { minX: -70, maxX: 70, minZ: -70, maxZ: 70 };

describe("collision layers (R-2.8)", () => {
  it("R-2.8: the seven layer bits are the rulebook's values", () => {
    expect(COLLISION_LAYER).toEqual({
      WORLD: 1,
      PLAYER: 2,
      ENEMY: 4,
      PROJECTILE_PLAYER: 8,
      PROJECTILE_ENEMY: 16,
      PICKUP: 32,
      TRIGGER: 64,
    });
  });

  it("R-2.8: the player movement mask tests WORLD and ENEMY", () => {
    expect(PLAYER_MOVEMENT_MASK).toBe(COLLISION_LAYER.WORLD | COLLISION_LAYER.ENEMY);
    expect(layersOverlap(PLAYER_MOVEMENT_MASK, COLLISION_LAYER.ENEMY)).toBe(true);
    expect(layersOverlap(PLAYER_MOVEMENT_MASK, COLLISION_LAYER.PICKUP)).toBe(false);
  });

  it("R-2.8: the enemy movement mask tests WORLD, PLAYER and ENEMY", () => {
    expect(ENEMY_MOVEMENT_MASK).toBe(
      COLLISION_LAYER.WORLD | COLLISION_LAYER.PLAYER | COLLISION_LAYER.ENEMY,
    );
    expect(layersOverlap(ENEMY_MOVEMENT_MASK, COLLISION_LAYER.PLAYER)).toBe(true);
    expect(layersOverlap(ENEMY_MOVEMENT_MASK, COLLISION_LAYER.PROJECTILE_PLAYER)).toBe(false);
  });

  it("R-2.8: a player projectile tests ENEMY plus WORLD only", () => {
    const mask = projectileHitMask("player");
    expect(mask).toBe(COLLISION_LAYER.ENEMY | COLLISION_LAYER.WORLD);
    expect(layersOverlap(mask, COLLISION_LAYER.PLAYER)).toBe(false);
  });

  it("R-2.8: an enemy projectile tests PLAYER plus WORLD only", () => {
    const mask = projectileHitMask("enemy");
    expect(mask).toBe(COLLISION_LAYER.PLAYER | COLLISION_LAYER.WORLD);
    expect(layersOverlap(mask, COLLISION_LAYER.ENEMY)).toBe(false);
  });
});

describe("world boundary clamp (R-2.4)", () => {
  it("R-2.4: ARENA_WALL_HEIGHT_M is the rulebook's 6.0 m", () => {
    expect(ARENA_WALL_HEIGHT_M).toBe(6.0);
  });

  it("R-2.4: a position beyond the +X wall clamps to maxX - radius and is not moved inward on the other axis", () => {
    const clamped = clampToBounds({ x: 100, y: 1, z: 10 }, 0.5, MAIN_BOUNDS);
    expect(clamped.x).toBe(69.5); // maxX(70) - radius(0.5)
    expect(clamped.z).toBe(10); // already interior, untouched
  });

  it("R-2.4: a position beyond the -Z wall clamps to minZ + radius", () => {
    const clamped = clampToBounds({ x: 0, y: 3, z: -100 }, 0.4, MAIN_BOUNDS);
    expect(clamped.z).toBe(-69.6); // minZ(-70) + radius(0.4)
  });

  it("R-2.4: an interior position is a no-op (the clamp is not a blanket pull to the wall)", () => {
    const clamped = clampToBounds({ x: 3, y: 2, z: -4 }, 0.5, MAIN_BOUNDS);
    expect(clamped).toEqual({ x: 3, z: -4 });
    expect(withinBounds(3, -4, 0.5, MAIN_BOUNDS)).toBe(true);
  });

  it("R-2.4: withinBounds is false exactly at the wall (a unit may not touch or pass the edge)", () => {
    expect(withinBounds(70, 0, 0.5, MAIN_BOUNDS)).toBe(false);
    expect(withinBounds(69.5, 0, 0.5, MAIN_BOUNDS)).toBe(true);
  });
});

describe("narrow-phase shape tests (R-2.7)", () => {
  it("R-2.7: two capsule footprints overlap when within r1 + r2 and not when beyond", () => {
    const a = { x: 0, z: 0, radius: 1 };
    expect(capsulesOverlapXZ(a, { x: 1.5, z: 0, radius: 1 })).toBe(true);
    expect(capsulesOverlapXZ(a, { x: 2.5, z: 0, radius: 1 })).toBe(false);
  });

  it("R-2.7: a sphere probe overlaps a capsule when within probeR + capsuleR", () => {
    const capsule = { x: 0, z: 0, radius: 0.4 };
    expect(sphereOverlapsCapsuleXZ(0.5, 0, 0.15, capsule)).toBe(true);
    expect(sphereOverlapsCapsuleXZ(0.6, 0, 0.15, capsule)).toBe(false);
  });

  it("R-2.7: an XZ circle overlaps an AABB when within radius of the closest box point", () => {
    const box = { minX: 1, maxX: 3, minZ: 1, maxZ: 3 };
    expect(circleOverlapsAabbXZ(0.6, 2, 0.5, box)).toBe(true); // 0.4 from the box edge
    expect(circleOverlapsAabbXZ(0.4, 2, 0.5, box)).toBe(false); // 0.6 from it
  });
});
