/**
 * The dash styles at the controller (`R-21.2`, `R-21.3` and its amendment, `R-21.4`, `R-3.18`):
 * the blink's one-tick move through solids to the farthest free point, the leap's travel and
 * stop at a solid, the dash's stop at contact, and the dash distance bonus. Driven with a
 * synthetic body and static solids; expected distances are the rulebook's (`DASH_DISTANCE_M`,
 * `DASH_DISTANCE_MAX_M`, `LEAP_DISTANCE_M`).
 */
import { describe, expect, it } from "vitest";
import {
  DASH_DISTANCE_M,
  DASH_DISTANCE_MAX_M,
  PLAYER_CAPSULE_HEIGHT_M,
  PLAYER_CAPSULE_RADIUS_M,
} from "@/content/player";
import { MAX_STEP_HEIGHT_M } from "@/content/hazards";
import { BLINK_IFRAME_S, LEAP_DISTANCE_M, LEAP_DURATION_S } from "@/content/classes";
import { INPUT_BUTTON, type InputFrame } from "@/core/input";
import { secondsToTicks } from "@/core/time";
import {
  DASH_ENDED,
  DASH_STARTED,
  DASH_STYLES,
  stepPlayerKinematics,
  validateDashStyle,
  type KinematicBody,
  type KinematicEnv,
  type KinematicRow,
} from "@/sim/player";
import { buildSolidSet, capsuleOverlapsSolid, rampBlocks } from "@/sim/world";

const WIDE = { minX: -100, maxX: 100, minZ: -100, maxZ: 100 };

function wallAt(x: number, height = 5): { aabb: Record<string, number> } {
  return { aabb: { minX: x, maxX: x + 1, minY: 0, maxY: height, minZ: -50, maxZ: 50 } };
}

interface RigOptions {
  readonly obstacles?: readonly { aabb: Record<string, number> }[];
  readonly platforms?: readonly { aabb: Record<string, number>; isRamp: boolean }[];
  readonly bounds?: { minX: number; maxX: number; minZ: number; maxZ: number };
  readonly dashDistanceMult?: number;
  /** Press forward (+z) instead of toward +x. */
  readonly towardZ?: boolean;
}

function rig(style: "dash" | "blink" | "leap", wall?: number, options: RigOptions = {}) {
  const body: KinematicBody = {
    playerX: 0,
    playerY: 0,
    playerZ: 0,
    playerVelX: 0,
    playerVelY: 0,
    playerVelZ: 0,
    playerGrounded: true,
  };
  const row: KinematicRow = {
    controllerState: 0,
    dashTicksLeft: 0,
    dashDirX: 0,
    dashDirZ: 0,
    dashCharges: 1,
    dashRechargeTicks: 0,
    coyoteTicks: 0,
    jumpBufferTicks: 0,
  };
  const env: KinematicEnv = {
    solids: buildSolidSet(
      0,
      (options.platforms ?? []) as never,
      (options.obstacles ?? (wall === undefined ? [] : [wallAt(wall)])) as never,
    ),
    bounds: options.bounds ?? WIDE,
    maxSpeed: 6,
    bonusCharges: 0,
    dashRechargePct: 0,
    frozen: false,
    desired: { x: 0, y: 0, z: 0 },
    probe: { x: 0, y: 0, z: 0 },
    dashStyle: DASH_STYLES[style],
    ...(options.dashDistanceMult === undefined
      ? {}
      : { dashDistanceMult: options.dashDistanceMult }),
  };
  let seq = 0;
  /** Step one tick; the first call presses dash toward +x. */
  function tick(press = false): number {
    seq += 1;
    const frame: InputFrame = {
      move: { x: press && !options.towardZ ? -1 : 0, y: press && options.towardZ ? 1 : 0 },
      aimYaw: 0,
      aimPitch: 0,
      buttons: press ? INPUT_BUTTON.DASH : 0,
      pressed: press ? INPUT_BUTTON.DASH : 0,
      seq,
    };
    return stepPlayerKinematics(body, row, frame, env);
  }
  return { body, row, tick };
}

/** The ordinary run step the press tick adds after the dash state, with no charge to spend. */
function runStep(): number {
  const r = rig("dash");
  r.row.dashCharges = 0;
  r.tick(true);
  return r.body.playerX;
}

describe("R-21.2 dash styles registry", () => {
  it("R-21.2: dash, blink and leap are registered and distinct", () => {
    expect(Object.keys(DASH_STYLES).sort()).toEqual(["blink", "dash", "leap"]);
    expect(DASH_STYLES.blink.instantDistanceM).toBe(DASH_DISTANCE_M);
    expect(DASH_STYLES.leap.landingStrike).toBe(true);
    expect(DASH_STYLES.dash.landingStrike).toBe(false);
  });
});

describe("R-21.2 dash style validation", () => {
  it("R-21.2, R-21.3: an instant move without passesSolids is rejected, naming style, field and rules", () => {
    const bad = { ...DASH_STYLES.dash, instantDistanceM: 3 };
    expect(() => validateDashStyle("bad", bad)).toThrow(
      /"bad".*instantDistanceM.*R-21\.2, R-21\.3/,
    );
  });

  it("R-21.2, R-21.3: every shipped style passes", () => {
    for (const key of Object.keys(DASH_STYLES) as (keyof typeof DASH_STYLES)[]) {
      expect(() => validateDashStyle(key, DASH_STYLES[key])).not.toThrow();
    }
  });
});

describe("R-21.3 blink", () => {
  it("R-21.3: moves DASH_DISTANCE_M along the dash direction on its first tick, starting and ending at once", () => {
    const r = rig("blink");
    const result = r.tick(true);
    expect(result & DASH_STARTED).toBe(DASH_STARTED);
    expect(result & DASH_ENDED).toBe(DASH_ENDED);
    expect(r.body.playerX).toBeGreaterThan(DASH_DISTANCE_M - 0.01);
    expect(r.body.playerX).toBeLessThanOrEqual(DASH_DISTANCE_M + 0.1);
    // The move takes one tick: the next tick adds only ordinary running, not another blink.
    const before = r.body.playerX;
    r.tick();
    expect(r.body.playerX - before).toBeLessThan(0.1);
  });

  it("R-21.3 amendment: crosses a 4 m wall in the way and ends on the far side, at the full distance", () => {
    // A 1 m thick, 4 m tall wall from x = 2 to x = 3; the blink's end is past it.
    const r = rig("blink", undefined, { obstacles: [wallAt(2, 4)] });
    r.tick(true);
    expect(r.body.playerX).toBe(DASH_DISTANCE_M + runStep());
    expect(r.body.playerX).toBeGreaterThan(3 + PLAYER_CAPSULE_RADIUS_M);
    expect(r.body.playerZ).toBe(0);
  });

  it("R-21.3 amendment: an end inside a 6 m pillar shortens to the first free candidate before it", () => {
    // The pillar spans x 4.5..6.5; DASH_DISTANCE_M lands inside it.
    const pillar = { aabb: { minX: 4.5, maxX: 6.5, minY: 0, maxY: 6, minZ: -1, maxZ: 1 } };
    const r = rig("blink", undefined, { obstacles: [pillar] });
    r.tick(true);
    // Candidates d, d − r, d − 2r, …: the first clear of the pillar's grown face (4.5 − r).
    let k = 0;
    while (DASH_DISTANCE_M - k * PLAYER_CAPSULE_RADIUS_M > 4.5 - PLAYER_CAPSULE_RADIUS_M) k += 1;
    const expected = DASH_DISTANCE_M - k * PLAYER_CAPSULE_RADIUS_M;
    expect(k).toBeGreaterThan(0);
    expect(r.body.playerX).toBe(expected + runStep());
    expect(r.body.playerX).toBeGreaterThan(4.5 - 2 * PLAYER_CAPSULE_RADIUS_M);
  });

  it("R-21.3 amendment, R-2.4: a blink toward the arena wall clamps at the bound", () => {
    const bounds = { minX: -100, maxX: 3, minZ: -100, maxZ: 100 };
    const r = rig("blink", undefined, { bounds });
    r.tick(true);
    expect(r.body.playerX).toBe(3 - PLAYER_CAPSULE_RADIUS_M);
  });

  it("R-21.3 amendment, R-2.4: a candidate past the z arena bound is clamped before the solid test", () => {
    const bounds = { minX: -100, maxX: 100, minZ: -100, maxZ: 4 };
    const box = { aabb: { minX: -2, maxX: 2, minY: 0, maxY: 5, minZ: 3, maxZ: 4 } };
    const r = rig("blink", undefined, { bounds, obstacles: [box], towardZ: true });
    r.tick(true);
    const solids = buildSolidSet(0, [], [box] as never);
    expect(r.body.playerZ).toBeLessThanOrEqual(3 - PLAYER_CAPSULE_RADIUS_M);
    expect(r.body.playerZ).toBeGreaterThan(0);
    expect(
      capsuleOverlapsSolid(
        solids,
        r.body.playerX,
        r.body.playerZ,
        r.body.playerY,
        PLAYER_CAPSULE_RADIUS_M,
        PLAYER_CAPSULE_HEIGHT_M,
        MAX_STEP_HEIGHT_M,
      ),
    ).toBe(false);
  });

  it("R-21.3 amendment, R-2.4: a candidate past the arena bound is clamped before the solid test", () => {
    // A box touching the bound fills the clamped point; an unclamped candidate would be accepted
    // past the bound and the run step's clamp would then push the capsule into the box.
    const bounds = { minX: -100, maxX: 4, minZ: -100, maxZ: 100 };
    const box = { aabb: { minX: 3, maxX: 4, minY: 0, maxY: 5, minZ: -2, maxZ: 2 } };
    const r = rig("blink", undefined, { bounds, obstacles: [box] });
    r.tick(true);
    const solids = buildSolidSet(0, [], [box] as never);
    expect(r.body.playerX).toBeLessThanOrEqual(3 - PLAYER_CAPSULE_RADIUS_M);
    expect(
      capsuleOverlapsSolid(
        solids,
        r.body.playerX,
        r.body.playerZ,
        r.body.playerY,
        PLAYER_CAPSULE_RADIUS_M,
        PLAYER_CAPSULE_HEIGHT_M,
        MAX_STEP_HEIGHT_M,
      ),
    ).toBe(false);
  });

  it("R-21.3 amendment, R-2.5: a candidate more than a step up a ramp's slope shortens the blink", () => {
    // The ramp rises from x 4 to 2 m at x 7; DASH_DISTANCE_M is too high up its side.
    const ramp = { aabb: { minX: 4, maxX: 7, minY: 0, maxY: 2, minZ: -2, maxZ: 2 }, isRamp: true };
    const r = rig("blink", undefined, { platforms: [ramp] });
    r.tick(true);
    const solids = buildSolidSet(0, [ramp] as never, []);
    expect(r.body.playerX).toBeLessThan(DASH_DISTANCE_M);
    expect(
      rampBlocks(
        solids,
        r.body.playerX,
        r.body.playerZ,
        0,
        PLAYER_CAPSULE_RADIUS_M,
        MAX_STEP_HEIGHT_M,
      ),
    ).toBe(false);
  });

  it("R-21.3 amendment, R-2.5: a ramp's walkable low end is a landing spot, not an occupied box", () => {
    // The ramp rises from x 4 to 2 m at x 10; its low end is within a step of the floor.
    const ramp = { aabb: { minX: 4, maxX: 10, minY: 0, maxY: 2, minZ: -2, maxZ: 2 }, isRamp: true };
    const r = rig("blink", undefined, { platforms: [ramp] });
    r.tick(true);
    expect(r.body.playerX).toBeGreaterThan(4);
    expect(r.body.playerY).toBeGreaterThan(0);
  });

  it("R-21.3 amendment: a platform whose top is above a step counts as occupied, so the blink shortens", () => {
    // A 1 m high platform from x = 4 onward: its side is not swept, its body is not a landing spot.
    const platform = {
      aabb: { minX: 4, maxX: 20, minY: 0, maxY: 1, minZ: -50, maxZ: 50 },
      isRamp: false,
    };
    const r = rig("blink", undefined, { platforms: [platform] });
    r.tick(true);
    expect(r.body.playerX).toBeLessThanOrEqual(4 - PLAYER_CAPSULE_RADIUS_M);
    expect(r.body.playerX).toBeGreaterThan(4 - 2 * PLAYER_CAPSULE_RADIUS_M);
    expect(r.body.playerY).toBe(0);
  });

  it("R-21.3: the invulnerability window is BLINK_IFRAME_S", () => {
    expect(DASH_STYLES.blink.iframeTicks).toBe(secondsToTicks(BLINK_IFRAME_S));
  });
});

describe("R-21.4 leap", () => {
  it("R-21.4: travels LEAP_DISTANCE_M over LEAP_DURATION_S and ends exactly once, on its last tick", () => {
    const r = rig("leap");
    const ticks = secondsToTicks(LEAP_DURATION_S);
    let ended = 0;
    let endedAt = -1;
    const first = r.tick(true);
    expect(first & DASH_STARTED).toBe(DASH_STARTED);
    if ((first & DASH_ENDED) !== 0) {
      ended += 1;
      endedAt = 0;
    }
    for (let t = 1; t < ticks + 5; t += 1) {
      if ((r.tick() & DASH_ENDED) !== 0) {
        ended += 1;
        endedAt = t;
      }
    }
    expect(ended).toBe(1);
    expect(endedAt).toBeGreaterThanOrEqual(ticks - 1);
    expect(endedAt).toBeLessThanOrEqual(ticks);
    expect(r.body.playerX).toBeGreaterThan(LEAP_DISTANCE_M - 0.2);
    expect(r.body.playerX).toBeLessThanOrEqual(LEAP_DISTANCE_M + 0.5);
  });

  it("R-21.4: a solid in the way stops the leap early and ends it that tick", () => {
    const wall = 3;
    const r = rig("leap", wall);
    r.tick(true);
    let endedAt = -1;
    for (let t = 1; t < 40 && endedAt < 0; t += 1) {
      if ((r.tick() & DASH_ENDED) !== 0) endedAt = t;
    }
    // Free travel lasts the whole duration; a wall at 3 m ends it in about 3 / 17.5 s.
    expect(endedAt).toBeGreaterThan(0);
    expect(endedAt).toBeLessThan(secondsToTicks(LEAP_DURATION_S) - 4);
    expect(r.body.playerX).toBeLessThanOrEqual(wall - PLAYER_CAPSULE_RADIUS_M + 1e-6);
    expect(r.row.dashTicksLeft).toBe(0);
  });
});

describe("R-3.8 the Archer's dash is unchanged", () => {
  it("R-3.8: travels DASH_DISTANCE_M and never ends on contact style", () => {
    const r = rig("dash");
    r.tick(true);
    for (let t = 0; t < 30; t += 1) r.tick();
    expect(r.body.playerX).toBeGreaterThan(DASH_DISTANCE_M - 0.2);
    expect(r.body.playerX).toBeLessThanOrEqual(DASH_DISTANCE_M + 1);
  });

  it("R-3.8, R-3.10: the dash still stops at a wall's contact; it does not pass through", () => {
    const wall = 4;
    const r = rig("dash", wall);
    r.tick(true);
    for (let t = 0; t < 30; t += 1) r.tick();
    expect(r.body.playerX).toBeLessThanOrEqual(wall - PLAYER_CAPSULE_RADIUS_M + 1e-6);
    expect(r.body.playerX).toBeGreaterThan(wall - PLAYER_CAPSULE_RADIUS_M - 0.01);
  });
});

describe("R-3.18 the dash distance bonus", () => {
  const mult = DASH_DISTANCE_MAX_M / DASH_DISTANCE_M;

  it("R-3.18: the dash covers DASH_DISTANCE_M × the multiplier in DASH_DURATION_S", () => {
    const r = rig("dash", undefined, { dashDistanceMult: mult });
    r.tick(true);
    // The dash's own ticks only: the last one hands back ground speed, not more dash.
    let x = r.body.playerX;
    while (r.row.dashTicksLeft > 0) {
      r.tick();
      x = r.body.playerX;
    }
    expect(x).toBeGreaterThan(DASH_DISTANCE_MAX_M - 0.05);
    expect(x).toBeLessThanOrEqual(DASH_DISTANCE_MAX_M + 0.15);
  });

  it("R-3.18: the blink reaches DASH_DISTANCE_M × the multiplier on its one tick", () => {
    const r = rig("blink", undefined, { dashDistanceMult: mult });
    r.tick(true);
    expect(r.body.playerX).toBe(DASH_DISTANCE_MAX_M + runStep());
  });

  it("R-3.18: the leap keeps LEAP_DISTANCE_M; dashDistancePct does not act on it", () => {
    const plain = rig("leap");
    const bonus = rig("leap", undefined, { dashDistanceMult: mult });
    plain.tick(true);
    bonus.tick(true);
    for (let t = 0; t < 40; t += 1) {
      plain.tick();
      bonus.tick();
    }
    expect(bonus.body.playerX).toBe(plain.body.playerX);
  });
});
