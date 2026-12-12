import { describe, expect, it } from "vitest";
import {
  ACTION_BINDINGS,
  INPUT_DEADZONE,
  PAD_ASSIST_MEASURE_SEEDS,
  PAD_ASSIST_TRIGGER_GAP_PCT,
  PAD_BUTTON,
  PAD_CURVE_CHOICES,
  PAD_CURVE_DEFAULT,
  PAD_DEADZONE_DEFAULT,
  PAD_DEADZONE_RANGE,
  PAD_GLYPH_FAMILIES,
  PAD_GLYPH_STYLE_DEFAULT,
  PAD_LOOK_RATE_RAD_S,
  PAD_LOOK_SENS_DEFAULT,
  PAD_LOOK_SENS_RANGE,
  PAD_NAV_REPEAT_DELAY_FRAMES,
  PAD_NAV_REPEAT_FRAMES,
  PAD_XINPUT_HAT_PRESS,
  PAD_NAV_STICK_PRESS,
  PAD_NAV_STICK_RELEASE,
  PAD_PITCH_RATE_RATIO,
  PAD_SLOTS,
  PAD_STICK_OUTER,
  PAD_SWITCH_LOCKOUT_FRAMES,
  PAD_SWITCH_MOUSE_PX,
  PAD_SWITCH_STICK,
  PAD_SWITCH_WINDOW_FRAMES,
  PAD_TRIGGER_AXIS_REST,
  PAD_TRIGGER_PRESS,
  PAD_TRIGGER_RELEASE,
  PAD_VENDOR_MICROSOFT,
  PAD_VENDOR_NINTENDO,
  PAD_VENDOR_SONY,
} from "@/services/input";

// The only place the section 33 constants are compared with literals, as
// `tests/unit/rule-values.test.ts` does for the rest of the rulebook: a value changed in
// `src` without the rulebook fails here.

describe("section 33 constants pinned to the rulebook", () => {
  it("R-33.1: the method switching thresholds", () => {
    expect(PAD_SWITCH_STICK).toBe(0.5);
    expect(PAD_SWITCH_MOUSE_PX).toBe(40);
    expect(PAD_SWITCH_WINDOW_FRAMES).toBe(30);
    expect(PAD_SWITCH_LOCKOUT_FRAMES).toBe(30);
  });

  it("R-33.2: the polled pad slots", () => {
    expect(PAD_SLOTS).toBe(4);
  });

  it("R-33.3: stick shaping, with the default deadzone taken from R-14.6", () => {
    expect(INPUT_DEADZONE).toBe(0.15);
    expect(PAD_STICK_OUTER).toBe(0.95);
    expect(PAD_DEADZONE_DEFAULT).toBe(INPUT_DEADZONE);
    expect(PAD_DEADZONE_RANGE).toEqual({ min: 0.05, max: 0.4 });
    expect(PAD_CURVE_CHOICES).toEqual({ linear: 0, smooth: 0.5, precise: 1 });
    expect(PAD_CURVE_DEFAULT).toBe(0.5);
  });

  it("R-33.4: the look rate, pitch ratio and sensitivity range", () => {
    expect(PAD_LOOK_RATE_RAD_S).toBe(3.0);
    expect(PAD_PITCH_RATE_RATIO).toBe(0.6);
    expect(PAD_LOOK_SENS_RANGE).toEqual({ min: 0.25, max: 3.0 });
    expect(PAD_LOOK_SENS_DEFAULT).toBe(1.0);
  });

  it("R-33.5: the trigger hysteresis pair", () => {
    expect(PAD_TRIGGER_PRESS).toBe(0.5);
    expect(PAD_TRIGGER_RELEASE).toBe(0.35);
  });

  it("R-33.6: the default layout, as the bindings table states it", () => {
    expect(ACTION_BINDINGS.jump.pad).toEqual([PAD_BUTTON.BOTTOM]);
    expect(ACTION_BINDINGS.dash.pad).toEqual([PAD_BUTTON.RIGHT_BUMPER, PAD_BUTTON.RIGHT]);
    expect(ACTION_BINDINGS.ultimate.pad).toEqual([PAD_BUTTON.RIGHT_TRIGGER, PAD_BUTTON.TOP]);
    expect(ACTION_BINDINGS.pause.pad).toEqual([PAD_BUTTON.START]);
    expect(ACTION_BINDINGS.confirm.pad).toEqual([PAD_BUTTON.BOTTOM]);
    expect(ACTION_BINDINGS.back.pad).toEqual([PAD_BUTTON.RIGHT]);
    expect(ACTION_BINDINGS.tabPrev.pad).toEqual([PAD_BUTTON.LEFT_BUMPER]);
    expect(ACTION_BINDINGS.tabNext.pad).toEqual([PAD_BUTTON.RIGHT_BUMPER]);
    // The standard mapping's indices: bottom, right, left, top, ..., start, ..., guide.
    expect([PAD_BUTTON.BOTTOM, PAD_BUTTON.START, PAD_BUTTON.GUIDE]).toEqual([0, 9, 16]);
  });

  it("R-33.9: the glyph families have no shapes family, and the vendor ids and style default", () => {
    expect([...PAD_GLYPH_FAMILIES]).toEqual(["letters", "swapped", "plain"]);
    expect(PAD_VENDOR_SONY).toBe(0x054c);
    expect(PAD_VENDOR_MICROSOFT).toBe(0x045e);
    expect(PAD_VENDOR_NINTENDO).toBe(0x057e);
    expect(PAD_GLYPH_STYLE_DEFAULT).toBe("auto");
  });

  it("R-33.6: which prompts a pad drives in P1 (padDriven), as the rulebook lists them", () => {
    const driven = Object.entries(ACTION_BINDINGS)
      .filter(([, b]) => b.padDriven === "all")
      .map(([id]) => id)
      .sort();
    expect(driven).toEqual(
      [
        "jump",
        "dash",
        "ultimate",
        "pause",
        "cardPick",
        "reroll",
        "banish",
        "skip",
        "retry",
        "camp",
        "confirm",
        "back",
        "tabPrev",
        "tabNext",
        "moveForward",
        "moveBack",
        "moveLeft",
        "moveRight",
        "navUp",
        "navDown",
        "navLeft",
        "navRight",
      ].sort(),
    );
  });

  it("R-33.6, R-33.17: confirm and back are driven everywhere since D-669, the tab strips too, the roster and allocate not at all", () => {
    const where = (v: string): string[] =>
      Object.entries(ACTION_BINDINGS)
        .filter(([, b]) => b.padDriven === v)
        .map(([id]) => id)
        .sort();
    expect(where("in-run")).toEqual([]);
    expect(where("none")).toEqual(["allocate", "rosterNext", "rosterPrev"]);
    expect(ACTION_BINDINGS.tabPrev.padDriven).toBe("all");
    expect(ACTION_BINDINGS.tabNext.padDriven).toBe("all");
  });

  it("R-33.10: the menu press thresholds and repeat timing", () => {
    expect(PAD_NAV_STICK_PRESS).toBe(0.6);
    expect(PAD_NAV_STICK_RELEASE).toBe(0.4);
    expect(PAD_NAV_REPEAT_DELAY_FRAMES).toBe(24);
    expect(PAD_NAV_REPEAT_FRAMES).toBe(6);
  });

  it("R-33.16: the unmapped XInput hat press point", () => {
    expect(PAD_XINPUT_HAT_PRESS).toBe(0.5);
  });

  it("R-33.19: the trigger axis rest point", () => {
    expect(PAD_TRIGGER_AXIS_REST).toBe(-0.9);
  });

  it("R-33.15: the aim assist trigger gap, in percent of fires per minute", () => {
    expect(PAD_ASSIST_TRIGGER_GAP_PCT).toBe(5);
    expect(PAD_ASSIST_MEASURE_SEEDS).toBe(120);
  });
});
