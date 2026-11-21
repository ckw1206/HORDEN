/**
 * Pins the kinematic constants (`R-3.1`–`R-3.9`, `R-2.5`, `R-2.7`) to the rulebook's constant
 * table, parsed from `01-core-rules.md`, so a value changed in `src` without the rulebook fails.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import * as K from "@/content/player";
import {
  SWIFT_STRIDE_DASH_DISTANCE_PCT_PER_LEVEL,
  SWIFT_STRIDE_DASH_RECHARGE_PCT_PER_LEVEL,
} from "@/content/upgrades";
import { MAX_STEP_HEIGHT_M, JUMP_APEX_HEIGHT_M } from "@/content/hazards";
import { PLAYER_MAX_SPEED_MPS } from "@/sim/systems/movement-system";
import {
  COYOTE_TICKS,
  DASH_DURATION_TICKS,
  DASH_RECHARGE_TICKS,
  DASH_SPEED_MPS,
  JUMP_BUFFER_TICKS,
} from "@/sim/player";

const rulebook = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "../../../docs/design/01-core-rules.md"),
  "utf8",
);

function ruleValue(name: string): number {
  const match = new RegExp("\\|\\s*`" + name + "`\\s*\\|\\s*(-?[0-9.]+)\\s*\\|").exec(rulebook);
  if (match === null) throw new Error(`${name} is not in the rulebook constant table`);
  return Number(match[1]);
}

describe("kinematic constants match the rulebook", () => {
  const names = [
    "PLAYER_MAX_SPEED_MPS",
    "PLAYER_MAX_SPEED_CAP_MPS",
    "PLAYER_ACCEL_MPSS",
    "PLAYER_DECEL_MPSS",
    "PLAYER_FRICTION_MPSS",
    "AIR_CONTROL_ACCEL_MPSS",
    "AIR_CONTROL_SPEED_MULT",
    "GRAVITY_MPSS",
    "TERMINAL_FALL_MPS",
    "JUMP_VELOCITY_MPS",
    "COYOTE_TIME_S",
    "JUMP_BUFFER_S",
    "JUMP_RELEASE_VELOCITY_MPS",
    "DASH_DISTANCE_M",
    "DASH_DURATION_S",
    "DASH_COOLDOWN_S",
    "DASH_CHARGES_BASE",
    "DASH_CHARGE_RECHARGE_S",
    "DASH_RECHARGE_FLOOR_MULT",
    "DASH_DISTANCE_MAX_M",
  ] as const;
  for (const name of names) {
    it(`R-3.x: ${name} equals the rulebook table value`, () => {
      expect((K as unknown as Record<string, number>)[name]).toBe(ruleValue(name));
    });
  }

  it("R-3.16: Swift Stride's recharge bonus per level equals the rulebook table value", () => {
    expect(SWIFT_STRIDE_DASH_RECHARGE_PCT_PER_LEVEL).toBe(
      ruleValue("SWIFT_STRIDE_DASH_RECHARGE_PCT_PER_LEVEL"),
    );
    // R-3.18: and its distance bonus per level.
    expect(SWIFT_STRIDE_DASH_DISTANCE_PCT_PER_LEVEL).toBe(
      ruleValue("SWIFT_STRIDE_DASH_DISTANCE_PCT_PER_LEVEL"),
    );
  });

  it("R-2.5, R-2.7: step height, snap tolerance and the player capsule match their rules", () => {
    expect(MAX_STEP_HEIGHT_M).toBe(0.4);
    expect(K.GROUND_SNAP_TOLERANCE_M).toBe(0.05);
    expect(K.PLAYER_CAPSULE_RADIUS_M).toBe(0.4);
    expect(K.PLAYER_CAPSULE_HEIGHT_M).toBe(1.7);
  });

  it("R-3.6: the rule's derived apex height follows from the jump velocity and gravity", () => {
    const apex = (K.JUMP_VELOCITY_MPS * K.JUMP_VELOCITY_MPS) / (2 * -K.GRAVITY_MPSS);
    expect(apex).toBeCloseTo(JUMP_APEX_HEIGHT_M, 3);
    expect(PLAYER_MAX_SPEED_MPS).toBe(K.PLAYER_MAX_SPEED_MPS);
  });

  it("R-3.6, R-3.8, R-3.16: the tick counts are the rule seconds at 60 ticks per second", () => {
    expect(COYOTE_TICKS).toBe(6);
    expect(JUMP_BUFFER_TICKS).toBe(7);
    expect(DASH_DURATION_TICKS).toBe(12);
    expect(DASH_RECHARGE_TICKS).toBe(150);
    expect(DASH_SPEED_MPS).toBe(27.5);
  });
});
