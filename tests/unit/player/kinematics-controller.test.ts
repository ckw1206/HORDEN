/**
 * The kinematic player controller (`R-2.5`, `R-2.13`, `R-3.4`–`R-3.10`, `R-3.14`–`R-3.17`),
 * driven directly with a synthetic body, `Player` row and static solids. Expected values are
 * the rulebook's own closed forms (apex `v²/2g`, dash `8 m` in `12` ticks), never the code's.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { initPhysics } from "@/sim/physics";
import { INPUT_BUTTON, type InputFrame } from "@/core/input";
import {
  CONTROLLER_STUNNED,
  DASH_STARTED,
  stepPlayerKinematics,
  type KinematicBody,
  type KinematicEnv,
  type KinematicRow,
} from "@/sim/player";
import { buildSolidSet } from "@/sim/world";

const DT = 1 / 60;
const WIDE = { minX: -100, maxX: 100, minZ: -100, maxZ: 100 };

interface Box {
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly minZ: number;
  readonly maxZ: number;
}

function box(minX: number, maxX: number, maxY: number, minZ = -50, maxZ = 50): { aabb: Box } {
  return { aabb: { minX, maxX, minY: 0, maxY, minZ, maxZ } };
}

/** Which collision system the rigs below use; set by the mode loop at the end of the file. */
let engineMode = false;

interface Rig {
  body: KinematicBody;
  row: KinematicRow;
  env: KinematicEnv;
  seq: number;
  tick(f?: Partial<Frame>): boolean;
}

interface Frame {
  moveX: number;
  moveY: number;
  aimYaw: number;
  jump: boolean;
  jumpHeld: boolean;
  dash: boolean;
  seq: number;
}

function rig(obstacles: { aabb: Box }[] = [], bonusCharges = 0): Rig {
  const r: Rig = {
    body: {
      playerX: 0,
      playerY: 0,
      playerZ: 0,
      playerVelX: 0,
      playerVelY: 0,
      playerVelZ: 0,
      playerGrounded: true,
    },
    row: {
      controllerState: 0,
      dashTicksLeft: 0,
      dashDirX: 0,
      dashDirZ: 0,
      dashCharges: 1 + bonusCharges,
      dashRechargeTicks: 0,
      coyoteTicks: 0,
      jumpBufferTicks: 0,
    },
    env: {
      solids: buildSolidSet(0, [], obstacles),
      // The engine run resolves each horizontal axis in the engine's world built from the same
      // obstacles; the stock run has no region and uses the stock sweep. The assertions are the
      // same, so the engine is held to the same contract.
      ...(engineMode ? { region: { floorY: 0, elevation: [], obstacles } } : {}),
      bounds: WIDE,
      maxSpeed: 6,
      bonusCharges,
      dashRechargePct: 0,
      frozen: false,
      desired: { x: 0, y: 0, z: 0 },
      probe: { x: 0, y: 0, z: 0 },
    },
    seq: 0,
    tick(f: Partial<Frame> = {}): boolean {
      const seq = f.seq ?? ++r.seq;
      const frame: InputFrame = {
        move: { x: f.moveX ?? 0, y: f.moveY ?? 0 },
        aimYaw: f.aimYaw ?? 0,
        aimPitch: 0,
        buttons:
          ((f.jumpHeld ?? f.jump) === true ? INPUT_BUTTON.JUMP : 0) |
          (f.dash === true ? INPUT_BUTTON.DASH : 0),
        pressed:
          (f.jump === true ? INPUT_BUTTON.JUMP : 0) | (f.dash === true ? INPUT_BUTTON.DASH : 0),
        seq,
      };
      return (stepPlayerKinematics(r.body, r.row, frame, r.env) & DASH_STARTED) !== 0;
    },
  };
  return r;
}

/** Press jump, hold it for `holdTicks` ticks (0 = a tap), and return the max height and apex tick. */
function jumpArc(holdTicks: number): { maxY: number; apexTick: number } {
  const r = rig();
  let maxY = 0;
  let apexTick = 0;
  for (let t = 0; t < 120; t += 1) {
    r.tick({ jump: t === 0, jumpHeld: t < holdTicks });
    if (r.body.playerY > maxY) {
      maxY = r.body.playerY;
      apexTick = t;
    }
  }
  return { maxY, apexTick };
}

const MODES = [
  { name: "stock sweep", engine: false },
  { name: "engine world", engine: true },
] as const;

for (const mode of MODES) {
  describe(`player controller on the ${mode.name}`, () => {
    beforeAll(async () => {
      engineMode = mode.engine;
      await initPhysics();
    });
    afterAll(() => {
      engineMode = false;
    });
    /**
     * The four assertions below put the player exactly at a wall's contact (`wall - radius`, to a
     * billionth). The engine's character controller rests a capsule one skin (1 cm) short of a
     * surface, and a capsule placed on the contact is inside the skin and is let through, so the
     * engine run cannot meet them (D-530). They stay assertions on the stock sweep and are expected
     * failures on the engine world; the player is on the stock sweep in a run.
     */
    const contactIt = (name: string, fn: () => void): void => {
      if (mode.engine) it.fails(name, fn);
      else it(name, fn);
    };

    describe("R-3.6 jump arc", () => {
      it("R-3.6: a held jump peaks at v²/(2|g|) = 1.80 m about 0.405 s after the press", () => {
        const { maxY, apexTick } = jumpArc(200);
        expect(maxY).toBeGreaterThan(1.79);
        expect(maxY).toBeLessThan(1.81);
        // The press tick is tick 0, so the apex is at tick `0.405 × 60 = 24.3`, within one tick.
        expect(Math.abs(apexTick - 0.405 / DT)).toBeLessThan(1.5);
      });

      it("R-3.5: gravity returns a jumper to the ground and grounded units do not sink", () => {
        const r = rig();
        r.tick({ jump: true, jumpHeld: true });
        expect(r.body.playerGrounded).toBe(false);
        for (let t = 0; t < 100; t += 1) r.tick({ jumpHeld: true });
        expect(r.body.playerGrounded).toBe(true);
        expect(r.body.playerY).toBe(0);
        expect(r.body.playerVelY).toBe(0);
      });

      it("R-3.5: fall speed is clamped to the terminal speed of 40 m/s", () => {
        const r = rig();
        r.body.playerY = 500;
        r.body.playerGrounded = false;
        let lowest = 0;
        for (let t = 0; t < 400 && !r.body.playerGrounded; t += 1) {
          r.tick();
          lowest = Math.min(lowest, r.body.playerVelY);
        }
        expect(lowest).toBe(-40);
      });
    });

    describe("R-3.7 variable jump height", () => {
      it("R-3.7: a tap (released at once) rises JUMP_MIN_HEIGHT_M = 3²/(2×22) = 0.205 m", () => {
        const { maxY } = jumpArc(0);
        expect(maxY).toBeGreaterThan(0.19);
        expect(maxY).toBeLessThan(0.215);
      });

      it("R-3.7: releasing before the apex lands between the minimum hop and the full jump", () => {
        const early = jumpArc(5).maxY;
        expect(early).toBeGreaterThan(0.3);
        expect(early).toBeLessThan(1.0);
        expect(jumpArc(0).maxY).toBeLessThan(early);
        expect(early).toBeLessThan(jumpArc(200).maxY);
      });
    });

    describe("R-3.6 coyote time and jump buffer", () => {
      /** Walk off a 1 m ledge, press jump `k` ticks after the first airborne tick; did it jump? */
      function coyoteJump(k: number): boolean {
        const r = rig([box(-50, 5, 1.0)]);
        r.body.playerY = 1.0;
        r.body.playerX = 4;
        let leftAt = -1;
        for (let t = 0; t < 200; t += 1) {
          if (leftAt < 0) {
            r.tick({ moveX: 1, jumpHeld: true });
            if (!r.body.playerGrounded) leftAt = t;
            continue;
          }
          const press = t - leftAt === k;
          const before = r.body.playerVelY;
          r.tick({ jump: press, jumpHeld: true });
          if (press) return r.body.playerVelY > before;
        }
        throw new Error("never left the ledge");
      }

      it("R-3.6: a jump pressed 6 ticks (0.10 s) after leaving the ground works, 7 does not", () => {
        expect(coyoteJump(1)).toBe(true);
        expect(coyoteJump(6)).toBe(true);
        expect(coyoteJump(7)).toBe(false);
      });

      /** Drop from 2 m, press jump `k` ticks before the landing tick; did a jump start after landing? */
      function bufferedJump(k: number): boolean {
        const dry = rig();
        dry.body.playerY = 2;
        dry.body.playerGrounded = false;
        let landing = -1;
        for (let t = 0; t < 100 && landing < 0; t += 1) {
          dry.tick({ jumpHeld: true });
          if (dry.body.playerGrounded) landing = t;
        }
        const r = rig();
        r.body.playerY = 2;
        r.body.playerGrounded = false;
        for (let t = 0; t <= landing + 3; t += 1) {
          r.tick({ jump: t === landing - k, jumpHeld: true });
          if (t > landing && r.body.playerVelY > 0) return true;
        }
        return false;
      }

      it("R-3.6: a jump pressed up to 7 ticks (0.12 s) before landing fires on landing, 8 does not", () => {
        expect(bufferedJump(0)).toBe(true);
        expect(bufferedJump(6)).toBe(true);
        expect(bufferedJump(7)).toBe(false);
        expect(bufferedJump(8)).toBe(false);
      });

      it("R-3.14: a press repeated across the ticks of one frame counts once", () => {
        const r = rig();
        let airborneTicks = 0;
        let rose = 0;
        for (let t = 0; t < 120; t += 1) {
          // One latched frame (seq 5) for every tick, `pressed` set throughout, key not held.
          r.tick({ seq: 5, jump: true, jumpHeld: false });
          if (!r.body.playerGrounded) airborneTicks += 1;
          if (r.body.playerVelY > 0) rose += 1;
        }
        expect(rose).toBeGreaterThan(0);
        expect(airborneTicks).toBeLessThan(30); // one minimum hop, not a bunny hop
        const again = rig();
        let jumps = 0;
        for (let t = 0; t < 120; t += 1) {
          const wasUp = again.body.playerVelY > 0;
          again.tick({ jump: true, jumpHeld: false }); // a fresh frame each tick
          if (!wasUp && again.body.playerVelY > 0) jumps += 1;
        }
        expect(jumps).toBeGreaterThan(1);
      });
    });

    describe("R-3.4 air control", () => {
      it("R-3.4: airborne acceleration is capped at 18 m/s² against 42 on the ground", () => {
        const ground = rig();
        ground.tick({ moveY: 1 });
        expect(ground.body.playerVelZ).toBeCloseTo(42 * DT, 9);
        const air = rig();
        air.body.playerY = 50;
        air.body.playerGrounded = false;
        air.tick({ moveY: 1 });
        expect(air.body.playerVelZ).toBeCloseTo(18 * DT, 9);
      });

      it("R-3.4: the airborne speed target is 0.85 of the ground speed", () => {
        const air = rig();
        air.body.playerY = 50;
        air.body.playerGrounded = false;
        let top = 0;
        for (let t = 0; t < 60; t += 1) {
          air.tick({ moveY: 1 });
          top = Math.max(top, air.body.playerVelZ);
        }
        expect(top).toBeCloseTo(0.85 * 6, 9);
      });
    });

    describe("R-3.8 dash", () => {
      it("R-3.8: a dash covers 8 m in 12 ticks (0.2 s) at 40 m/s and consumes the charge", () => {
        const r = rig();
        expect(r.tick({ moveX: 1, dash: true })).toBe(true);
        expect(r.row.dashCharges).toBe(0);
        expect(r.body.playerX).toBeCloseTo(40 * DT, 9);
        for (let t = 1; t < 12; t += 1) r.tick({ moveX: 1 });
        expect(r.body.playerX).toBeCloseTo(8, 9);
        expect(r.row.dashTicksLeft).toBe(0);
        expect(r.body.playerY).toBe(0);
        expect(r.body.playerGrounded).toBe(true);
      });

      it("R-3.8: a dash with no charge does nothing", () => {
        const r = rig();
        r.row.dashCharges = 0;
        expect(r.tick({ moveX: 1, dash: true })).toBe(false);
        expect(r.row.dashTicksLeft).toBe(0);
      });

      it("R-3.8: a second dash cannot start while one is running", () => {
        const r = rig([], 1);
        r.tick({ moveX: 1, dash: true });
        expect(r.tick({ moveX: 1, dash: true })).toBe(false);
        expect(r.row.dashCharges).toBe(1);
      });

      it("R-3.15: with no movement input the dash runs along the aim direction, fixed for its length", () => {
        const r = rig();
        r.tick({ dash: true, aimYaw: Math.PI / 2 });
        for (let t = 1; t < 12; t += 1) r.tick({ aimYaw: 0, moveY: 1 }); // later input and aim are ignored
        expect(r.body.playerX).toBeCloseTo(8, 6);
        expect(Math.abs(r.body.playerZ)).toBeLessThan(1e-6);
      });

      contactIt(
        "R-3.8: a 40 m/s dash into a 0.5 m wall stops at the wall instead of tunnelling",
        () => {
          const r = rig([box(3, 3.5, 2)]);
          let farthest = 0;
          r.tick({ moveX: 1, dash: true });
          for (let t = 1; t < 20; t += 1) {
            r.tick({ moveX: 1 });
            farthest = Math.max(farthest, r.body.playerX);
          }
          expect(farthest).toBeLessThanOrEqual(3 - 0.4 + 1e-9);
          expect(r.body.playerX).toBeCloseTo(3 - 0.4, 9);
          // Control: without the wall the same dash reaches 8 m.
          const free = rig();
          free.tick({ moveX: 1, dash: true });
          for (let t = 1; t < 12; t += 1) free.tick({ moveX: 1 });
          expect(free.body.playerX).toBeGreaterThan(7.9);
        },
      );
    });

    describe("R-3.9 dash charges and R-3.16 recharge", () => {
      /** Ticks after a dash start on which the charge count rose. */
      function refillTicks(bonus: number, dashes: number, span: number): number[] {
        const r = rig([], bonus);
        const rises: number[] = [];
        let last = r.row.dashCharges;
        for (let t = 0; t < span; t += 1) {
          r.tick({ moveX: 1, dash: t === 0 || (t === 12 && dashes > 1) });
          if (r.row.dashCharges > last) rises.push(t);
          last = r.row.dashCharges;
        }
        return rises;
      }

      it("R-3.16: with one charge it returns exactly 90 ticks (1.5 s) after the dash and no sooner", () => {
        expect(refillTicks(0, 1, 200)).toEqual([90]);
      });

      it("R-3.16: bonus charges come back one at a time on one chained timer", () => {
        // Two dashes spend both charges; the timer started by the first is not restarted by the second.
        expect(refillTicks(1, 2, 400)).toEqual([90, 180]);
      });

      it("R-3.16: dashRechargePct shortens the period, and the 0.5 floor holds", () => {
        function refill(pct: number): number {
          const r = rig();
          r.env.dashRechargePct = pct;
          r.tick({ moveX: 1, dash: true });
          for (let t = 1; t < 200; t += 1) {
            r.tick();
            if (r.row.dashCharges > 0) return t;
          }
          return -1;
        }
        expect(refill(0)).toBe(90);
        expect(refill(0.48)).toBe(47); // 90 × 0.52 = 46.8, rounded
        expect(refill(0.48)).toBeLessThan(refill(0.06));
        expect(refill(0.9)).toBe(45); // floored at 0.5 × the base period
        expect(refill(5)).toBe(45);
      });

      it("R-3.9: the charge count never exceeds the base plus the bonus", () => {
        const r = rig([], 1);
        for (let t = 0; t < 400; t += 1) r.tick();
        expect(r.row.dashCharges).toBe(2);
        expect(r.row.dashRechargeTicks).toBe(0);
      });

      it("R-3.9: a stunned player cannot dash or jump", () => {
        const r = rig();
        r.row.controllerState = CONTROLLER_STUNNED;
        expect(r.tick({ moveX: 1, dash: true, jump: true })).toBe(false);
        expect(r.row.dashCharges).toBe(1);
        expect(r.body.playerGrounded).toBe(true);
        expect(r.body.playerVelX).toBe(0);
      });

      it("R-3.9: a frozen player cannot dash, and an unfrozen one can", () => {
        const frozen = rig();
        frozen.env.frozen = true;
        expect(frozen.tick({ moveX: 1, dash: true })).toBe(false);
        expect(frozen.row.dashCharges).toBe(1);
        const free = rig();
        expect(free.tick({ moveX: 1, dash: true })).toBe(true);
      });

      it("R-3.14: freezing a running dash ends it", () => {
        const r = rig();
        r.tick({ moveX: 1, dash: true });
        r.env.frozen = true;
        r.tick({ moveX: 1 });
        expect(r.row.dashTicksLeft).toBe(0);
      });
    });

    describe("R-3.17 airborne dash", () => {
      it("R-3.17: a jump cannot start during a dash, so a ground dash stays on the ground", () => {
        const r = rig();
        r.tick({ moveX: 1, dash: true });
        r.tick({ moveX: 1, jump: true, jumpHeld: true });
        for (let t = 2; t < 12; t += 1) {
          r.tick({ moveX: 1, jumpHeld: true });
          expect(r.body.playerY).toBe(0);
        }
      });

      it("R-3.17: an airborne dash holds its starting vertical velocity with no gravity, then gravity resumes", () => {
        const r = rig();
        r.tick({ jump: true, jumpHeld: true });
        for (let t = 0; t < 4; t += 1) r.tick({ jumpHeld: true });
        r.tick({ jumpHeld: true, moveX: 1, dash: true });
        const held = r.body.playerVelY;
        expect(held).toBeGreaterThan(0);
        const startY = r.body.playerY;
        for (let t = 1; t < 12; t += 1) {
          r.tick({ jumpHeld: false, moveX: 1 }); // release is ignored during a dash
          expect(r.body.playerVelY).toBe(held);
        }
        expect(r.body.playerY - startY).toBeCloseTo(held * DT * 11, 9);
        r.tick({ jumpHeld: true, moveX: 1 });
        expect(r.body.playerVelY).toBeCloseTo(held - 22 * DT, 9);
        r.tick({ jumpHeld: false, moveX: 1 }); // the release clamp applies again once the dash is over
        expect(r.body.playerVelY).toBeLessThanOrEqual(3);
      });

      it("R-3.17: a ground dash keeps vy at 0 and the player grounded", () => {
        const r = rig();
        r.tick({ moveX: 1, dash: true });
        for (let t = 1; t < 12; t += 1) {
          r.tick({ moveX: 1 });
          expect(r.body.playerVelY).toBe(0);
          expect(r.body.playerGrounded).toBe(true);
        }
      });
    });

    describe("R-2.5 step-up and R-3.10 slide", () => {
      function walkInto(height: number): Rig {
        const r = rig([box(2, 4, height)]);
        for (let t = 0; t < 90; t += 1) r.tick({ moveX: 1 });
        return r;
      }

      it("R-2.5: an obstacle 0.4 m tall is stepped onto without a jump", () => {
        const r = walkInto(0.4);
        expect(r.body.playerX).toBeGreaterThan(4);
        expect(r.body.playerY).toBe(0); // stepped over it and back down
        const on = rig([box(2, 40, 0.4)]);
        for (let t = 0; t < 90; t += 1) on.tick({ moveX: 1 });
        expect(on.body.playerY).toBe(0.4);
        expect(on.body.playerGrounded).toBe(true);
      });

      contactIt("R-2.5: an obstacle 0.41 m tall blocks", () => {
        const r = walkInto(0.41);
        expect(r.body.playerX).toBeCloseTo(2 - 0.4, 9);
        expect(r.body.playerY).toBe(0);
      });

      contactIt(
        "R-3.10: sliding along a wall keeps the tangential velocity and drops the normal one",
        () => {
          const r = rig([box(5, 6, 3)]);
          for (let t = 0; t < 120; t += 1) r.tick({ moveX: 1, moveY: 1 });
          expect(r.body.playerX).toBeCloseTo(5 - 0.4, 9);
          expect(r.body.playerVelX).toBe(0);
          const z0 = r.body.playerZ;
          r.tick({ moveX: 1, moveY: 1 });
          expect(r.body.playerVelZ).toBeCloseTo(6 / Math.SQRT2, 9);
          expect(r.body.playerZ - z0).toBeCloseTo((6 / Math.SQRT2) * DT, 9);
        },
      );
    });

    describe("R-2.13 obstacle tops are standable", () => {
      function jumpOnto(topY: number): Rig {
        const r = rig([box(3, 6, topY)]);
        r.body.playerX = 1;
        r.tick({ jump: true, jumpHeld: true, moveX: 1 });
        for (let t = 0; t < 90; t += 1) r.tick({ jumpHeld: true, moveX: t < 35 ? 1 : 0 });
        return r;
      }

      it("R-2.13: a jump carries the player onto a 1.5 m obstacle and it stands on the top", () => {
        const r = jumpOnto(1.5);
        expect(r.body.playerGrounded).toBe(true);
        expect(r.body.playerY).toBe(1.5);
        expect(r.body.playerX).toBeGreaterThan(3);
      });

      contactIt("R-2.13: an obstacle taller than the jump plus a step cannot be climbed", () => {
        const r = jumpOnto(2.5);
        expect(r.body.playerY).toBe(0);
        expect(r.body.playerX).toBeCloseTo(3 - 0.4, 9);
      });

      it("R-2.13: walking off the top edge drops the player to the ground", () => {
        const r = rig([box(-50, 5, 1.0)]);
        r.body.playerY = 1.0;
        r.body.playerX = 4;
        for (let t = 0; t < 90; t += 1) r.tick({ moveX: 1 });
        expect(r.body.playerY).toBe(0);
        expect(r.body.playerGrounded).toBe(true);
      });
    });
  });
}
