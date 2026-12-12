import { describe, expect, it } from "vitest";
import {
  DEFAULT_KEY_BINDINGS,
  REBINDABLE_ACTIONS,
  effectiveKeys,
  isBindableKeyCode,
  rebindKey,
  sanitizeKeyOverrides,
} from "@/core/contracts";
import { ACTION_BINDINGS, applyKeyOverrides, buildKeyBitMap } from "@/services/input";

describe("key rebinding (D-670): the pure rules", () => {
  it("the defaults here are the defaults in the bindings table", () => {
    applyKeyOverrides({});
    for (const action of REBINDABLE_ACTIONS) {
      expect(ACTION_BINDINGS[action].keyboard, action).toEqual([DEFAULT_KEY_BINDINGS[action]]);
    }
  });

  it("refuses the keys the menus own and malformed codes", () => {
    for (const code of [
      "Escape",
      "Enter",
      "Tab",
      "ArrowLeft",
      "KeyP",
      "Digit2",
      "",
      "a b",
      "Key-X",
    ]) {
      expect(isBindableKeyCode(code), code).toBe(false);
    }
    for (const code of ["KeyX", "Space", "ShiftRight", "Numpad4", "F5"]) {
      expect(isBindableKeyCode(code), code).toBe(true);
    }
  });

  it("binds a free key, and drops the override when an action returns to its default", () => {
    const moved = rebindKey({}, "jump", "KeyX")!;
    expect(moved).toEqual({ overrides: { jump: "KeyX" }, swapped: null });
    const back = rebindKey(moved.overrides, "jump", "Space")!;
    expect(back.overrides).toEqual({});
  });

  it("swaps with the action that holds the key, so no key is shared or lost", () => {
    const result = rebindKey({}, "jump", "KeyW")!;
    expect(result.swapped).toBe("moveForward");
    const keys = effectiveKeys(result.overrides);
    expect(keys.jump).toBe("KeyW");
    expect(keys.moveForward).toBe("Space");
    expect(new Set(Object.values(keys)).size).toBe(REBINDABLE_ACTIONS.length);
  });

  it("returns null for a reserved key", () => {
    expect(rebindKey({}, "dash", "Escape")).toBeNull();
  });

  it("sanitizes a saved record: unknown actions, bad codes, defaults and clashes are dropped", () => {
    expect(
      sanitizeKeyOverrides({
        jump: "KeyX",
        dash: "KeyA", // a default another action keeps
        bogus: "KeyZ",
        ultimate: "Escape",
        moveLeft: 5,
        moveBack: "KeyS", // its own default: no override
      }),
    ).toEqual({ jump: "KeyX" });
    expect(sanitizeKeyOverrides(null)).toEqual({});
    expect(sanitizeKeyOverrides(["KeyX"])).toEqual({});
  });
});

describe("key rebinding (D-670): the bindings table", () => {
  it("applyKeyOverrides edits the table, the key map follows, and {} restores the defaults", () => {
    try {
      applyKeyOverrides({ jump: "KeyX", moveForward: "ArrowUpLike" });
      expect(ACTION_BINDINGS.jump.keyboard).toEqual(["KeyX"]);
      const map = buildKeyBitMap();
      expect(map.has("KeyX")).toBe(true);
      expect(map.has("Space")).toBe(false);
    } finally {
      applyKeyOverrides({});
    }
    expect(ACTION_BINDINGS.jump.keyboard).toEqual(["Space"]);
    expect(buildKeyBitMap().has("Space")).toBe(true);
  });
});
