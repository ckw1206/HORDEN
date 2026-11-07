/**
 * The P1.5 browser gate's flee driver (`tests/browser/p15-bot.ts`), checked both ways
 * (`14` §15.4): it must steer away from demons and must stand still when nothing threatens.
 */
import { describe, expect, it } from "vitest";
import {
  THREAT_RADIUS_M,
  VIEW_DEPTH_M,
  axesFromCalibration,
  fleeVector,
  inView,
  keysFor,
  kiteVector,
} from "../../browser/p15-bot";

/** W moves +z, D moves +x: one possible camera. */
const AXES = axesFromCalibration({ x: 0.1, z: 4 }, { x: 4, z: -0.2 });

describe("axesFromCalibration", () => {
  it("normalises the two measured moves and mirrors them for S and A", () => {
    expect(AXES.KeyW.z).toBeGreaterThan(0.99);
    expect(AXES.KeyS.z).toBeLessThan(-0.99);
    expect(AXES.KeyD.x).toBeGreaterThan(0.99);
    expect(AXES.KeyA.x).toBeLessThan(-0.99);
  });

  it("refuses a calibration in which the player did not move", () => {
    expect(() => axesFromCalibration({ x: 0, z: 0 }, { x: 3, z: 0 })).toThrow(/KeyW/);
    expect(() => axesFromCalibration({ x: 0, z: 3 }, { x: 0.01, z: 0 })).toThrow(/KeyD/);
  });
});

describe("kiteVector", () => {
  const player = { x: 0, z: 0 };
  it("walks toward the nearest demon when it is ahead on the player's line and nothing is inside the threat radius", () => {
    expect(keysFor(kiteVector(player, [{ x: 2, z: 20 }], 60, AXES), AXES)).toEqual(["KeyW"]);
  });
  it("lines up first with a demon ahead but off to the side", () => {
    const keys = keysFor(kiteVector(player, [{ x: 12, z: 16 }], 60, AXES), AXES);
    expect(keys).toEqual(["KeyD"]);
  });
  it("stages on the KeyS side of a demon that is behind, so the pack ends up ahead", () => {
    const behind = { x: 0, z: -20 };
    // Staging point is KITE_STAGING_M further along KeyS: the player keeps going away from it.
    expect(keysFor(kiteVector(player, [behind], 60, AXES), AXES)).toEqual(["KeyS"]);
  });
  it("has no direction with no demon, and flees like fleeVector inside the threat radius", () => {
    expect(kiteVector(player, [], 60, AXES)).toBeNull();
    expect(keysFor(kiteVector(player, [{ x: 0, z: 5 }], 60, AXES), AXES)).toEqual(["KeyS"]);
  });
});

describe("fleeVector and keysFor", () => {
  const player = { x: 0, z: 0 };

  it("runs away from a demon on one side, in both directions", () => {
    expect(keysFor(fleeVector(player, [{ x: 0, z: 5 }], 60), AXES)).toEqual(["KeyS"]);
    expect(keysFor(fleeVector(player, [{ x: 0, z: -5 }], 60), AXES)).toEqual(["KeyW"]);
    expect(keysFor(fleeVector(player, [{ x: 5, z: 0 }], 60), AXES)).toEqual(["KeyA"]);
    expect(keysFor(fleeVector(player, [{ x: -5, z: 0 }], 60), AXES)).toEqual(["KeyD"]);
  });

  it("holds two keys for a diagonal threat", () => {
    const keys = keysFor(fleeVector(player, [{ x: 4, z: 4 }], 60), AXES);
    expect([...keys].sort()).toEqual(["KeyA", "KeyS"]);
  });

  it("weights a near demon over a far one", () => {
    const keys = keysFor(
      fleeVector(
        player,
        [
          { x: 0, z: 2 },
          { x: 0, z: -10 },
        ],
        60,
      ),
      AXES,
    );
    expect(keys).toEqual(["KeyS"]);
  });

  it("stands still when no demon is inside the threat radius", () => {
    expect(fleeVector(player, [{ x: 0, z: THREAT_RADIUS_M + 1 }], 60)).toBeNull();
    expect(fleeVector(player, [], 60)).toBeNull();
    expect(keysFor(null, AXES)).toEqual([]);
  });

  it("turns toward the arena centre at the wall, against a demon pushing outward", () => {
    const atWall = { x: 58, z: 0 };
    const keys = keysFor(fleeVector(atWall, [{ x: 55, z: 0 }], 60), AXES);
    expect(keys).toContain("KeyA");
    expect(keys).not.toContain("KeyD");
  });
});

describe("inView", () => {
  const player = { x: 0, z: 0 };

  it("counts demons ahead of the camera and not those behind it or far to the side", () => {
    // W is the camera's forward (+z here), D its right (+x).
    expect(inView(player, [{ x: 0, z: 10 }], AXES)).toBe(1);
    expect(inView(player, [{ x: 0, z: -10 }], AXES)).toBe(0);
    expect(inView(player, [{ x: 30, z: 5 }], AXES)).toBe(0);
    expect(inView(player, [{ x: 8, z: 20 }], AXES)).toBe(1);
    expect(inView(player, [{ x: 0, z: VIEW_DEPTH_M + 1 }], AXES)).toBe(0);
  });

  it("follows the camera: with the axes turned, the same demon moves in and out of view", () => {
    const turned = axesFromCalibration({ x: 4, z: 0 }, { x: 0, z: -4 });
    expect(inView(player, [{ x: 10, z: 0 }], turned)).toBe(1);
    expect(inView(player, [{ x: 10, z: 0 }], AXES)).toBe(0);
  });
});
