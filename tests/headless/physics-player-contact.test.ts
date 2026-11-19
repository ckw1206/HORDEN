// D-550: the player's step in the physics world is the rulebook's contact (R-2.9, R-3.8, R-3.10):
// the capsule radius against each box expanded by that radius, a square-cornered box, in double
// precision. It rests exactly on a flat face from every side, stops at a box corner where the
// stock sweep does (no rounded corner, no sideways drift), steps over an edge within a step of
// the feet in the air (R-2.5), passes under an overhang, and equals the stock sweep over a grid.
// The faces are off the float grid on purpose. The contract cases are in
// tests/unit/player/kinematics-controller.test.ts.
import { beforeAll, describe, expect, it } from "vitest";
import { MAX_STEP_HEIGHT_M } from "@/content/hazards";
import {
  PLAYER_CAPSULE_HEIGHT_M,
  PLAYER_CAPSULE_RADIUS_M,
} from "@/content/player/kinematics-constants";
import { SEES_PLAYER, StaticWorld, initPhysics } from "@/sim/physics";
import { buildSolidSet, sweepAxis } from "@/sim/world";

const R = PLAYER_CAPSULE_RADIUS_M;
const H = PLAYER_CAPSULE_HEIGHT_M;
const BOUNDS = { minX: -100, maxX: 100, minZ: -100, maxZ: 100 };
const out = { x: 0, z: 0 };

const aabb = (minX: number, maxX: number, maxY: number, minZ: number, maxZ: number) => ({
  aabb: { minX, maxX, minY: 0, maxY, minZ, maxZ },
});
// East, west, north, south obstacles of different faces, and a raised platform (a platform side blocks the player).
const EAST = aabb(10.3377, 14.1234, 3, -3.1, 3.1);
const WEST = aabb(-14.2718, -10.7771, 3, -3.1, 3.1);
const NORTH = aabb(-3.1, 3.1, 3, 10.6182, 13.9);
const SOUTH = aabb(-3.1, 3.1, 3, -13.3141, -10.0919);
const PLATFORM = aabb(30.4421, 38.9, 1.2, 30.1, 38.2);

describe("player contact in the physics world (D-550, R-3.8, R-3.10)", () => {
  let world: StaticWorld;
  beforeAll(async () => {
    await initPhysics();
    world = new StaticWorld(
      buildSolidSet(0, [{ ...PLATFORM, isRamp: false }], [EAST, WEST, NORTH, SOUTH]),
      BOUNDS,
      1,
    );
  });

  /** Walk `ticks` steps of `step` along an axis from `(x, z)`; returns the final coordinate. */
  function walk(alongX: boolean, x: number, z: number, step: number, ticks: number): number {
    for (let t = 0; t < ticks; t += 1) {
      world.slidePlayerAxis(SEES_PLAYER, x, 0, z, alongX ? step : 0, alongX ? 0 : step, R, H, out);
      x = out.x;
      z = out.z;
    }
    return alongX ? x : z;
  }

  const cases: readonly {
    name: string;
    alongX: boolean;
    at: number;
    across: number;
    step: number;
    rest: number;
  }[] = [
    {
      name: "east obstacle, from the west",
      alongX: true,
      at: 5,
      across: 0,
      step: 0.085,
      rest: EAST.aabb.minX - R,
    },
    {
      name: "west obstacle, from the east",
      alongX: true,
      at: -5,
      across: 0,
      step: -0.085,
      rest: WEST.aabb.maxX + R,
    },
    {
      name: "north obstacle, from the south",
      alongX: false,
      at: 5,
      across: 0,
      step: 0.085,
      rest: NORTH.aabb.minZ - R,
    },
    {
      name: "south obstacle, from the north",
      alongX: false,
      at: -5,
      across: 0,
      step: -0.085,
      rest: SOUTH.aabb.maxZ + R,
    },
    {
      name: "platform side, from the west, feet on the floor",
      alongX: true,
      at: 25,
      across: 33,
      step: 0.5,
      rest: PLATFORM.aabb.minX - R,
    },
    {
      name: "a 40 m/s dash step",
      alongX: true,
      at: 5,
      across: 0,
      step: 0.667,
      rest: EAST.aabb.minX - R,
    },
  ];
  for (const c of cases) {
    it(`${c.name}: rests exactly on the contact and 30 more pushes do not move it`, () => {
      const x0 = c.alongX ? c.at : c.across;
      const z0 = c.alongX ? c.across : c.at;
      const at = walk(c.alongX, x0, z0, c.step, 400);
      expect(at).toBeCloseTo(c.rest, 9);
      const again = walk(c.alongX, c.alongX ? at : x0, c.alongX ? z0 : at, c.step, 30);
      expect(again).toBeCloseTo(c.rest, 9);
    });
  }

  it("moving away from a wall at rest is the plain step, and a step beside it is not blocked", () => {
    const rest = EAST.aabb.minX - R;
    const blocked = world.slidePlayerAxis(SEES_PLAYER, rest, 0, 0, -0.1, 0, R, H, out);
    expect(blocked).toBe(false);
    expect(out.x).toBe(rest - 0.1);
    // Walking along the face from rest keeps the whole tangential step.
    const along = world.slidePlayerAxis(SEES_PLAYER, rest, 0, 0, 0, 0.0707, R, H, out);
    expect(along).toBe(false);
    expect(out.z).toBe(0.0707);
  });

  it("standing on the platform's top, its side does not block (the feet are at the top)", () => {
    const blocked = world.slidePlayerAxis(SEES_PLAYER, 31, 1.2, 33, 0.1, 0, R, H, out);
    expect(blocked).toBe(false);
    expect(out.x).toBe(31.1);
  });

  /** A world of its own for one case: boxes `[minX, maxX, minY, maxY, minZ, maxZ]`. */
  function worldOf(boxes: readonly (readonly number[])[]): {
    w: StaticWorld;
    set: ReturnType<typeof buildSolidSet>;
  } {
    const obstacles = boxes.map(([minX, maxX, minY, maxY, minZ, maxZ]) => ({
      aabb: { minX: minX!, maxX: maxX!, minY: minY!, maxY: maxY!, minZ: minZ!, maxZ: maxZ! },
    }));
    const set = buildSolidSet(0, [], obstacles);
    return { w: new StaticWorld(set, BOUNDS, 0), set };
  }

  it("a convex corner: walking +x past a box's z edge stops at the expanded box, with no drift in z", () => {
    const { w } = worldOf([[3, 5, 0, 3, 0.3, 10]]);
    let x = 2;
    for (let t = 0; t < 400; t += 1) {
      w.slidePlayerAxis(SEES_PLAYER, x, 0, 0, 0.085, 0, R, H, out);
      x = out.x;
      expect(out.z).toBe(0);
    }
    expect(x).toBeCloseTo(3 - R, 9);
    // The step from inside the expanded box's face is the stock step: nothing to clip.
    expect(w.slidePlayerAxis(SEES_PLAYER, 2.72, 0, 0, 0.1, 0, R, H, out)).toBe(false);
    expect(out.x).toBe(2.72 + 0.1);
  });

  it("a slot narrower than the capsule: rests on the corners' contact and does not jitter", () => {
    const { w } = worldOf([
      [3, 5, 0, 3, 0.25, 5],
      [3, 5, 0, 3, -5, -0.25],
    ]);
    let x = 2;
    const seen = new Set<number>();
    for (let t = 0; t < 300; t += 1) {
      w.slidePlayerAxis(SEES_PLAYER, x, 0, 0, 0.085, 0, R, H, out);
      x = out.x;
      if (t >= 240) seen.add(x);
    }
    expect(x).toBeCloseTo(3 - R, 9);
    expect(seen.size, "60 held ticks at one position").toBe(1);
  });

  it("a diagonal approach into a corner never enters the expanded box and slides along its face", () => {
    const { w } = worldOf([[3, 5, 0, 3, 0.3, 10]]);
    let x = 1;
    let z = -0.5;
    let held = 0;
    for (let t = 0; t < 300; t += 1) {
      w.slidePlayerAxis(SEES_PLAYER, x, 0, z, 0.06, 0, R, H, out);
      x = out.x;
      w.slidePlayerAxis(SEES_PLAYER, x, 0, z, 0, 0.04, R, H, out);
      z = out.z;
      const inside = x > 3 - R && x < 5 + R && z > 0.3 - R && z < 10 + R;
      expect(inside, `tick ${t} at (${x}, ${z})`).toBe(false);
      // Once on the face, x stays there while z slides to the far corner.
      if (x > 3 - R - 1e-9 && z < 10) {
        expect(x).toBeCloseTo(3 - R, 9);
        held += 1;
      }
    }
    expect(held, "slid along the face for many ticks").toBeGreaterThan(100);
  });

  it("an airborne player steps over an edge within a step of its feet, and is blocked below that (R-2.5)", () => {
    for (const top of [1.0, 1.5, 1.9, 2.1]) {
      const { w } = worldOf([[3, 4, 0, top, -5, 5]]);
      expect(
        w.slidePlayerAxis(SEES_PLAYER, 2.565, top - 0.385, 0, 0.085, 0, R, H, out),
        `over ${top}`,
      ).toBe(false);
      expect(out.x, `over ${top}`).toBe(2.565 + 0.085);
      expect(
        w.slidePlayerAxis(SEES_PLAYER, 2.55, top - 0.41, 0, 0.1, 0, R, H, out),
        `into ${top}`,
      ).toBe(true);
      expect(out.x, `into ${top}`).toBeCloseTo(3 - R, 9);
    }
  });

  it("an overhang passes over the head and blocks once its underside is within the capsule's height", () => {
    const { w } = worldOf([[3, 5, 2.5, 3, -5, 5]]);
    expect(w.slidePlayerAxis(SEES_PLAYER, 2.5, 0, 0, 0.3, 0, R, H, out)).toBe(false);
    expect(out.x).toBe(2.8);
    const low = worldOf([[3, 5, 1.5, 3, -5, 5]]).w;
    expect(low.slidePlayerAxis(SEES_PLAYER, 2.5, 0, 0, 0.3, 0, R, H, out)).toBe(true);
    expect(out.x).toBeCloseTo(3 - R, 9);
  });

  it("matches the stock sweep to 1e-9 over a grid of starts, directions, heights and step sizes", () => {
    const { w, set } = worldOf([
      [3, 5, 0, 3, 0.3, 10],
      [8, 9.3, 0, 3, -4, 2],
      [8, 9.3, 0, 3, 2.5, 4],
      [-6, -4, 1.5, 4, -3, 3],
      [12, 14, 0.6, 1.0, -8, 8],
    ]);
    let cases = 0;
    let blocked = 0;
    for (let x = -8; x <= 16; x += 0.37) {
      for (let z = -9; z <= 11; z += 0.41) {
        for (const feet of [0, 0.5, 1.7]) {
          for (const mag of [0.085, 0.667]) {
            for (const sign of [1, -1]) {
              for (const alongX of [true, false]) {
                const d = sign * mag;
                const dx = alongX ? d : 0;
                const dz = alongX ? 0 : d;
                const hit = w.slidePlayerAxis(SEES_PLAYER, x, feet, z, dx, dz, R, H, out);
                const stock = alongX
                  ? sweepAxis(set, "x", x, z, feet, d, R, H, MAX_STEP_HEIGHT_M)
                  : sweepAxis(set, "z", z, x, feet, d, R, H, MAX_STEP_HEIGHT_M);
                const got = alongX ? out.x : out.z;
                expect(Math.abs(got - stock)).toBeLessThan(1e-9);
                expect(alongX ? out.z : out.x).toBe(alongX ? z : x);
                if (hit) blocked += 1;
                cases += 1;
              }
            }
          }
        }
      }
    }
    expect(cases).toBeGreaterThan(50000);
    expect(w.playerQueries, "every step asked the engine's broad phase").toBe(cases);
    expect(blocked, "the grid reaches the boxes").toBeGreaterThan(500);
  });

  it("the engine's broad phase narrows the boxes: a world of 400 solids offers a few per step", () => {
    const boxes: number[][] = [];
    for (let i = 0; i < 20; i += 1) {
      for (let j = 0; j < 20; j += 1) {
        boxes.push([i * 8 + 3, i * 8 + 5, 0, 3, j * 8 + 3, j * 8 + 5]);
      }
    }
    const { w, set } = worldOf(boxes);
    let steps = 0;
    for (let x = 1; x < 150; x += 1.3) {
      for (let z = 1; z < 150; z += 1.7) {
        const hit = w.slidePlayerAxis(SEES_PLAYER, x, 0, z, 0.3, 0, R, H, out);
        expect(out.x).toBe(sweepAxis(set, "x", x, z, 0, 0.3, R, H, MAX_STEP_HEIGHT_M));
        expect(typeof hit).toBe("boolean");
        steps += 1;
      }
    }
    expect(w.playerQueries).toBe(steps);
    // Bypassed (no query), the counters stay 0 and this fails; a full scan would offer 400 a step.
    expect(w.playerCandidates / w.playerQueries).toBeLessThan(4);
    expect(w.playerCandidates).toBeGreaterThan(0);
  });
});
