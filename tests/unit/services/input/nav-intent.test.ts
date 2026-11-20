import { describe, expect, it } from "vitest";
import {
  forEachPress,
  PAD_BUTTON,
  PAD_NAV_REPEAT_DELAY_FRAMES,
  PAD_NAV_REPEAT_FRAMES,
  PAD_NAV_STICK_PRESS,
  PAD_NAV_STICK_RELEASE,
} from "@/services/input";
import { createNavIntents, type NavOutput } from "@/services/input/pad/nav-intent";
import { createPadState, type PadState } from "@/services/input/pad/pad-state";

// R-33.10 (menu presses) and R-33.8 (a button down at a seed presses nothing until released).

function pad(): PadState {
  const p = createPadState();
  p.connected = true;
  p.standard = true;
  return p;
}

const bit = (button: number): number => 1 << button;

/** Step `count` frames and return the presses of each. */
function run(nav: ReturnType<typeof createNavIntents>, p: PadState, count: number): number[] {
  const out: NavOutput = { pressed: 0 };
  const seen: number[] = [];
  for (let i = 0; i < count; i += 1) {
    nav.step(p, out);
    seen.push(out.pressed);
  }
  return seen;
}

describe("R-33.10 menu presses", () => {
  it("R-33.10: a face button presses once on its rising edge and never repeats", () => {
    const nav = createNavIntents();
    const p = pad();
    run(nav, p, 2); // the seed, then one quiet frame
    p.buttons = bit(PAD_BUTTON.BOTTOM);
    const seen = run(nav, p, 60);
    expect(seen[0]).toBe(bit(PAD_BUTTON.BOTTOM));
    expect(seen.slice(1).every((m) => m === 0)).toBe(true);
    p.buttons = 0;
    run(nav, p, 1);
    p.buttons = bit(PAD_BUTTON.BOTTOM);
    expect(run(nav, p, 1)[0]).toBe(bit(PAD_BUTTON.BOTTOM));
  });

  it("R-33.10: the stick presses at PAD_NAV_STICK_PRESS and not below, and a direction is the d-pad button", () => {
    const nav = createNavIntents();
    const p = pad();
    run(nav, p, 2);
    p.lx = PAD_NAV_STICK_PRESS - 0.01;
    expect(run(nav, p, 1)[0]).toBe(0);
    p.lx = PAD_NAV_STICK_PRESS;
    expect(run(nav, p, 1)[0]).toBe(bit(PAD_BUTTON.DPAD_RIGHT));
    p.lx = -1;
    run(nav, p, 1); // right releases
    expect(run(nav, p, 1)[0]).toBe(0);
  });

  it("R-33.10: up is the stick's negative y, and the d-pad presses its own direction", () => {
    const nav = createNavIntents();
    const p = pad();
    run(nav, p, 2);
    p.ly = -1;
    expect(run(nav, p, 1)[0]).toBe(bit(PAD_BUTTON.DPAD_UP));
    p.ly = 0;
    run(nav, p, 1);
    p.buttons = bit(PAD_BUTTON.DPAD_LEFT);
    expect(run(nav, p, 1)[0]).toBe(bit(PAD_BUTTON.DPAD_LEFT));
  });

  it("R-33.10: a direction holds until PAD_NAV_STICK_RELEASE, then repeats on the delay and the period", () => {
    const nav = createNavIntents();
    const p = pad();
    run(nav, p, 2);
    p.lx = 1;
    const frames = PAD_NAV_REPEAT_DELAY_FRAMES + 3 * PAD_NAV_REPEAT_FRAMES + 1;
    const seen = run(nav, p, frames);
    const at = seen.map((m, i) => (m === 0 ? -1 : i)).filter((i) => i >= 0);
    expect(at).toEqual([
      0,
      PAD_NAV_REPEAT_DELAY_FRAMES,
      PAD_NAV_REPEAT_DELAY_FRAMES + PAD_NAV_REPEAT_FRAMES,
      PAD_NAV_REPEAT_DELAY_FRAMES + 2 * PAD_NAV_REPEAT_FRAMES,
      PAD_NAV_REPEAT_DELAY_FRAMES + 3 * PAD_NAV_REPEAT_FRAMES,
    ]);
    // Hysteresis: easing off to just above the release value keeps the direction held.
    p.lx = PAD_NAV_STICK_RELEASE + 0.01;
    expect(run(nav, p, PAD_NAV_REPEAT_FRAMES * 2).some((m) => m !== 0)).toBe(true);
    // Below the release value the direction ends and the repeat stops.
    p.lx = PAD_NAV_STICK_RELEASE - 0.01;
    run(nav, p, 1);
    expect(run(nav, p, 60).every((m) => m === 0)).toBe(true);
  });

  it("R-33.10: a diagonal presses the dominant axis only", () => {
    const nav = createNavIntents();
    const p = pad();
    run(nav, p, 2);
    p.lx = 0.9;
    p.ly = 0.7;
    expect(run(nav, p, 1)[0]).toBe(bit(PAD_BUTTON.DPAD_RIGHT));
  });

  it("R-33.8: a button or direction already down when the producer seeds presses nothing until released", () => {
    const nav = createNavIntents();
    const p = pad();
    p.buttons = bit(PAD_BUTTON.BOTTOM) | bit(PAD_BUTTON.DPAD_DOWN);
    p.lx = 1;
    const seen = run(nav, p, PAD_NAV_REPEAT_DELAY_FRAMES + PAD_NAV_REPEAT_FRAMES + 2);
    expect(seen.every((m) => m === 0)).toBe(true);
    nav.reseed(); // a phase change
    expect(run(nav, p, 40).every((m) => m === 0)).toBe(true);
    p.buttons = 0;
    p.lx = 0;
    run(nav, p, 1);
    p.buttons = bit(PAD_BUTTON.BOTTOM);
    expect(run(nav, p, 1)[0]).toBe(bit(PAD_BUTTON.BOTTOM));
  });

  it("R-33.10: no pad, or a pad with another layout, presses nothing", () => {
    const nav = createNavIntents();
    const out: NavOutput = { pressed: 1 };
    nav.step(null, out);
    expect(out.pressed).toBe(0);
    const odd = pad();
    odd.standard = false;
    odd.buttons = bit(PAD_BUTTON.BOTTOM);
    nav.step(odd, out);
    expect(out.pressed).toBe(0);
  });

  it("R-33.10: forEachPress visits set bits lowest first", () => {
    const seen: number[] = [];
    forEachPress(bit(PAD_BUTTON.START) | bit(PAD_BUTTON.BOTTOM) | bit(PAD_BUTTON.DPAD_UP), (b) =>
      seen.push(b),
    );
    expect(seen).toEqual([PAD_BUTTON.BOTTOM, PAD_BUTTON.START, PAD_BUTTON.DPAD_UP]);
  });
});
