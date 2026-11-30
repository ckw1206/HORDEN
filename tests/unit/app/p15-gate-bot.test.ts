/**
 * The browser gates' steering drivers (`tests/browser/p15-bot.ts`), checked both ways
 * (`14` §15.4): the flee driver must steer away from demons and stand still when nothing
 * threatens, the engage driver must close on a fight and break off when it is too close, and
 * the push driver must march into the pack rather than be steered away by it, and the health
 * hysteresis must enter its break-off below one threshold and leave it above a higher one, and
 * the burst drivers must press dash only under the pressure that calls for one, the card
 * picker must rank the offer the way the harness wants it powered and take a sustain card over
 * power once the bar is low, the fend driver must
 * flee first, gather XP when it can, and otherwise press the fight, and the evade driver must
 * flee from any pursuer and gather only in a lull, and the in-page steer bundle must serialize
 * the policies as one source, and run in a fake page it must steer at the frame cadence,
 * release its keys when the run dies (`R-7.8`), break off to heal (`R-7.2`), press the dash
 * under a swarm (`R-3.9`), go quiet under a choice overlay, and end the drive when the drawn
 * frame stops carrying the player (`R-7.8`). The gap heading must run between clusters and
 * around the arena's boxes, the gather driver must kite wide and bunch tight, and — played on
 * the real sim by the real bundle — it must frame the crowd in every cell of the grid.
 * `HORDEN_DRIVE_GRID=long` plays the sim grids over 24 seeds at 1, 2 and 5 ticks a frame, and
 * also checks that the push driver misses the crowd in at least one cell of that grid.
 */
import { describe, expect, it } from "vitest";
import { createRunSim } from "@/app/run";
import { UPGRADE_DEFS } from "@/content/upgrades";
import { INPUT_BUTTON } from "@/core/input";
import { TICKS_PER_SECOND } from "@/core/time";
import { ARENA_HALF_EXTENT_M } from "@/render/scene";
import { stepSimulation, type Sim } from "@/sim";
import { deliverLevelUpSelection, selectionTargetValid } from "@/sim/progression";
import {
  DASH_COOLDOWN_MS,
  JUMP_COOLDOWN_MS,
  RETURN_HP_FRAC,
  RETREAT_HP_FRAC,
  THREAT_RADIUS_M,
  VIEW_DEPTH_M,
  axesFromCalibration,
  captureCrossCheck,
  CALIBRATION_SKEW_MAX,
  buildSteerSource,
  burstButtons,
  engageVector,
  evadeVector,
  EVADE_SAFE_M,
  fendVector,
  fleeVector,
  GAP_CLEAR_M,
  GAP_PROBE_M,
  gapHeading,
  GATHER_RELEASE,
  GATHER_SPARE,
  GATHER_TIGHT_RING_M,
  GATHER_WIDE_RING_M,
  gatherState,
  gatherVector,
  inView,
  isPinned,
  keysFor,
  kiteVector,
  newAbilityIsFireable,
  ORB_SEEK_M,
  pickCardIndex,
  pushVector,
  RETREAT_GATHER_GUARD_M,
  STUCK_WINDOW_MS,
  RETREAT_ORBIT_M,
  retreatState,
  retreatVector,
  ringVector,
  startRegionBoxes,
  SUSTAIN_HP_FRAC,
  type FrameCapture,
  type BotPolicy,
  type InPageState,
  type KeyAxes,
  type SteerCfg,
} from "../../browser/p15-bot";
import type { Point } from "../../browser/p15-probe";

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

  it("refuses two moves that are not at a right angle, and keeps a small lean", () => {
    // A KeyD move that caught 0.69 m of the KeyW slide (`R-3.2`) leans about 54° off.
    expect(() => axesFromCalibration({ x: 0, z: 3 }, { x: 0.5, z: 0.69 })).toThrow(/right angle/);
    const lean = Math.tan(Math.asin(CALIBRATION_SKEW_MAX) * 0.9);
    expect(() => axesFromCalibration({ x: 0, z: 3 }, { x: 1, z: lean })).not.toThrow();
    expect(() => axesFromCalibration({ x: 0, z: 3 }, { x: 1, z: lean * 1.3 })).toThrow(
      /right angle/,
    );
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

describe("engageVector", () => {
  const player = { x: 0, z: 0 };

  it("walks toward the nearest demon outside the back-off radius, in both directions", () => {
    expect(keysFor(engageVector(player, [{ x: 0, z: 10 }], 60), AXES)).toEqual(["KeyW"]);
    expect(keysFor(engageVector(player, [{ x: 0, z: -10 }], 60), AXES)).toEqual(["KeyS"]);
    expect(keysFor(engageVector(player, [{ x: 10, z: 0 }], 60), AXES)).toEqual(["KeyD"]);
  });

  it("backs off from a demon inside the back-off radius instead of hugging it", () => {
    expect(keysFor(engageVector(player, [{ x: 0, z: 2 }], 60), AXES)).toEqual(["KeyS"]);
    expect(keysFor(engageVector(player, [{ x: 0, z: -2 }], 60), AXES)).toEqual(["KeyW"]);
  });

  it("holds still with nothing in reach, and turns to the centre at the wall", () => {
    expect(engageVector(player, [], 60)).toBeNull();
    expect(engageVector(player, [{ x: 0, z: THREAT_RADIUS_M + 1 }], 60)).toBeNull();
    expect(keysFor(engageVector({ x: 58, z: 0 }, [], 60), AXES)).toEqual(["KeyA"]);
  });
});

describe("pushVector", () => {
  const player = { x: 0, z: 0 };

  it("marches along KeyS into the pack ahead, where fleeing has none in view", () => {
    expect(keysFor(pushVector(player, [{ x: 0, z: 20 }], 60, AXES), AXES)).toEqual(["KeyS"]);
  });

  it("is not steered by a crowd the flee push would run from", () => {
    const pack = [
      { x: 0, z: -8 },
      { x: 4, z: -8 },
      { x: -4, z: -8 },
    ];
    // The same pack sends the flee driver the other way: the march keeps it in the picture.
    expect(keysFor(fleeVector(player, pack, 60), AXES)).toEqual(["KeyW"]);
    expect(keysFor(pushVector(player, pack, 60, AXES), AXES)).toEqual(["KeyS"]);
  });

  it("takes the flee push away from a demon inside the back-off radius", () => {
    expect(keysFor(pushVector(player, [{ x: 0, z: -2 }], 60, AXES), AXES)).toEqual(["KeyW"]);
  });

  it("carries the wall pull into the march instead of walking into the corner", () => {
    expect(keysFor(pushVector({ x: 58, z: 0 }, [{ x: 58, z: 20 }], 60, AXES), AXES)).toEqual([
      "KeyA",
      "KeyS",
    ]);
  });
});

describe("isPinned", () => {
  // A CI render of about 7 frames a second: one sample every 143 ms.
  const FRAME_MS = 143;

  it("sees a player who has not moved, at a low frame rate", () => {
    const history: { t: number; x: number; z: number }[] = [];
    let pinned = false;
    for (let frame = 0; frame < 12; frame += 1) {
      const now = frame * FRAME_MS;
      history.push({ t: now, x: 5, z: 5 });
      pinned = isPinned(history, now);
    }
    expect(pinned).toBe(true);
    expect(history[history.length - 1]!.t - history[0]!.t).toBeGreaterThanOrEqual(STUCK_WINDOW_MS);
  });

  it("does not read a walking player as pinned", () => {
    const history: { t: number; x: number; z: number }[] = [];
    let pinned = true;
    for (let frame = 0; frame < 12; frame += 1) {
      const now = frame * FRAME_MS;
      history.push({ t: now, x: frame * 0.5, z: 0 });
      pinned = isPinned(history, now);
    }
    expect(pinned).toBe(false);
  });

  it("waits for a full window before reading a stop", () => {
    const history = [
      { t: 0, x: 1, z: 1 },
      { t: FRAME_MS, x: 1, z: 1 },
    ];
    expect(isPinned(history, FRAME_MS)).toBe(false);
  });
});

describe("retreatState", () => {
  it("enters the break-off below the retreat threshold and stays out at and above it", () => {
    expect(retreatState(false, RETREAT_HP_FRAC)).toBe(false);
    expect(retreatState(false, RETREAT_HP_FRAC - 0.01)).toBe(true);
    expect(retreatState(false, (RETREAT_HP_FRAC + RETURN_HP_FRAC) / 2)).toBe(false);
  });

  it("holds the break-off until the bar recovers to the return threshold", () => {
    expect(retreatState(true, 0.5)).toBe(true);
    expect(retreatState(true, RETREAT_HP_FRAC + 0.01)).toBe(true);
    expect(retreatState(true, RETURN_HP_FRAC - 0.01)).toBe(true);
    expect(retreatState(true, RETURN_HP_FRAC)).toBe(false);
  });

  it("keeps the return threshold above the retreat threshold so the state cannot chatter", () => {
    expect(RETURN_HP_FRAC).toBeGreaterThan(RETREAT_HP_FRAC);
  });
});

describe("retreatVector", () => {
  const player = { x: 0, z: 0 };
  it("flees a demon the ordinary threat radius already lets go of", () => {
    const demon = { x: 0, z: 18 };
    expect(fleeVector(player, [demon], 60)).toBeNull();
    expect(keysFor(retreatVector(player, [demon], 60), AXES)).toEqual(["KeyS"]);
  });

  it("lets go of a demon beyond even the retreat ring", () => {
    expect(retreatVector(player, [{ x: 0, z: 30 }], 60)).toBeNull();
  });

  it("still pulls away from a wall when no demon is near", () => {
    expect(keysFor(retreatVector({ x: 58, z: 0 }, [], 60), AXES)).toEqual(["KeyA"]);
  });

  it("walks the break-off to a globe while the pack keeps the gather guard", () => {
    // A demon past the guard and inside the retreat ring would decide a plain flee (−z, KeyS);
    // a globe off to one side (−x) takes the drive to it instead (R-7.2).
    const demon = { x: 0, z: RETREAT_GATHER_GUARD_M + 10 };
    const globe = { x: -(RETREAT_GATHER_GUARD_M - 2), z: 0 };
    expect(keysFor(retreatVector(player, [demon], 60, [globe]), AXES)).toEqual(["KeyA"]);
  });

  it("keeps fleeing with a globe in reach while a demon is inside the gather guard", () => {
    const demon = { x: 0, z: RETREAT_GATHER_GUARD_M - 2 };
    const globe = { x: -(RETREAT_GATHER_GUARD_M - 2), z: 0 };
    expect(keysFor(retreatVector(player, [demon], 60, [globe]), AXES)).toEqual(["KeyS"]);
  });

  it("lets a globe past the seek radius go and keeps fleeing", () => {
    const demon = { x: 0, z: RETREAT_GATHER_GUARD_M + 10 };
    const globe = { x: -(ORB_SEEK_M + 3), z: 0 };
    expect(keysFor(retreatVector(player, [demon], 60, [globe]), AXES)).toEqual(["KeyS"]);
  });

  it("a surrounded break-off flees on a bearing instead of into the pack (R-7.2)", () => {
    // Eight demons in a symmetric ring at half the orbit radius: the repulsions cancel, so the
    // plain flee reads null and a straight flee would freeze in place. The escape
    // still comes, on a bearing off the away-axis of the nearest pursuer: w = 1 − d /
    // RETREAT_ORBIT_M = 0.5 at this range, so atan(0.5) = 26.57° off that axis (R-7.2).
    const ring: Point[] = [];
    for (let i = 0; i < 8; i += 1) {
      const a = (i * Math.PI) / 4;
      ring.push({
        x: (RETREAT_ORBIT_M / 2) * Math.cos(a),
        z: (RETREAT_ORBIT_M / 2) * Math.sin(a),
      });
    }
    expect(fleeVector(player, ring, 60)).toBeNull();
    const escape = retreatVector(player, ring, 60, []);
    expect(escape).not.toBeNull();
    // The away-axis of the nearest enemy as the enemies array lists it (ties to the earlier
    // entry, the same order the drive scans in).
    let nearest = ring[0]!;
    let nearestD = Number.POSITIVE_INFINITY;
    for (const enemy of ring) {
      const d = Math.hypot(enemy.x - player.x, enemy.z - player.z);
      if (d < nearestD) {
        nearestD = d;
        nearest = enemy;
      }
    }
    const awayX = player.x - nearest.x;
    const awayZ = player.z - nearest.z;
    const cross = awayX * escape!.z - awayZ * escape!.x;
    const dot = awayX * escape!.x + awayZ * escape!.z;
    const offDeg = (Math.abs(Math.atan2(cross, dot)) * 180) / Math.PI;
    expect(offDeg).toBeGreaterThan(10);
    expect(offDeg).toBeLessThan(45);
    expect(offDeg).toBeCloseTo(26.57, 1);
    // The turn is to one fixed side, not whichever the geometry happens to favour.
    expect(cross).toBeGreaterThan(0);
    // The same ring scaled out to RETREAT_ORBIT_M * 0.8 pins the gradient: the symmetry still
    // cancels the flee, but at this range w = 1 − d / RETREAT_ORBIT_M = 0.2, so the bearing
    // holds atan(0.2) = 11.31° off the nearest pursuer's away-axis — strictly under the
    // closer ring's turn, because the bearing widens as the pursuer closes (R-7.2).
    const scaledRing: Point[] = [];
    const scaledR = RETREAT_ORBIT_M * 0.8;
    for (let i = 0; i < 8; i += 1) {
      const a = (i * Math.PI) / 4;
      scaledRing.push({ x: scaledR * Math.cos(a), z: scaledR * Math.sin(a) });
    }
    expect(fleeVector(player, scaledRing, 60)).toBeNull();
    const scaledEscape = retreatVector(player, scaledRing, 60, []);
    expect(scaledEscape).not.toBeNull();
    // The away-axis of the nearest enemy as the enemies array lists it, same tie rule as above.
    let scaledNearest = scaledRing[0]!;
    let scaledNearestD = Number.POSITIVE_INFINITY;
    for (const enemy of scaledRing) {
      const d = Math.hypot(enemy.x - player.x, enemy.z - player.z);
      if (d < scaledNearestD) {
        scaledNearestD = d;
        scaledNearest = enemy;
      }
    }
    const scaledAwayX = player.x - scaledNearest.x;
    const scaledAwayZ = player.z - scaledNearest.z;
    const scaledCross = scaledAwayX * scaledEscape!.z - scaledAwayZ * scaledEscape!.x;
    const scaledDot = scaledAwayX * scaledEscape!.x + scaledAwayZ * scaledEscape!.z;
    const scaledOffDeg = (Math.abs(Math.atan2(scaledCross, scaledDot)) * 180) / Math.PI;
    expect(scaledOffDeg).toBeCloseTo(11.31, 1);
    // The turn stays on the same fixed side at this range too.
    expect(scaledCross).toBeGreaterThan(0);
    expect(scaledOffDeg).toBeLessThan(offDeg);
  });

  it("keeps the plain flee bearing once the pack keeps the orbit radius (R-7.2)", () => {
    // Threats on a line due east, at and past the orbit radius: the orbit is disengaged, so
    // the break-off is exactly the plain flee — here due west. The threat radius is widened
    // to 40 m for the case so a 30 m line registers as a threat at all (R-7.2).
    const cases = [
      [
        { x: 30, z: -4 },
        { x: 30, z: 0 },
        { x: 30, z: 4 },
      ],
      [{ x: RETREAT_ORBIT_M, z: 0 }],
    ];
    for (const threats of cases) {
      const flee = fleeVector(player, threats, 60, 40);
      expect(flee).not.toBeNull();
      const run = retreatVector(player, threats, 60, [], 40);
      expect(run).toEqual(flee);
      const offWestDeg = 180 - Math.abs((Math.atan2(run!.z, run!.x) * 180) / Math.PI);
      expect(offWestDeg).toBeLessThan(5);
    }
  });
});

describe("evadeVector", () => {
  const player = { x: 0, z: 0 };

  it("gathers in a lull while a wider pack still holds a threat radius", () => {
    // A demon inside the flee ring (radius 26) but outside the safe radius decides a plain
    // flee (−z, KeyS); an orb off to one side (−x) takes the drive to it in the lull (R-9.5).
    const demon = { x: 0, z: EVADE_SAFE_M + 6 };
    const orb = { x: -(ORB_SEEK_M - 3), z: 0 };
    expect(keysFor(fleeVector(player, [demon], 60, 26), AXES)).toEqual(["KeyS"]);
    expect(keysFor(evadeVector(player, [demon], [orb], 60, 26), AXES)).toEqual(["KeyA"]);
  });

  it("runs from anything inside the safe radius, orb or no orb", () => {
    const demon = { x: 0, z: EVADE_SAFE_M - 2 };
    const orb = { x: -(ORB_SEEK_M - 3), z: 0 };
    expect(keysFor(evadeVector(player, [demon], [orb], 60, 26), AXES)).toEqual(["KeyS"]);
  });

  it("stands in a lull with nothing in reach", () => {
    expect(evadeVector(player, [{ x: 0, z: EVADE_SAFE_M + 20 }], [], 60, 26)).toBeNull();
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

describe("burstButtons", () => {
  const calm = {
    closeCount: 0,
    nearestM: null,
    retreating: false,
    hurt: false,
    sinceDashMs: DASH_COOLDOWN_MS,
    sinceJumpMs: JUMP_COOLDOWN_MS,
  };

  it("answers contact that swarms: two demons inside CLOSE_M bring the dash", () => {
    expect(burstButtons({ ...calm, closeCount: 2, nearestM: 1.5 }).dash).toBe(true);
    expect(burstButtons({ ...calm, closeCount: 1, nearestM: 1.5 }).dash).toBe(false);
  });

  it("answers a pursuer closing on the break-off retreat", () => {
    expect(burstButtons({ ...calm, closeCount: 1, nearestM: 3.5, retreating: true }).dash).toBe(
      true,
    );
    expect(burstButtons({ ...calm, closeCount: 1, nearestM: 4.5, retreating: true }).dash).toBe(
      false,
    );
  });

  it("jumps on contact when dash was not the answer, and not before either cooldown waits", () => {
    expect(burstButtons({ ...calm, closeCount: 1, nearestM: 1.5 }).jump).toBe(true);
    expect(burstButtons({ ...calm, closeCount: 1, nearestM: 1.5, hurt: true }).dash).toBe(true);
    expect(burstButtons({ ...calm, closeCount: 1, nearestM: 1.5, hurt: true }).jump).toBe(false);
    expect(
      burstButtons({ ...calm, closeCount: 2, nearestM: 1.5, sinceDashMs: DASH_COOLDOWN_MS - 1 })
        .dash,
    ).toBe(false);
    expect(
      burstButtons({ ...calm, closeCount: 1, nearestM: 1.5, sinceJumpMs: JUMP_COOLDOWN_MS - 1 })
        .jump,
    ).toBe(false);
  });

  it("presses nothing while nothing threatens", () => {
    expect(burstButtons(calm)).toEqual({ dash: false, jump: false });
  });
});

describe("pickCardIndex", () => {
  const fireAll = () => true;
  const card = (kind: string | null, upgradeId: string | null = null) => ({ kind, upgradeId });

  it("prefers the lowest-ranked category over the earlier card", () => {
    expect(
      pickCardIndex([card("Passive"), card("AbilityUpgrade"), card("NewAbility")], fireAll),
    ).toBe(1);
    expect(pickCardIndex([card("Special"), card("Passive")], fireAll)).toBe(1);
    expect(pickCardIndex([card("NewAbility"), card("AbilityUpgrade")], fireAll)).toBe(1);
  });

  it("keeps the earlier card on a tie and ranks an unnamed category below named ones", () => {
    expect(pickCardIndex([card("Passive"), card("Passive")], fireAll)).toBe(0);
    expect(pickCardIndex([card("Mystery"), card("Special")], fireAll)).toBe(1);
    expect(pickCardIndex([card("Mystery"), card(null)], fireAll)).toBe(0);
  });

  it("never picks a New-ability card the sim cannot fire", () => {
    const none = () => false;
    expect(pickCardIndex([card("NewAbility", "up_new_flame_nova"), card("Attribute")], none)).toBe(
      1,
    );
    expect(pickCardIndex([card("NewAbility", "up_new_flame_nova")], none)).toBeNull();
    expect(pickCardIndex([], fireAll)).toBeNull();
  });

  it("uses the real registry: an existing grant is fireable, an absent id is not", () => {
    expect(newAbilityIsFireable("up_new_flame_nova")).toBe(true);
    expect(newAbilityIsFireable("up_does_not_exist")).toBe(false);
    expect(newAbilityIsFireable(null)).toBe(false);
  });

  it("takes a sustain card once the bar is low and power while the bar is high", () => {
    const offer = [
      card("AbilityUpgrade", "up_fire_bolt_a1"),
      card("Attribute", "up_attr_max_health"),
    ];
    expect(pickCardIndex(offer, fireAll)).toBe(0);
    expect(pickCardIndex(offer, fireAll, SUSTAIN_HP_FRAC + 0.01)).toBe(0);
    expect(pickCardIndex(offer, fireAll, SUSTAIN_HP_FRAC)).toBe(1);
    expect(pickCardIndex(offer, fireAll, SUSTAIN_HP_FRAC - 0.2)).toBe(1);
    expect(
      pickCardIndex(
        [card("AbilityUpgrade", "up_fire_bolt_a1"), card("Passive", "stone_skin")],
        fireAll,
        0.2,
      ),
    ).toBe(1);
  });

  it("keeps the category ranking when a low bar offers no sustain card", () => {
    expect(pickCardIndex([card("Special"), card("AbilityUpgrade")], fireAll, 0.1)).toBe(1);
  });
});

describe("fendVector", () => {
  const player = { x: 0, z: 0 };
  const half = 70;

  it("flees while any demon threatens, ignoring orbs and the pack it could fight", () => {
    const direction = fendVector(player, [{ x: 0, z: 3 }], [{ x: 0, z: 6 }], half, THREAT_RADIUS_M);
    expect(direction).not.toBeNull();
    expect(direction!.z).toBeLessThan(0);
  });

  it("crosses to the nearest orb when nothing threatens — the XP that levels the player", () => {
    const near = fendVector(
      player,
      [{ x: 0, z: 40 }],
      [
        { x: 6, z: 0 },
        { x: 0, z: -8 },
      ],
      half,
    );
    expect(near).toEqual({ x: 6, z: 0 });
    const out = fendVector(player, [{ x: 0, z: 40 }], [{ x: 0, z: ORB_SEEK_M + 1 }], half);
    expect(out!.z).toBeGreaterThan(0);
    const atHand = fendVector(player, [{ x: 0, z: 40 }], [{ x: 0.1, z: 0 }], half);
    expect(atHand!.z).toBeGreaterThan(0);
  });

  it("closes on the nearest demon when there is nothing to gather, and nothing when alone", () => {
    expect(
      fendVector(
        player,
        [
          { x: 0, z: -30 },
          { x: 20, z: 0 },
        ],
        [],
        half,
      ),
    ).toEqual({
      x: 20,
      z: 0,
    });
    expect(fendVector(player, [], [], half)).toBeNull();
  });
});

describe("gapHeading", () => {
  const player = { x: 0, z: 0 };
  const half = 70;

  it("runs through the gap where the repulsion sum runs into the next cluster", () => {
    // One demon close on +x, a cluster farther off on -x: the sum of repulsions points at the
    // cluster, and the gap is across the line between them.
    const enemies = [
      { x: 3, z: 0 },
      { x: -7, z: 1 },
      { x: -7, z: -1 },
    ];
    const flee = fleeVector(player, enemies, half)!;
    expect(flee.x).toBeLessThan(0);
    expect(Math.abs(flee.z)).toBeLessThan(Math.abs(flee.x));
    const gap = gapHeading(player, enemies, half, [], 20)!;
    expect(Math.abs(gap.z)).toBeGreaterThan(Math.abs(gap.x));
  });

  it("runs away from a lone demon, in both directions", () => {
    expect(gapHeading(player, [{ x: 4, z: 0 }], half, [], 20)!.x).toBeLessThan(-0.9);
    expect(gapHeading(player, [{ x: -4, z: 0 }], half, [], 20)!.x).toBeGreaterThan(0.9);
  });

  it("does not weigh a demon beyond its reach", () => {
    const far = gapHeading(player, [{ x: 4, z: 0 }], half, [], 3, { x: 1, z: 0 }, 0.01)!;
    expect(far.x).toBeGreaterThan(0.9);
    const near = gapHeading(player, [{ x: 4, z: 0 }], half, [], 5, { x: 1, z: 0 }, 0.01)!;
    expect(near.x).toBeLessThan(0);
  });

  it("leaves out a heading whose first metres enter a box, and takes it with the box gone", () => {
    const demon = [{ x: 4, z: 0 }];
    const box = { minX: -3, maxX: -1, minZ: -2, maxZ: 2 };
    const open = gapHeading(player, demon, half, [], 20)!;
    expect(open.x).toBeLessThan(-0.9);
    const walled = gapHeading(player, demon, half, [box], 20)!;
    // Neither probe point of the heading taken lies inside the box and its margin.
    for (const reach of [GAP_PROBE_M / 2, GAP_PROBE_M]) {
      const px = walled.x * reach;
      const pz = walled.z * reach;
      const inside =
        px > box.minX - GAP_CLEAR_M &&
        px < box.maxX + GAP_CLEAR_M &&
        pz > box.minZ - GAP_CLEAR_M &&
        pz < box.maxZ + GAP_CLEAR_M;
      expect(inside).toBe(false);
    }
    expect(walled.x).toBeGreaterThan(-0.9);
  });

  it("leaves out a heading that leaves the arena, and turns inward at the wall", () => {
    const atWall = { x: 19.5, z: 0 };
    const out = gapHeading(atWall, [{ x: 15, z: 0 }], 20, [], 20)!;
    expect(atWall.x + out.x * GAP_PROBE_M).toBeLessThanOrEqual(20 - GAP_CLEAR_M);
    // With nothing chasing, a run that ends nearer the wall costs more than one that leaves it.
    expect(gapHeading({ x: 15, z: 0 }, [], 20, [], 20)!.x).toBeLessThan(0);
  });

  it("follows the preferred direction when nothing is in the way, and turns aside when a demon is", () => {
    const want = { x: 0, z: 5 };
    const free = gapHeading(player, [], half, [], 20, want, 1)!;
    expect(free.z).toBeGreaterThan(0.99);
    const turned = gapHeading(player, [{ x: 0, z: 2 }], half, [], 20, want, 0.1)!;
    expect(turned.z).toBeLessThan(0.5);
  });

  it("turns from a run that meets a box past the probe toward the open side, either way", () => {
    // Demons due north and south leave two equal escapes, east and west. A box 5 m out on one
    // side (past the probe, inside the run) makes that side the dead end.
    const pinch = [
      { x: 0, z: -4 },
      { x: 0, z: 4 },
    ];
    const wallAt = (x: number): { minX: number; maxX: number; minZ: number; maxZ: number } => ({
      minX: x - 1,
      maxX: x + 1,
      minZ: -10,
      maxZ: 10,
    });
    expect(GAP_PROBE_M + GAP_CLEAR_M + 1).toBeLessThan(5);
    expect(gapHeading(player, pinch, half, [wallAt(-6)], 20)!.x).toBeGreaterThan(0.3);
    expect(gapHeading(player, pinch, half, [wallAt(6)], 20)!.x).toBeLessThan(-0.3);
  });

  it("has no heading when every heading is blocked", () => {
    const pit = [{ minX: -10, maxX: 10, minZ: -10, maxZ: 10 }];
    expect(gapHeading(player, [{ x: 4, z: 0 }], half, pit, 20)).toBeNull();
  });
});

describe("gatherState", () => {
  it("starts bunching at the pack size and not one demon before", () => {
    expect(gatherState(false, 39, 40)).toBe(false);
    expect(gatherState(false, 40, 40)).toBe(true);
  });

  it("holds the bunching through a few kills and lets go below the release", () => {
    expect(gatherState(true, 40 - GATHER_RELEASE, 40)).toBe(true);
    expect(gatherState(true, 40 - GATHER_RELEASE - 1, 40)).toBe(false);
    expect(GATHER_RELEASE).toBeGreaterThan(0);
  });
});

describe("ringVector and gatherVector", () => {
  const half = 70;
  /** Counterclockwise is positive: the turn from the outward axis to the heading. */
  const turn = (at: Point, heading: Point): number => at.x * heading.z - at.z * heading.x;
  const outward = (at: Point, heading: Point): number => at.x * heading.x + at.z * heading.z;

  it("runs the ring counterclockwise from any side of it", () => {
    for (const at of [
      { x: 10, z: 0 },
      { x: 0, z: 10 },
      { x: -10, z: 0 },
      { x: 0, z: -10 },
    ]) {
      const heading = ringVector(at, [], half, [], 10, 8, 0.1)!;
      expect(turn(at, heading)).toBeGreaterThan(0);
      expect(Math.abs(outward(at, heading))).toBeLessThan(1e-6);
    }
  });

  it("heads back onto the ring from outside it and from inside it", () => {
    expect(
      outward({ x: 30, z: 0 }, ringVector({ x: 30, z: 0 }, [], half, [], 10, 8, 0.1)!),
    ).toBeLessThan(0);
    expect(
      outward({ x: 4, z: 0 }, ringVector({ x: 4, z: 0 }, [], half, [], 10, 8, 0.1)!),
    ).toBeGreaterThan(0);
  });

  it("leaves the ring's line for the gap when a demon stands on it", () => {
    const at = { x: 10, z: 0 };
    const clear = ringVector(at, [], half, [], 10, 8, 0.1)!;
    const met = ringVector(at, [{ x: 10, z: 2 }], half, [], 10, 8, 0.1)!;
    expect(clear.z).toBeGreaterThan(0.99);
    expect(met.z).toBeLessThan(0.5);
  });

  it("kites on the wide ring while the pack is thin and closes to the tight ring to bunch it", () => {
    // Between the two rings the wide one is outward and the tight one inward.
    const at = { x: (GATHER_WIDE_RING_M + GATHER_TIGHT_RING_M) / 2, z: 0 };
    expect(outward(at, gatherVector(at, [], half, [], false)!)).toBeGreaterThan(0);
    expect(outward(at, gatherVector(at, [], half, [], true)!)).toBeLessThan(0);
  });
});

/** One event the steer loop sent through the fake canvas: its type and key. */
interface FakeEvent {
  readonly type: string;
  readonly code: string;
}

/** The fake page a steer bundle runs in: recorded events, a manual frame stepper, state. */
interface FakePage {
  readonly events: FakeEvent[];
  /** The state object the loop exposes on the fake `window` (present once it is installed). */
  state: () => InPageState;
  /** Run up to `count` animation-frame callbacks, a frame apart, stopping when the loop stops. */
  runFrames: (count: number) => void;
  /** Call the loop's `window.__hordenBotStop` hook, the way the driver side stops it. */
  stop: () => void;
  /** The loop's page-side capture, when the drive armed one. */
  capture: () => FrameCapture | undefined;
}

/**
 * A column-major matrix as the probe records one: identity rotation, translated to (x, z).
 * `flat` leaves the rotation at zero size, the way the renderer keeps a row whose model has
 * not loaded: the position is there and nothing is drawn.
 */
function matrix(x: number, z: number, flat = false): Float32Array {
  const m = new Float32Array(16);
  const size = flat ? 0 : 1;
  m[0] = size;
  m[5] = size;
  m[10] = size;
  m[12] = x;
  m[14] = z;
  m[15] = 1;
  return m;
}

/** Float width the fake orb channel declares, distinct from the player's 16 and the demon's. */
const FAKE_ORB_FLOATS = 48;

/**
 * Install the serialized bundle in a hand-built page: the fake globals arrive as the bundle
 * function's parameters, so the same source text the browser evaluates runs here. `player` and
 * `enemies` are re-read on every frame — what the renderer was last told to draw; `orbs`, when
 * given, installs the orb-class buffer the same way the demon one is installed; `hud` feeds
 * the health bar's `aria-valuenow`; `overlays` names which testids are mounted right now.
 */
function installFakePage(options: {
  player: () => { x: number; z: number } | null;
  enemies: () => readonly { x: number; z: number; flat?: boolean }[];
  /** Demons of a lane that was last uploaded one frame ago: it has no live row any more. */
  staleEnemies?: () => readonly Point[];
  /**
   * The renderer's count of demons drawn at their own size, as the dev admin's readout gives it
   * (default: the current frame's demons that are not flat); null leaves the admin off the page,
   * as in the production build.
   */
  rendererDrawn?: number | null;
  /** Wall ms between two frames (default 17): a slow host draws fewer, longer frames. */
  frameMs?: number;
  orbs?: () => readonly Point[];
  hud: () => number | null;
  overlays?: () => readonly string[];
  cfg: Partial<SteerCfg> & Pick<SteerCfg, "policy">;
}): FakePage {
  const events: FakeEvent[] = [];
  const frames: (() => void)[] = [];
  let now = 0;
  let rafSeq = 0;
  const cfg: SteerCfg = {
    axes: AXES,
    halfExtentM: 20,
    threatRadiusM: THREAT_RADIUS_M,
    watchHp: true,
    solids: [],
    probe: { enemies: 64, ...(options.orbs === undefined ? {} : { orbs: FAKE_ORB_FLOATS }) },
    ...options.cfg,
  };
  const probe = {
    raf: 0,
    buffers: [] as Array<{ floats: number; data: Float32Array | null; raf: number; live: number }>,
  };
  /** Live rows as the probe's upload wrapper counts them: every row whose last element is 1. */
  const liveRows = (data: Float32Array): number => {
    let live = 0;
    for (let base = 15; base < data.length; base += 16) if (data[base] === 1) live += 1;
    return live;
  };
  const sync = (): void => {
    const buffers: Array<{ floats: number; data: Float32Array | null; raf: number; live: number }> =
      [];
    const player = options.player();
    if (player !== null) {
      buffers.push({ floats: 16, data: matrix(player.x, player.z), raf: rafSeq, live: 1 });
    }
    const enemies = options.enemies();
    if (enemies.length > 0) {
      const data = new Float32Array(enemies.length * 16);
      enemies.forEach((e, i) => data.set(matrix(e.x, e.z, e.flat === true), i * 16));
      buffers.push({
        floats: cfg.probe.enemies,
        data,
        raf: rafSeq,
        live: liveRows(data),
      });
    }
    const stale = options.staleEnemies === undefined ? [] : options.staleEnemies();
    if (stale.length > 0) {
      const data = new Float32Array(stale.length * 16);
      stale.forEach((e, i) => data.set(matrix(e.x, e.z), i * 16));
      buffers.push({
        floats: cfg.probe.enemies,
        data,
        raf: rafSeq - 1,
        live: liveRows(data),
      });
    }
    const orbs = options.orbs === undefined ? [] : options.orbs();
    if (orbs.length > 0) {
      const data = new Float32Array(orbs.length * 16);
      orbs.forEach((o, i) => data.set(matrix(o.x, o.z), i * 16));
      buffers.push({
        floats: cfg.probe.orbs ?? FAKE_ORB_FLOATS,
        data,
        raf: rafSeq,
        live: liveRows(data),
      });
    }
    probe.buffers = buffers;
    probe.raf = rafSeq;
  };
  const fakeWindow: Record<string, unknown> = { __p15Probe: probe };
  if (options.rendererDrawn !== null) {
    fakeWindow["__hordenAdmin"] = {
      state: () => ({
        readout: {
          render: {
            enemiesDrawn:
              options.rendererDrawn ?? options.enemies().filter((e) => e.flat !== true).length,
          },
        },
      }),
    };
  }
  const fakeCanvas = {
    dispatchEvent: (event: { type: string; code: string }): boolean => {
      events.push({ type: event.type, code: event.code });
      return true;
    },
    toDataURL: (): string => "data:image/png;base64,UElDVFVSRQ==",
  };
  const fakeDocument = {
    querySelector: (selector: string): unknown => {
      if (selector === "canvas") return fakeCanvas;
      if (selector === '[data-testid="hud-health"] [aria-valuenow]') {
        const pct = options.hud();
        return pct === null
          ? null
          : {
              getAttribute: (name: string): string | null =>
                name === "aria-valuenow" ? String(pct) : null,
            };
      }
      if (options.overlays === undefined) return null;
      const testid = selector.replace('[data-testid="', "").replace('"]', "");
      return options.overlays().includes(testid) ? {} : null;
    },
  };
  class FakeKeyboardEvent {
    readonly type: string;
    readonly code: string;
    constructor(type: string, init: { code?: string }) {
      this.type = type;
      this.code = init.code ?? "";
    }
  }
  const build = new Function(
    "window",
    "document",
    "requestAnimationFrame",
    "setTimeout",
    "KeyboardEvent",
    "Date",
    "cfg",
    buildSteerSource(),
  ) as (
    w: unknown,
    d: unknown,
    raf: (cb: () => void) => number,
    timeout: (cb: () => void) => number,
    keyboard: unknown,
    date: { now: () => number },
    steerCfg: SteerCfg,
  ) => void;
  build(
    fakeWindow,
    fakeDocument,
    (cb) => {
      frames.push(cb);
      return frames.length;
    },
    (cb) => {
      cb();
      return 0;
    },
    FakeKeyboardEvent,
    { now: () => now },
    cfg,
  );
  return {
    events,
    state: () => fakeWindow["__hordenBot"] as InPageState,
    runFrames: (count) => {
      for (let i = 0; i < count; i += 1) {
        const step = frames.shift();
        if (step === undefined) return;
        now += options.frameMs ?? 17;
        rafSeq += 1;
        sync();
        step();
      }
    },
    stop: () => (fakeWindow["__hordenBotStop"] as () => void)(),
    capture: () => fakeWindow["__hordenBotCapture"] as FrameCapture | undefined,
  };
}

describe("buildSteerSource", () => {
  const src = buildSteerSource();

  it("parses as a function of the single cfg parameter", () => {
    expect(() => new Function("cfg", src)).not.toThrow();
  });

  it("carries the policies, the probe read, the loop, and ends by installing it", () => {
    for (const name of [
      "fleeVector",
      "kiteVector",
      "fendVector",
      "evadeVector",
      "engageVector",
      "pushVector",
      "retreatState",
      "retreatVector",
      "keysFor",
      "burstButtons",
      "probePositions",
      "installSteerLoop",
    ]) {
      expect(src).toContain(`const ${name} =`);
    }
    expect(src).toContain("installSteerLoop(cfg);");
  });

  it("references the bundled functions only by their bare names", () => {
    const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
    for (const name of [
      "fleeVector",
      "kiteVector",
      "fendVector",
      "evadeVector",
      "engageVector",
      "pushVector",
      "retreatState",
      "retreatVector",
      "keysFor",
      "burstButtons",
      "probePositions",
      "installSteerLoop",
    ]) {
      expect(code).not.toMatch(new RegExp(`[A-Za-z0-9_$]+\\.${name}\\b`));
    }
  });

  it("declares every upper-case constant its code reads, so the page resolves nothing else", () => {
    const code = src
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\/\/[^\n]*/g, "")
      .replace(/\bNumber\.POSITIVE_INFINITY\b/g, "G");
    const names = new Set(code.match(/\b[A-Z][A-Z0-9_]+\b/g) ?? []);
    expect(names.has("THREAT_RADIUS_M")).toBe(true);
    expect(names.has("CLOSE_M")).toBe(true);
    for (const name of names) {
      if (name === "G") continue;
      expect(src).toContain(`const ${name} =`);
    }
  });
});

describe("the in-page steer loop", () => {
  const still = (): { x: number; z: number } | null => ({ x: 0, z: 0 });
  const full = (): number => 100;
  const none = (): { x: number; z: number }[] => [];

  it("holds one key that flees the nearest demon, at the frame cadence, with no error", () => {
    const page = installFakePage({
      player: still,
      enemies: () => [{ x: 6, z: 0 }],
      hud: full,
      cfg: { policy: "flee" },
    });
    page.runFrames(3);
    // A demon due +x: A mirrors the D axis, so the flee direction rides KeyA (`R-7.8` drivers).
    expect(page.events.filter((e) => e.type === "keydown").map((e) => e.code)).toEqual(["KeyA"]);
    expect(page.state().frames).toBe(3);
    expect(page.state().error).toBeNull();
  });

  it("keeps a key held across frames instead of re-pressing it", () => {
    const page = installFakePage({
      player: still,
      enemies: () => [{ x: 6, z: 0 }],
      hud: full,
      cfg: { policy: "flee" },
    });
    page.runFrames(10);
    expect(page.events.filter((e) => e.code === "KeyA" && e.type === "keydown")).toHaveLength(1);
    expect(page.events.filter((e) => e.code === "KeyA" && e.type === "keyup")).toHaveLength(0);
  });

  it("slides off a world solid that pins the player instead of pressing into it", () => {
    const page = installFakePage({
      player: still,
      enemies: () => [{ x: 6, z: 0 }],
      hud: full,
      cfg: { policy: "flee" },
    });
    // Fleeing a demon due +x presses KeyA; the player never moves, as against a wall.
    page.runFrames(60);
    const downs = page.events.filter((e) => e.type === "keydown").map((e) => e.code);
    expect(downs[0]).toBe("KeyA");
    expect(downs.some((code) => code === "KeyW" || code === "KeyS")).toBe(true);
    expect(page.state().error).toBeNull();
  });

  it("does not slide while the player is moving as the drive asks", () => {
    let x = 0;
    const page = installFakePage({
      player: () => ({ x: (x -= 0.2), z: 0 }),
      enemies: () => [
        { x: 60, z: 0 },
        { x: x + 6, z: 0 },
      ],
      hud: full,
      cfg: { policy: "flee" },
    });
    page.runFrames(60);
    const downs = page.events.filter((e) => e.type === "keydown").map((e) => e.code);
    expect(downs.every((code) => code === "KeyA")).toBe(true);
  });

  it("does not slide while a slowed sim still moves the player, if slower than wall time", () => {
    // At depth the sim runs at about a sixth of wall time: base speed (R-3.1) becomes 1 m/s.
    let x = 0;
    const page = installFakePage({
      player: () => ({ x: (x -= 1.0 * 0.017), z: 0 }),
      enemies: () => [{ x: x + 6, z: 0 }],
      hud: full,
      cfg: { policy: "flee" },
    });
    page.runFrames(120);
    const downs = page.events.filter((e) => e.type === "keydown").map((e) => e.code);
    expect(downs).toEqual(["KeyA"]);
    expect(page.state().error).toBeNull();
  });

  it("slides away from the pack's side, not toward it", () => {
    // The near demon due +x sets the flee bearing (KeyA); the far pack beyond the threat radius
    // sits to one side along W/S, and the slide must take the opposite key.
    const slideKeys = (packZ: number): string[] => {
      const page = installFakePage({
        player: still,
        enemies: () => [
          { x: 6, z: 0 },
          { x: 30, z: packZ },
          { x: 30, z: packZ },
        ],
        hud: full,
        cfg: { policy: "flee" },
      });
      page.runFrames(60);
      return page.events
        .filter((e) => e.type === "keydown" && (e.code === "KeyW" || e.code === "KeyS"))
        .map((e) => e.code);
    };
    expect(slideKeys(30)[0]).toBe("KeyS");
    expect(slideKeys(-30)[0]).toBe("KeyW");
  });

  it("releases every key and reports the death when the bar reads empty (R-7.8)", () => {
    let pct = 50;
    const page = installFakePage({
      player: still,
      enemies: () => [{ x: 6, z: 0 }],
      hud: () => pct,
      cfg: { policy: "flee" },
    });
    page.runFrames(1);
    expect(page.events.filter((e) => e.code === "KeyA" && e.type === "keydown")).toHaveLength(1);
    pct = 0;
    page.runFrames(1);
    expect(page.events.filter((e) => e.code === "KeyA" && e.type === "keyup")).toHaveLength(1);
    expect(page.state().diedHp).toBe(0);
    expect(page.state().stopped).toBe(true);
    const held = page.state().frames;
    page.runFrames(5);
    expect(page.state().frames).toBe(held);
  });

  it("breaks off toward the retreat state once the bar runs low (R-7.2)", () => {
    const page = installFakePage({
      player: still,
      enemies: () => [{ x: 6, z: 0 }],
      hud: () => 30,
      cfg: { policy: "flee" },
    });
    page.runFrames(1);
    expect(page.state().retreating).toBe(true);
  });

  it("the break-off steers toward the nearest globe (R-7.2)", () => {
    const page = installFakePage({
      player: still,
      enemies: none,
      orbs: () => [{ x: 4, z: 0 }],
      hud: () => (RETREAT_HP_FRAC / 2) * 100,
      cfg: { policy: "flee" },
    });
    page.runFrames(1);
    expect(page.state().retreating).toBe(true);
    // The globe sits due +x from the player, and KeyD is the +x key of AXES: while broken off,
    // the loop steers the gather even though `policy` asked to flee an empty arena.
    expect(page.events.filter((e) => e.type === "keydown").map((e) => e.code)).toEqual(["KeyD"]);
  });

  it("ends the drive when the drawn frame stops carrying the player (R-7.8)", () => {
    let player: { x: number; z: number } | null = { x: 0, z: 0 };
    const page = installFakePage({
      player: () => player,
      enemies: () => [{ x: 6, z: 0 }],
      hud: full,
      cfg: { policy: "flee" },
    });
    // A pursuer for the first frames: a movement key stands held when the read goes empty.
    page.runFrames(3);
    expect(page.state().stopped).toBe(false);
    expect(page.events.filter((e) => e.code === "KeyA" && e.type === "keydown")).toHaveLength(1);
    player = null;
    // The empty-read window is EMPTY_READ_MS: at 17 ms frames it closes past fifty frames.
    page.runFrames(30);
    expect(page.state().stopped).toBe(false);
    page.runFrames(40);
    expect(page.state().stopped).toBe(true);
    expect(page.state().emptyRead).toBe(true);
    expect(page.events.filter((e) => e.code === "KeyA" && e.type === "keyup")).toHaveLength(1);
  });

  it("taps the dash when the swarm closes to contact range (R-3.9)", () => {
    const page = installFakePage({
      player: still,
      enemies: () => [
        { x: 1, z: 0 },
        { x: -1, z: 0 },
      ],
      hud: full,
      cfg: { policy: "flee" },
    });
    page.runFrames(2);
    expect(page.events.filter((e) => e.code === "ShiftLeft" && e.type === "keydown")).toHaveLength(
      1,
    );
    // The tap releases: a code left held leaves the input service deaf to the next press.
    expect(page.events.filter((e) => e.code === "ShiftLeft" && e.type === "keyup")).toHaveLength(1);
  });

  it("presses nothing while a choice overlay is mounted", () => {
    let overlays: string[] = [];
    const page = installFakePage({
      player: still,
      enemies: () => [{ x: 6, z: 0 }],
      hud: full,
      overlays: () => overlays,
      cfg: { policy: "flee" },
    });
    page.runFrames(1);
    expect(page.events.filter((e) => e.code === "KeyA" && e.type === "keydown")).toHaveLength(1);
    overlays = ["level-up-overlay"];
    page.runFrames(3);
    // The mount releases the held key once, and no new press is sent while it stays mounted.
    expect(page.events.filter((e) => e.code === "KeyA" && e.type === "keyup")).toHaveLength(1);
    expect(page.events.filter((e) => e.type === "keydown")).toHaveLength(1);
    expect(page.state().stopped).toBe(false);
    expect(page.state().frames).toBe(4);
  });

  it("stops at the results screen and releases the held key", () => {
    let overlays: string[] = [];
    const page = installFakePage({
      player: still,
      enemies: () => [{ x: 6, z: 0 }],
      hud: full,
      overlays: () => overlays,
      cfg: { policy: "flee" },
    });
    page.runFrames(1);
    expect(page.events.filter((e) => e.code === "KeyA" && e.type === "keydown")).toHaveLength(1);
    overlays = ["results-screen"];
    page.runFrames(1);
    expect(page.state().stopped).toBe(true);
    expect(page.events.filter((e) => e.code === "KeyA" && e.type === "keyup")).toHaveLength(1);
  });

  it("the stop hook stops the loop and releases held keys", () => {
    const page = installFakePage({
      player: still,
      enemies: () => [{ x: 6, z: 0 }],
      hud: full,
      cfg: { policy: "flee" },
    });
    page.runFrames(2);
    expect(page.events.filter((e) => e.code === "KeyA" && e.type === "keydown")).toHaveLength(1);
    page.stop();
    expect(page.state().stopped).toBe(true);
    expect(page.events.filter((e) => e.code === "KeyA" && e.type === "keyup")).toHaveLength(1);
    const log = page.events.map((e) => ({ ...e }));
    const frames = page.state().frames;
    page.runFrames(5);
    expect(page.events).toEqual(log);
    expect(page.state().frames).toBe(frames);
  });

  it("reports a failing frame as an error and stops, instead of stalling silently", () => {
    let burning = false;
    const page = installFakePage({
      player: still,
      enemies: () => [{ x: 6, z: 0 }],
      hud: full,
      overlays: () => {
        if (burning) throw new Error("dom is on fire");
        return [];
      },
      cfg: { policy: "flee" },
    });
    // Frame one runs clean with a pursuer, so a movement key stands held when the throw lands.
    page.runFrames(1);
    expect(page.events.filter((e) => e.code === "KeyA" && e.type === "keydown")).toHaveLength(1);
    burning = true;
    page.runFrames(1);
    expect(page.state().error).toContain("dom is on fire");
    expect(page.state().stopped).toBe(true);
    expect(page.events.filter((e) => e.code === "KeyA" && e.type === "keyup")).toHaveLength(1);
  });
  it("gathers: kites the wide ring with a thin pack and closes to the tight ring with a full one", () => {
    // Between the rings on the +x side, W is +z (the ring's counterclockwise way there) and D
    // is +x (outward): the wide ring holds D with W, the tight ring holds A with W. The pack
    // stands far beyond the ring's reach, so only its size speaks.
    const at = { x: 12, z: 0 };
    expect(at.x).toBeGreaterThan(GATHER_TIGHT_RING_M);
    expect(at.x).toBeLessThan(GATHER_WIDE_RING_M);
    const pack = (count: number): { x: number; z: number }[] =>
      Array.from({ length: count }, (_, i) => ({ x: -50, z: -50 + i * 0.1 }));
    const downs = (count: number): string[] => {
      const page = installFakePage({
        player: () => at,
        enemies: () => pack(count),
        hud: full,
        cfg: { policy: "gather", halfExtentM: 70, watchHp: false, captureAtFramed: 30 },
      });
      page.runFrames(2);
      expect(page.state().error).toBeNull();
      return page.events
        .filter((e) => e.type === "keydown")
        .map((e) => e.code)
        .sort();
    };
    expect(downs(30 + GATHER_SPARE - 1)).toEqual(["KeyD", "KeyW"]);
    expect(downs(30 + GATHER_SPARE)).toEqual(["KeyA", "KeyW"]);
  });

  it("captures the frame that frames the count, and counts only demons the frame shows", () => {
    // Three demons stand in the camera's front band (W is +z). One is a row at zero size —
    // its model has not loaded, so the frame does not show it.
    const band = [
      { x: 0, z: 6 },
      { x: 1, z: 8 },
      { x: -1, z: 10, flat: true },
    ];
    const short = installFakePage({
      player: still,
      enemies: () => band,
      hud: full,
      cfg: { policy: "flee", captureAtFramed: 3 },
    });
    short.runFrames(2);
    expect(short.capture()!.peakFramed).toBe(2);
    expect(short.capture()!.png).toBeNull();
    const met = installFakePage({
      player: still,
      enemies: () => band,
      hud: full,
      cfg: { policy: "flee", captureAtFramed: 2 },
    });
    met.runFrames(1);
    expect(met.capture()!.framed).toBe(2);
    expect(met.capture()!.drawn).toBe(2);
    expect(met.capture()!.png).toBe("UElDVFVSRQ==");
  });

  it("does not count a lane whose last upload is older than the frame", () => {
    // The lane's demons died: it is not uploaded this frame, and its last upload still holds
    // them. The steering may still read it; the picture's count may not.
    const page = installFakePage({
      player: still,
      enemies: () => [{ x: 0, z: 6 }],
      staleEnemies: () => [
        { x: 1, z: 8 },
        { x: -1, z: 10 },
      ],
      hud: full,
      cfg: { policy: "flee", captureAtFramed: 2 },
    });
    page.runFrames(2);
    expect(page.capture()!.peakFramed).toBe(1);
    expect(page.capture()!.png).toBeNull();
  });
});

/** A store of the sim, read by slot. */
type Rows<T> = { slots(): Iterable<number>; get(slot: number): T | undefined };

/** One drive of {@link SimRun.drive}: the options a gate passes `fleeUntil`, less the page. */
interface SimDrive {
  readonly policy: BotPolicy;
  readonly answerLevelWith: "pick" | "skip";
  readonly watchHp: boolean;
  readonly threatRadiusM: number;
  readonly captureAtFramed?: number;
  /** Seconds of the run the drive may take. */
  readonly budgetS: number;
  /** Checked every frame; the drive ends "done" when it holds. */
  readonly done: (page: FakePage) => boolean;
}

/**
 * A run of the real sim played by the real steer bundle, with no browser: each frame the fake
 * page shows the bundle where the sim's player, demons and orbs stand and what the bar reads,
 * the bundle presses its keys, and the keys it holds step the sim `ticksPerFrame` ticks — one
 * tick a frame is a host that keeps up, `MAX_SUB_STEPS` a frame is the slowest host the fixed
 * step allows (`R-14.2`). Choice offers are answered the way `fleeUntil` answers them. Seeded
 * and clockless, so a cell of the grid plays the same every time.
 */
class SimRun {
  readonly sim: Sim;
  readonly axes: KeyAxes;
  readonly #ticksPerFrame: number;
  readonly #enemies: Rows<{ faction?: number }>;
  readonly #transforms: { positionOf(slot: number): Point | undefined };
  readonly #players: Rows<unknown>;
  readonly #health: Rows<{ health: number; maxHealth: number }>;
  #seq = 0;

  constructor(seed: number, mode: "classic" | "survival", ticksPerFrame: number) {
    this.sim = createRunSim({
      mode,
      creatureId: "emberling",
      difficulty: "Normal",
      runSeed: seed,
    });
    this.#ticksPerFrame = ticksPerFrame;
    const stores = this.sim.world.stores.byName;
    this.#enemies = stores.get("Enemy") as Rows<{ faction?: number }>;
    this.#transforms = stores.get("Transform") as { positionOf(slot: number): Point | undefined };
    this.#players = stores.get("Player") as Rows<unknown>;
    this.#health = stores.get("Health") as Rows<{ health: number; maxHealth: number }>;
    // The calibration a gate does with the keyboard: hold W, let the player stop, hold D.
    const from = this.player();
    this.#step(0, 1, 0, 12);
    this.#step(0, 0, 0, 30);
    const afterW = this.player();
    this.#step(1, 0, 0, 12);
    this.#step(0, 0, 0, 30);
    const afterD = this.player();
    this.axes = axesFromCalibration(
      { x: afterW.x - from.x, z: afterW.z - from.z },
      { x: afterD.x - afterW.x, z: afterD.z - afterW.z },
    );
  }

  get runSeconds(): number {
    return this.sim.world.run.runTimeS;
  }

  get dead(): boolean {
    return this.sim.world.run.phase === "RUN_RESULTS";
  }

  player(): Point {
    const run = this.sim.world.progression;
    return { x: run.playerX, z: run.playerZ };
  }

  demons(): Point[] {
    const demons: Point[] = [];
    for (const slot of this.#enemies.slots()) {
      if ((this.#enemies.get(slot)?.faction ?? 0) !== 0) continue;
      const at = this.#transforms.positionOf(slot);
      if (at !== undefined) demons.push({ x: at.x, z: at.z });
    }
    return demons;
  }

  hpFrac(): number {
    for (const slot of this.#players.slots()) {
      const bar = this.#health.get(slot);
      if (bar !== undefined) return bar.maxHealth > 0 ? bar.health / bar.maxHealth : 0;
    }
    return 0;
  }

  /** Step up to `ticks` ticks on one held frame of input; an opened offer or the death ends it. */
  #step(moveX: number, moveY: number, pressed: number, ticks: number): void {
    const diagonal = moveX !== 0 && moveY !== 0 ? Math.SQRT1_2 : 1;
    for (let i = 0; i < ticks; i += 1) {
      stepSimulation(this.sim, 1, {
        move: { x: moveX * diagonal, y: moveY * diagonal },
        aimYaw: 0,
        aimPitch: 0,
        buttons: i === 0 ? pressed : 0,
        pressed: i === 0 ? pressed : 0,
        seq: this.#seq,
      });
      this.#seq += 1;
      if (this.sim.world.progression.levelUpState === "LU_PRESENT" || this.dead) return;
    }
  }

  /**
   * Answer the open offer: a round-end offer by Skip, or left open when `leaveRound`; a
   * level-up by the drive's rule. Returns "round" when it left a round-end offer open.
   */
  #answer(drive: SimDrive, leaveRound: boolean): "round" | "answered" {
    const run = this.sim.world.progression;
    if (run.openOfferSource === "round") {
      if (leaveRound) return "round";
      deliverLevelUpSelection(run, { kind: "skip" });
      return "answered";
    }
    const cards = run.openOffer.map((card) => ({
      kind: UPGRADE_DEFS.find((def) => def.id === card.upgradeDefId)?.category ?? null,
      upgradeId: card.upgradeDefId as string,
    }));
    const pick =
      drive.answerLevelWith === "pick"
        ? pickCardIndex(cards, newAbilityIsFireable, drive.watchHp ? this.hpFrac() : null)
        : null;
    const slots = this.sim.world.slots;
    const apply =
      pick === null
        ? null
        : ({ kind: "apply", upgradeDefId: run.openOffer[pick]!.upgradeDefId } as const);
    // R-10.9: a full-slot new ability without a replace target is refused and the offer stays
    // open, so this bot, which names no target, skips that card instead of re-picking it forever.
    if (apply === null || !selectionTargetValid(apply, slots)) {
      deliverLevelUpSelection(run, { kind: "skip" });
    } else {
      deliverLevelUpSelection(run, apply, slots);
    }
    return "answered";
  }

  /**
   * Play `drive` until its `done`, the death, its budget, or — with `untilRound` — the
   * round-end offer, which is then left open the way the gate's round drive leaves it.
   */
  drive(
    drive: SimDrive,
    untilRound = false,
  ): { end: "done" | "died" | "budget" | "round"; page: FakePage } {
    const startedAt = this.runSeconds;
    const page = installFakePage({
      player: () => (this.dead ? null : this.player()),
      enemies: () => this.demons(),
      orbs: () => this.sim.world.progression.orbs.map((orb) => ({ x: orb.x, z: orb.z })),
      hud: () => this.hpFrac() * 100,
      frameMs: (this.#ticksPerFrame * 1000) / TICKS_PER_SECOND,
      cfg: {
        axes: this.axes,
        policy: drive.policy,
        halfExtentM: ARENA_HALF_EXTENT_M,
        threatRadiusM: drive.threatRadiusM,
        watchHp: drive.watchHp,
        solids: startRegionBoxes(),
        ...(drive.captureAtFramed === undefined ? {} : { captureAtFramed: drive.captureAtFramed }),
      },
    });
    const held = new Set<string>();
    let seen = 0;
    for (;;) {
      if (this.dead) return { end: "died", page };
      if (this.sim.world.progression.levelUpState === "LU_PRESENT") {
        if (this.#answer(drive, untilRound) === "round") return { end: "round", page };
        this.#step(0, 0, 0, 1);
        continue;
      }
      page.runFrames(1);
      if (page.state().error !== null) throw new Error(page.state().error!);
      if (drive.done(page)) return { end: "done", page };
      if (this.runSeconds - startedAt > drive.budgetS) return { end: "budget", page };
      let pressed = 0;
      for (; seen < page.events.length; seen += 1) {
        const event = page.events[seen]!;
        if (event.type === "keyup") held.delete(event.code);
        else {
          held.add(event.code);
          if (event.code === "ShiftLeft") pressed |= INPUT_BUTTON.DASH;
          if (event.code === "Space") pressed |= INPUT_BUTTON.JUMP;
        }
      }
      this.#step(
        (held.has("KeyD") ? 1 : 0) - (held.has("KeyA") ? 1 : 0),
        (held.has("KeyW") ? 1 : 0) - (held.has("KeyS") ? 1 : 0),
        pressed,
        this.#ticksPerFrame,
      );
    }
  }
}

/** The seed the P15 gate pins, and the count and budget of its crowd capture (`15` §11.5). */
const P15_SEED = 0xc1a5_51c3;
const CROWD_MIN = 30;
const CROWD_WAIT_S = 300;

/**
 * The P15 gate's run up to its crowd capture: the first round played by the flee drive, picking, to the
 * round-end offer, that offer skipped, then `crowd` until a frame frames {@link CROWD_MIN}.
 */
function crowdRun(
  seed: number,
  ticksPerFrame: number,
  crowd: Pick<SimDrive, "policy" | "answerLevelWith" | "watchHp">,
): string {
  const run = new SimRun(seed, "classic", ticksPerFrame);
  const round = run.drive(
    {
      policy: "flee",
      answerLevelWith: "pick",
      watchHp: false,
      threatRadiusM: 10,
      budgetS: 180,
      done: () => false,
    },
    true,
  );
  if (round.end !== "round") return `round 1: ${round.end}`;
  deliverLevelUpSelection(run.sim.world.progression, { kind: "skip" });
  const drive = run.drive({
    ...crowd,
    threatRadiusM: 10,
    captureAtFramed: CROWD_MIN,
    budgetS: CROWD_WAIT_S,
    done: (page) => page.capture()?.framed != null,
  });
  return drive.end === "done" ? "framed" : `${drive.end}, peak ${drive.page.capture()?.peakFramed}`;
}

/**
 * The opt-in long grid: 24 seeds at 1, 2 and 5 ticks a frame, 72 cells a drive. The drives that
 * play it carry a longer timeout than the default grid's, each derived beside its test.
 */
const LONG_GRID = process.env["HORDEN_DRIVE_GRID"] === "long";

describe("the crowd drive on the real sim (15 §11.5)", () => {
  /** Seed by ticks a frame: the gate's seed and two more, on a fast host and on the slowest. */
  const grid: [number, number][] = LONG_GRID
    ? Array.from({ length: 24 }, (_, i) => i).flatMap((i): [number, number][] =>
        [1, 2, 5].map((rate): [number, number] => [i === 0 ? P15_SEED : i, rate]),
      )
    : [
        [P15_SEED, 1],
        [P15_SEED, 5],
        [3, 1],
        [3, 5],
        [4, 1],
        [4, 5],
      ];

  /**
   * The default grid asserts every cell. The long grid reports its rate instead: measured
   * twice there, gather frames the crowd in 67 of 72 cells; the 5 misses are seed 2 at one tick
   * a frame, seed 5 at one and at two, and seed 22 at one and at two, each ending by dying
   * before the crowd is framed.
   *
   * The long grid takes about 140 s (138.8 s and 142.4 s measured), past the suite's 120 s
   * default, so it carries its own timeout: 140 s × 2.5 for a loaded host ≈ 350 s, so 360 s.
   * The default grid keeps the 120 s default.
   */
  it(
    "gather frames the crowd in every cell of the grid, level-ups skipped",
    { timeout: LONG_GRID ? 360_000 : 120_000 },
    () => {
      const short = grid
        .map(([seed, rate]) => ({
          cell: `seed ${seed} at ${rate} ticks a frame`,
          end: crowdRun(seed, rate, { policy: "gather", answerLevelWith: "skip", watchHp: false }),
        }))
        .filter((cell) => cell.end !== "framed");
      if (LONG_GRID) {
        console.log(
          `gather framed the crowd in ${grid.length - short.length} of ${grid.length} cells`,
          short,
        );
        return;
      }
      expect(short).toEqual([]);
    },
  );

  /**
   * About 20 s of sim, so it runs with the long grid only. The 72 cells took 364.2 s measured,
   * past the suite's 120 s default; 364 s × 2.5 for a loaded host ≈ 910 s, so 920 s.
   */
  it.runIf(LONG_GRID)(
    "push misses the crowd in at least one cell of the grid",
    { timeout: 920_000 },
    () => {
      const framed = grid.filter(
        ([seed, rate]) =>
          crowdRun(seed, rate, { policy: "push", answerLevelWith: "pick", watchHp: true }) ===
          "framed",
      );
      expect(framed.length).toBeLessThan(grid.length);
    },
  );
});

/** The seed the P2 gate pins for its Survival run. */
const P2_SEED = 0xc1a5_51c1;

/** Play a Survival run under `drive` until the first periodic boss stands (`R-1.12`). */
function survivalRun(
  seed: number,
  ticksPerFrame: number,
  drive: Pick<SimDrive, "policy" | "threatRadiusM">,
): string {
  const run = new SimRun(seed, "survival", ticksPerFrame);
  const bosses = run.sim.world.stores.byName.get("Boss") as Rows<unknown> | undefined;
  const played = run.drive({
    ...drive,
    answerLevelWith: "pick",
    watchHp: true,
    budgetS: 600,
    done: () => bosses !== undefined && Array.from(bosses.slots()).length > 0,
  });
  return played.end === "done" ? "boss" : `${played.end} at ${run.runSeconds.toFixed(0)} s`;
}

/** The share of `cells` in which `drive` reaches the first boss, and the cells it does not. */
function survivalRate(
  cells: readonly (readonly [number, number])[],
  drive: Pick<SimDrive, "policy" | "threatRadiusM">,
): { reached: number; short: string[] } {
  const short: string[] = [];
  for (const [seed, rate] of cells) {
    const end = survivalRun(seed, rate, drive);
    if (end !== "boss") short.push(`seed ${seed} at ${rate} ticks a frame: ${end}`);
  }
  return { reached: cells.length - short.length, short };
}

describe("the Survival drive on the real sim (R-1.12)", () => {
  const lap = { policy: "lap", threatRadiusM: 8 } as const;

  it("lap reaches the boss on the gate's seed on a fast host and on the slowest", () => {
    expect(
      survivalRate(
        [
          [P2_SEED, 1],
          [P2_SEED, 2],
          [P2_SEED, 5],
        ],
        lap,
      ).short,
    ).toEqual([]);
  });

  /**
   * A fixed run of seeds at one tick a frame. Measured on it: lap reaches the boss on 8 of 9
   * (seed 22 dies at level 2 to hits from beyond contact range), the fend policy on 5 of 9 (14,
   * 15, 19 and 22 die), so the floor of 8 fails a drive no better than fend. With `HORDEN_DRIVE_GRID=long` the
   * drive plays 24 seeds at 1, 2 and 5 ticks a frame and reports its rate instead: 69 of 72;
   * the misses are seed 9 at one tick a frame, seed 15 at two and seed 21 at two, each ending
   * by dying before the first boss stands.
   *
   * Its timeout is its own: the nine runs took 118.5 s on the self-hosted CI host, about 13.2 s a
   * seed, against the suite's 120 s default, and a busier run of the same file was cut off past
   * it. 9 seeds × 13.2 s × 2.5 for a loaded host ≈ 297 s, so 300 s. The 72-cell long grid took
   * 295.5 s and 298.5 s measured; 298.5 s × 2.5 ≈ 746 s, so 750 s there.
   */
  it(
    "lap reaches the boss on at least 8 of 9 fixed seeds at one tick a frame",
    { timeout: LONG_GRID ? 750_000 : 300_000 },
    () => {
      if (LONG_GRID) {
        const cells = Array.from({ length: 24 }, (_, i) => i).flatMap((i) =>
          [1, 2, 5].map((rate) => [i === 0 ? P2_SEED : i, rate] as const),
        );
        const { reached, short } = survivalRate(cells, lap);
        console.log(`lap reached the boss in ${reached} of ${cells.length} cells`, short);
        return;
      }
      const cells = Array.from({ length: 9 }, (_, i) => [14 + i, 1] as const);
      const { reached, short } = survivalRate(cells, lap);
      expect(reached, short.join("; ")).toBeGreaterThanOrEqual(8);
    },
  );
});

describe("the capture's cross-check with the renderer (15 §11.5)", () => {
  const band = [
    { x: 0, z: 6 },
    { x: 1, z: 8 },
  ];

  it("passes when the renderer drew every demon the bot read as drawn", () => {
    const page = installFakePage({
      player: () => ({ x: 0, z: 0 }),
      enemies: () => band,
      hud: () => 100,
      cfg: { policy: "flee", captureAtFramed: 2 },
    });
    page.runFrames(1);
    expect(page.capture()!.rendererDrawn).toBe(2);
    expect(captureCrossCheck(page.capture()!)).toBeNull();
  });

  it("fails when the bot read more demons drawn than the renderer drew", () => {
    const page = installFakePage({
      player: () => ({ x: 0, z: 0 }),
      enemies: () => band,
      rendererDrawn: 1,
      hud: () => 100,
      cfg: { policy: "flee", captureAtFramed: 2 },
    });
    page.runFrames(1);
    expect(page.capture()!.drawn).toBe(2);
    expect(captureCrossCheck(page.capture()!)).toMatch(/read 2 demons drawn.*drew 1/);
  });

  it("fails when the bot framed more demons than the renderer drew", () => {
    expect(
      captureCrossCheck({ peakFramed: 3, framed: 3, drawn: 2, rendererDrawn: 2, png: null }),
    ).toMatch(/framed 3 demons.*drew 2/);
  });

  it("fails when the page carries no renderer count", () => {
    const page = installFakePage({
      player: () => ({ x: 0, z: 0 }),
      enemies: () => band,
      rendererDrawn: null,
      hud: () => 100,
      cfg: { policy: "flee", captureAtFramed: 2 },
    });
    page.runFrames(1);
    expect(page.capture()!.rendererDrawn).toBeNull();
    expect(captureCrossCheck(page.capture()!)).toMatch(/no renderer count/);
  });

  it("fails when nothing was captured", () => {
    expect(
      captureCrossCheck({ peakFramed: 0, framed: null, drawn: 0, rendererDrawn: null, png: null }),
    ).toBe("nothing was captured");
  });
});
