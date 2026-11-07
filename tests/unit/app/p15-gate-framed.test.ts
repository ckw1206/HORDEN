/**
 * `framedDemons` and `someDemonMoved` (`tests/browser/p15-bot.ts`): the wedge the models
 * capture waits on, so its picture shows a demon, and the "an enemy moved" check
 * (`15-roadmap.md` §12 P1.5 item 2).
 */
import { describe, expect, it } from "vitest";
import {
  FRAMED_AHEAD_MAX_M,
  axesFromCalibration,
  framedDemons,
  inView,
  someDemonMoved,
} from "../../browser/p15-bot";

/** W moves +z, D moves +x: one possible camera. */
const AXES = axesFromCalibration({ x: 0.1, z: 4 }, { x: 4, z: -0.2 });

describe("framedDemons", () => {
  const player = { x: 0, z: 0 };

  it("counts a demon a few metres ahead and none that the frame cuts off", () => {
    expect(framedDemons(player, [{ x: 0, z: 8 }], AXES)).toBe(1);
    expect(framedDemons(player, [{ x: 3, z: 10 }], AXES)).toBe(1);
    // Behind the player, too close, too far, and far to the side.
    expect(framedDemons(player, [{ x: 0, z: -8 }], AXES)).toBe(0);
    expect(framedDemons(player, [{ x: 0, z: 1 }], AXES)).toBe(0);
    expect(framedDemons(player, [{ x: 0, z: FRAMED_AHEAD_MAX_M + 1 }], AXES)).toBe(0);
    expect(framedDemons(player, [{ x: 20, z: 6 }], AXES)).toBe(0);
  });

  it("is stricter than inView: a demon inView counts can still be unframed", () => {
    const far = [{ x: 0, z: 30 }];
    expect(inView(player, far, AXES)).toBe(1);
    expect(framedDemons(player, far, AXES)).toBe(0);
  });

  it("follows the camera axes", () => {
    const turned = axesFromCalibration({ x: 4, z: 0 }, { x: 0, z: -4 });
    expect(framedDemons(player, [{ x: 8, z: 0 }], turned)).toBe(1);
    expect(framedDemons(player, [{ x: 8, z: 0 }], AXES)).toBe(0);
  });
});

describe("someDemonMoved", () => {
  it("reads a demon that shifted a little as moved", () => {
    expect(someDemonMoved([{ x: 5, z: 5 }], [{ x: 5.4, z: 5 }])).toBe(true);
  });

  it("reads standing still as not moved, so the check can fail", () => {
    expect(someDemonMoved([{ x: 5, z: 5 }], [{ x: 5, z: 5 }])).toBe(false);
    expect(someDemonMoved([], [])).toBe(false);
  });

  it("does not take a new spawn, with nothing near it before, for a move", () => {
    expect(
      someDemonMoved(
        [{ x: 5, z: 5 }],
        [
          { x: 5, z: 5 },
          { x: 40, z: 40 },
        ],
      ),
    ).toBe(false);
  });
});
