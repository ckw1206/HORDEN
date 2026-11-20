import { describe, expect, it, vi } from "vitest";
import { INPUT_BUTTON } from "@/core/input";
import { ACTION_BINDINGS, PAD_BUTTON, type ActionBinding, type ActionId } from "@/services/input";
import { makePadRig, press, release } from "../../../harness/fake-pad-source";

// R-33.10 (the service reports menu presses outside a live phase), R-33.8 (a button down as a
// live phase starts is swallowed until released), R-33.6 (the bindings table is the one key map).

const bit = (button: number): number => 1 << button;

/** Rebind `action` in the one table for the body, then put it back. */
function rebound(action: ActionId, binding: ActionBinding, body: () => void): void {
  const table = ACTION_BINDINGS as Record<ActionId, ActionBinding>;
  const before = table[action];
  table[action] = binding;
  try {
    body();
  } finally {
    table[action] = before;
  }
}

describe("R-33.10 menu presses from the input service", () => {
  it("R-33.10: a press outside a live phase reaches onMenuPress, and none reaches it in a live phase", () => {
    const seen: number[] = [];
    const rig = makePadRig({ onMenuPress: (b) => seen.push(b) });
    const pad = rig.source.connect();
    rig.phase("PAUSED");
    rig.step(2);
    press(pad, PAD_BUTTON.BOTTOM);
    rig.step();
    expect(seen).toEqual([bit(PAD_BUTTON.BOTTOM)]);
    release(pad, PAD_BUTTON.BOTTOM);
    rig.step();
    rig.live();
    rig.step(2);
    press(pad, PAD_BUTTON.BOTTOM);
    rig.step();
    expect(seen).toHaveLength(1);
    rig.dispose();
  });

  it("R-33.10: Start paused a live run once and, in the pause, is one press, not a second", () => {
    const seen: number[] = [];
    const rig = makePadRig({ onMenuPress: (b) => seen.push(b) });
    const pad = rig.source.connect();
    rig.live();
    rig.step(2);
    press(pad, PAD_BUTTON.START);
    rig.step();
    expect(rig.pause).toHaveBeenCalledTimes(1);
    rig.phase("PAUSED"); // the pause arrives with Start still down
    rig.step(10);
    expect(seen).toEqual([]);
    release(pad, PAD_BUTTON.START);
    rig.step();
    press(pad, PAD_BUTTON.START);
    rig.step();
    expect(seen).toEqual([bit(PAD_BUTTON.START)]);
    rig.dispose();
  });

  it("R-33.10: with no listener a press is dropped without error", () => {
    const rig = makePadRig();
    const pad = rig.source.connect();
    rig.phase("LEVEL_UP");
    rig.step(2);
    press(pad, PAD_BUTTON.BOTTOM);
    expect(() => rig.step()).not.toThrow();
    rig.dispose();
  });
});

describe("R-33.8 swallow until release", () => {
  it("R-33.8: the button that confirmed a menu is not also the first jump", () => {
    const rig = makePadRig();
    const pad = rig.source.connect();
    rig.phase("LEVEL_UP");
    rig.step(2);
    press(pad, PAD_BUTTON.BOTTOM); // the confirm
    rig.step(2);
    rig.live(); // the run resumes with the button still down
    const held = rig.step(5);
    expect(held.buttons & INPUT_BUTTON.JUMP).toBe(0);
    expect(held.pressed & INPUT_BUTTON.JUMP).toBe(0);
    release(pad, PAD_BUTTON.BOTTOM);
    rig.step();
    press(pad, PAD_BUTTON.BOTTOM);
    const fresh = rig.step();
    expect(fresh.pressed & INPUT_BUTTON.JUMP).toBe(INPUT_BUTTON.JUMP);
    expect(fresh.buttons & INPUT_BUTTON.JUMP).toBe(INPUT_BUTTON.JUMP);
    rig.dispose();
  });

  it("R-33.8: a button that was up at the phase start is not swallowed", () => {
    const rig = makePadRig();
    const pad = rig.source.connect();
    rig.phase("PAUSED");
    rig.step(2);
    rig.live();
    rig.step(2);
    press(pad, PAD_BUTTON.RIGHT_BUMPER);
    expect(rig.step().pressed & INPUT_BUTTON.DASH).toBe(INPUT_BUTTON.DASH);
    rig.dispose();
  });
});

describe("R-33.6 the bindings table is the one key map", () => {
  it("R-33.6: rebinding dash to ShiftRight in the table makes the service follow", () => {
    rebound("dash", { keyboard: ["ShiftRight"], pad: [], padDriven: "all" }, () => {
      const rig = makePadRig();
      rig.live();
      rig.key("ShiftLeft");
      expect(rig.step().buttons & INPUT_BUTTON.DASH).toBe(0);
      rig.keyUp("ShiftLeft");
      rig.key("ShiftRight");
      expect(rig.step().pressed & INPUT_BUTTON.DASH).toBe(INPUT_BUTTON.DASH);
      rig.dispose();
    });
  });

  it("R-33.6: rebinding a movement key follows too", () => {
    rebound("moveForward", { keyboard: ["ArrowUp"], pad: [], padDriven: "all" }, () => {
      const rig = makePadRig();
      rig.live();
      rig.key("KeyW");
      expect(rig.step().move).toEqual({ x: 0, y: 0 });
      rig.keyUp("KeyW");
      rig.key("ArrowUp");
      expect(rig.step().move.y).toBe(1);
      rig.dispose();
    });
  });

  it("R-33.6: the live pause alias is whatever non-Esc key the pause row holds", () => {
    rebound(
      "pause",
      { keyboard: ["Escape", "KeyO"], pad: [PAD_BUTTON.START], padDriven: "all" },
      () => {
        const rig = makePadRig();
        rig.live();
        rig.lock();
        const exit = vi.spyOn(rig.doc, "exitPointerLock");
        rig.key("KeyP");
        expect(exit).not.toHaveBeenCalled();
        rig.key("KeyO");
        expect(exit).toHaveBeenCalledTimes(1);
        rig.dispose();
      },
    );
  });
});
