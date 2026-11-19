/**
 * Pins the camera-feel, pickup and run-end constants to the literals the rulebook states
 * (`01` §4 R-4.8–R-4.11, §24 R-24.12–R-24.15, §28 R-28.9–R-28.13), the same way
 * `rule-values.test.ts` does for the rest: a value changed in `src` without the rulebook fails here.
 */
import { describe, expect, it } from "vitest";
import { DASH_CUE_S, LEVEL_UP_BURST_S, LOOT_COLLECT_S, PICKUP_SPARKLE_S } from "@/render/effects";
import { WISP_HALO_SCALE, WISP_PULSE_AMP, WISP_PULSE_HZ } from "@/render/feedback";
import * as scene from "@/render/scene";
import { SHAKE_LEVEL_UP } from "@/render/shake";
import * as ui from "@/ui/store";

describe("rulebook values — camera feel (R-4.8–R-4.11)", () => {
  it("R-4.8 look-ahead", () => {
    expect(scene.CAM_LOOKAHEAD_M).toBe(1.2);
    expect(scene.CAM_LOOKAHEAD_LEAD_S).toBe(0.2);
  });
  it("R-4.9 field-of-view kick", () => {
    expect(scene.CAM_FOV_KICK_DASH_DEG).toBe(3);
    expect(scene.CAM_FOV_KICK_ULT_DEG).toBe(4);
    expect(scene.CAM_FOV_KICK_LEVEL_DEG).toBe(2);
    expect(scene.CAM_FOV_KICK_MAX_DEG).toBe(4);
    expect(scene.CAM_FOV_KICK_RISE_S).toBe(0.05);
    expect(scene.CAM_FOV_KICK_HOLD_S).toBe(0.12);
    expect(scene.CAM_FOV_KICK_RETURN_S).toBe(0.3);
  });
  it("R-4.10 density pull-back", () => {
    expect(scene.CAM_DENSITY_RADIUS_M).toBe(12);
    expect(scene.CAM_DENSITY_LOW).toBe(8);
    expect(scene.CAM_DENSITY_HIGH).toBe(40);
    expect(scene.CAM_DENSITY_PULLBACK_M).toBe(1.5);
    expect(scene.CAM_DENSITY_SMOOTH_S).toBe(0.8);
  });
  it("R-4.11 threat lean", () => {
    expect(scene.CAM_THREAT_BIAS_FRAC).toBe(0.15);
    expect(scene.CAM_THREAT_BIAS_MAX_M).toBe(2.5);
    expect(scene.CAM_THREAT_BIAS_RANGE_M).toBe(25);
    expect(scene.CAM_THREAT_BIAS_SMOOTH_S).toBe(0.4);
  });
});

describe("rulebook values — pickups (R-24.12–R-24.15)", () => {
  it("R-24.12–R-24.15", () => {
    expect(scene.XP_MAGNET_ARC_RADIUS_M).toBe(5);
    expect(scene.XP_MAGNET_ARC_AMP_M).toBe(0.6);
    expect(scene.XP_MAGNET_LIFT_M).toBe(0.5);
    expect(PICKUP_SPARKLE_S).toBe(0.28);
    expect(scene.PICKUP_SPARKLE_MIN_INTERVAL_S).toBe(0.06);
    expect(LOOT_COLLECT_S).toBe(0.4);
    expect(scene.LOOT_COLLECT_MIN_INTERVAL_S).toBe(0.1);
    expect(WISP_PULSE_AMP).toBe(0.25);
    expect(WISP_PULSE_HZ).toBe(9);
    expect(WISP_HALO_SCALE).toBe(2.4);
  });
});

describe("rulebook values — level-up, dash, ultimate, run end, HUD (R-28.9–R-28.13)", () => {
  it("R-28.9, R-28.10, R-28.11 and R-28.12", () => {
    expect(LEVEL_UP_BURST_S).toBe(0.7);
    expect(SHAKE_LEVEL_UP).toBe(0.1);
    expect(scene.LEVEL_UP_BEAT_S).toBe(0.35);
    expect(DASH_CUE_S).toBe(0.25);
    expect(scene.DASH_CUE_COOLDOWN_S).toBe(0.2);
    expect(scene.HIT_PAUSE_ULTIMATE_S).toBe(0.07);
    expect(scene.RUN_END_BEAT_VICTORY_S).toBe(0.5);
    expect(scene.RUN_END_BEAT_DEFEAT_S).toBe(0.6);
    expect(scene.RUN_END_TIME_SCALE).toBe(0.35);
    expect(scene.RUN_END_SLOW_IN_S).toBe(0.12);
    expect(scene.RUN_END_PUSH_IN_M).toBe(1.6);
    expect(scene.RUN_END_BOSS_BLEND).toBe(0.5);
    expect(scene.RUN_END_FOCUS_MAX_M).toBe(2);
    expect(scene.RUN_END_FRAME_BOUND).toBe(0.5);
    expect(scene.RUN_END_LOW_POINT_M).toBe(0.4);
    expect(scene.RUN_END_LOS_STEP_M).toBe(0.25);
    expect(scene.RUN_END_PITCH_RAD).toBeCloseTo((60 * Math.PI) / 180, 12);
    expect(scene.RUN_END_PIVOT_HEIGHT_M).toBe(0.9);
    expect(scene.RUN_END_CLEAR_INNER_M).toBe(1.9);
    expect(scene.RUN_END_CLEAR_OUTER_M).toBe(2.8);
    expect(scene.CAM_FRAME_BOUND).toBe(0.6);
  });
  it("R-28.12: both beats sit in the 0.4–0.6 s the brief asks for", () => {
    for (const s of [scene.RUN_END_BEAT_VICTORY_S, scene.RUN_END_BEAT_DEFEAT_S]) {
      expect(s).toBeGreaterThanOrEqual(0.4);
      expect(s).toBeLessThanOrEqual(0.6);
    }
  });
  it("R-28.13 HUD reactions", () => {
    expect(ui.HUD_HURT_FLASH_S).toBe(0.45);
    expect(ui.HUD_HURT_MIN_STRENGTH).toBe(0.35);
    expect(ui.HUD_HURT_FULL_FRACTION).toBe(0.25);
    expect(ui.HUD_LOW_HEALTH_FRACTION).toBe(0.3);
    expect(ui.HUD_LOW_HEALTH_PULSE_S).toBe(1.2);
    expect(ui.HUD_LEVEL_FLASH_S).toBe(0.6);
    expect(ui.THREAT_ARROW_MIN_DIST_M).toBe(24);
    expect(ui.THREAT_ARROW_OFFSCREEN_DEG).toBe(50);
    expect(ui.THREAT_ARROW_MAX).toBe(3);
    expect(ui.THREAT_ARROW_QUANTUM_DEG).toBe(4);
    expect(ui.THREAT_ARROW_PUBLISH_S).toBe(0.066);
    expect(ui.HUD_NARROW_PX).toBe(670);
  });
});
