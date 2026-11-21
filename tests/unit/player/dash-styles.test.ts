/**
 * The dash styles at the controller (`R-21.2`, `R-21.3`, `R-21.4`): the blink's one-tick swept
 * move, the leap's travel, and both stopping at a solid. Driven with a synthetic body and
 * static solids; expected distances are the rulebook's (`DASH_DISTANCE_M`, `LEAP_DISTANCE_M`).
 */
import { describe, expect, it } from "vitest";
import { DASH_DISTANCE_M, PLAYER_CAPSULE_RADIUS_M } from "@/content/player";
import { BLINK_IFRAME_S, LEAP_DISTANCE_M, LEAP_DURATION_S } from "@/content/classes";
import { INPUT_BUTTON, type InputFrame } from "@/core/input";
import { secondsToTicks } from "@/core/time";
import {
  DASH_ENDED,
  DASH_STARTED,
  DASH_STYLES,
  stepPlayerKinematics,
  type KinematicBody,
  type KinematicEnv,
  type KinematicRow,
} from "@/sim/player";
import { buildSolidSet } from "@/sim/world";

const WIDE = { minX: -100, maxX: 100, minZ: -100, maxZ: 100 };

function wallAt(x: number): { aabb: Record<string, number> } {
  return { aabb: { minX: x, maxX: x + 1, minY: 0, maxY: 5, minZ: -50, maxZ: 50 } };
}

function rig(style: "dash" | "blink" | "leap", wall?: number) {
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
    solids: buildSolidSet(0, [], wall === undefined ? [] : [wallAt(wall) as never]),
    bounds: WIDE,
    maxSpeed: 6,
    bonusCharges: 0,
    dashRechargePct: 0,
    frozen: false,
    desired: { x: 0, y: 0, z: 0 },
    probe: { x: 0, y: 0, z: 0 },
    dashStyle: DASH_STYLES[style],
  };
  let seq = 0;
  /** Step one tick; the first call presses dash toward +x. */
  function tick(press = false): number {
    seq += 1;
    const frame: InputFrame = {
      move: { x: press ? -1 : 0, y: 0 },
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

describe("R-21.2 dash styles registry", () => {
  it("R-21.2: dash, blink and leap are registered and distinct", () => {
    expect(Object.keys(DASH_STYLES).sort()).toEqual(["blink", "dash", "leap"]);
    expect(DASH_STYLES.blink.instantDistanceM).toBe(DASH_DISTANCE_M);
    expect(DASH_STYLES.leap.landingStrike).toBe(true);
    expect(DASH_STYLES.dash.landingStrike).toBe(false);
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

  it("R-21.3: stops at the first solid contact, within one capsule radius of the wall", () => {
    const wall = 4;
    const r = rig("blink", wall);
    r.tick(true);
    expect(r.body.playerX).toBeLessThanOrEqual(wall - PLAYER_CAPSULE_RADIUS_M + 1e-6);
    // Stepped in capsule-radius increments, so it can stop up to one radius short.
    expect(r.body.playerX).toBeGreaterThan(wall - 2 * PLAYER_CAPSULE_RADIUS_M - 1e-6);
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
});
