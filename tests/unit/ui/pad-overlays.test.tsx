/**
 * The in-run overlays driven by the pad (R-33.10, `08` §10.4) and every handler reading the one
 * bindings table (R-33.6). A pad-only player pauses and resumes, picks a level-up card and acts
 * on the results; a rebinding in the table moves the key every handler acts on.
 */
import { describe, expect, it, vi } from "vitest";
import { ACTION_BINDINGS, PAD_BUTTON, type ActionBinding, type ActionId } from "@/services/input";
import {
  buildLevelUpView,
  createLevelUpActions,
  createPauseActions,
  createResultsActions,
  handleLevelUpKey,
  handleLevelUpPad,
  handlePauseKey,
  handlePausePad,
  handleResultsKey,
  handleResultsPad,
  type LevelUpKeyContext,
  type PauseFocus,
  type ResultsKeyContext,
} from "@/ui/overlays";
import { choice, fakeBridge, fixtureCopy, keyEvent } from "./fixtures";

function rebound(action: ActionId, patch: Partial<ActionBinding>, body: () => void): void {
  const table = ACTION_BINDINGS as Record<ActionId, ActionBinding>;
  const before = table[action];
  table[action] = { ...before, ...patch };
  try {
    body();
  } finally {
    table[action] = before;
  }
}

function levelUp(over: Parameters<typeof choice>[0] = {}, focusedIndex = 0) {
  const bridge = fakeBridge();
  const view = buildLevelUpView(choice(over), fixtureCopy);
  const focused: number[] = [];
  const ctx: LevelUpKeyContext = {
    view,
    focusedIndex,
    actions: createLevelUpActions(bridge, view),
    focusCard: (i) => focused.push(i),
  };
  return { bridge, ctx, focused };
}

describe("level-up by pad (R-33.10, 08 §7.4)", () => {
  it("the d-pad moves card focus and does not wrap past either end", () => {
    const mid = levelUp({}, 1);
    expect(handleLevelUpPad(PAD_BUTTON.DPAD_RIGHT, mid.ctx)).toBe(true);
    expect(handleLevelUpPad(PAD_BUTTON.DPAD_LEFT, mid.ctx)).toBe(true);
    expect(mid.focused).toEqual([2, 0]);
    const first = levelUp({}, 0);
    handleLevelUpPad(PAD_BUTTON.DPAD_LEFT, first.ctx);
    const last = levelUp({}, 2);
    handleLevelUpPad(PAD_BUTTON.DPAD_RIGHT, last.ctx);
    expect(first.focused).toEqual([0]);
    expect(last.focused).toEqual([2]);
  });

  it("the bottom face button picks the focused card, not the first", () => {
    const { bridge, ctx } = levelUp({}, 1);
    expect(handleLevelUpPad(PAD_BUTTON.BOTTOM, ctx)).toBe(true);
    expect(bridge.selectUpgrade).toHaveBeenCalledExactlyOnceWith("up_b");
  });

  it("reroll, banish and skip are the left, top and right face buttons, and budgets gate them", () => {
    const some = levelUp({ rerolls: 1, banishes: 1 }, 2);
    expect(handleLevelUpPad(PAD_BUTTON.LEFT, some.ctx)).toBe(true);
    expect(some.bridge.reroll).toHaveBeenCalledTimes(1);
    expect(handleLevelUpPad(PAD_BUTTON.TOP, some.ctx)).toBe(true);
    expect(some.bridge.banish).toHaveBeenCalledExactlyOnceWith("up_c");
    expect(handleLevelUpPad(PAD_BUTTON.RIGHT, some.ctx)).toBe(true);
    expect(some.bridge.skipLevelUp).toHaveBeenCalledTimes(1);
    const none = levelUp({ rerolls: 0, banishes: 0 });
    expect(handleLevelUpPad(PAD_BUTTON.LEFT, none.ctx)).toBe(false);
    expect(handleLevelUpPad(PAD_BUTTON.TOP, none.ctx)).toBe(false);
    expect(none.bridge.reroll).not.toHaveBeenCalled();
    expect(handleLevelUpPad(PAD_BUTTON.START, none.ctx)).toBe(false);
  });

  it("a second pick is dropped once the offer is resolved", () => {
    const { bridge, ctx } = levelUp();
    handleLevelUpPad(PAD_BUTTON.BOTTOM, ctx);
    handleLevelUpPad(PAD_BUTTON.BOTTOM, ctx);
    expect(bridge.selectUpgrade).toHaveBeenCalledTimes(1);
  });
});

describe("pause by pad (R-33.2, R-33.10, 08 §8.2)", () => {
  const focus = (
    onRange = false,
  ): PauseFocus & { moves: number[]; steps: number[]; activated: number } => {
    const state = { moves: [] as number[], steps: [] as number[], activated: 0 };
    return {
      moves: state.moves,
      steps: state.steps,
      get activated() {
        return state.activated;
      },
      move: (d) => state.moves.push(d),
      activate: () => {
        state.activated += 1;
      },
      step: (d) => {
        if (onRange) state.steps.push(d);
        return onRange;
      },
    };
  };

  it("left and right step a focused range and move no focus; up and down still move focus; confirm only activates", () => {
    const actions = createPauseActions(fakeBridge(), () => undefined);
    const f = focus(true);
    handlePausePad(PAD_BUTTON.DPAD_LEFT, "settings", actions, f);
    handlePausePad(PAD_BUTTON.DPAD_RIGHT, "settings", actions, f);
    handlePausePad(PAD_BUTTON.DPAD_DOWN, "settings", actions, f);
    handlePausePad(PAD_BUTTON.BOTTOM, "settings", actions, f);
    expect(f.steps).toEqual([-1, 1]);
    expect(f.moves).toEqual([1]);
    expect(f.activated).toBe(1);
    const off = focus(false);
    handlePausePad(PAD_BUTTON.DPAD_LEFT, "settings", actions, off);
    expect(off.moves, "off a range, left moves focus as before").toEqual([-1]);
  });

  it("Start resumes from the top step and the right face button resumes too", () => {
    for (const button of [PAD_BUTTON.START, PAD_BUTTON.RIGHT]) {
      const bridge = fakeBridge();
      const actions = createPauseActions(bridge, () => undefined);
      expect(handlePausePad(button, "menu", actions, focus())).toBe(true);
      expect(bridge.resume).toHaveBeenCalledTimes(1);
    }
  });

  it("the right face button goes back from Settings and the confirm step; Start does not resume there", () => {
    const steps: string[] = [];
    const bridge = fakeBridge();
    const actions = createPauseActions(bridge, (s) => steps.push(s));
    handlePausePad(PAD_BUTTON.RIGHT, "settings", actions, focus());
    handlePausePad(PAD_BUTTON.RIGHT, "confirm", actions, focus());
    expect(steps).toEqual(["menu", "menu"]);
    expect(handlePausePad(PAD_BUTTON.START, "settings", actions, focus())).toBe(false);
    expect(handlePausePad(PAD_BUTTON.START, "confirm", actions, focus())).toBe(false);
    expect(bridge.resume).not.toHaveBeenCalled();
    expect(bridge.abandonRun).not.toHaveBeenCalled();
  });

  it("the bottom face button activates the focused control and the d-pad moves focus", () => {
    const f = focus();
    const actions = createPauseActions(fakeBridge(), () => undefined);
    expect(handlePausePad(PAD_BUTTON.BOTTOM, "menu", actions, f)).toBe(true);
    handlePausePad(PAD_BUTTON.DPAD_DOWN, "menu", actions, f);
    handlePausePad(PAD_BUTTON.DPAD_UP, "menu", actions, f);
    handlePausePad(PAD_BUTTON.DPAD_RIGHT, "confirm", actions, f);
    handlePausePad(PAD_BUTTON.DPAD_LEFT, "confirm", actions, f);
    expect(f.activated).toBe(1);
    expect(f.moves).toEqual([1, -1, 1, -1]);
    expect(handlePausePad(PAD_BUTTON.TOP, "menu", actions, f)).toBe(false);
  });
});

describe("results by pad (R-33.10, 08 §10.2)", () => {
  const setup = (over: Partial<ResultsKeyContext> = {}) => {
    const bridge = fakeBridge();
    const skip = vi.fn();
    const ctx: ResultsKeyContext = {
      finished: true,
      canKeep: true,
      actions: createResultsActions(bridge),
      skip,
      ...over,
    };
    return { bridge, ctx, skip };
  };

  it("while the reveal plays any button advances it and acts on nothing", () => {
    const { bridge, ctx, skip } = setup({ finished: false });
    for (const b of [PAD_BUTTON.LEFT, PAD_BUTTON.TOP, PAD_BUTTON.RIGHT, PAD_BUTTON.DPAD_UP]) {
      expect(handleResultsPad(b, ctx)).toBe(true);
    }
    expect(skip).toHaveBeenCalledTimes(4);
    expect(bridge.restartRun).not.toHaveBeenCalled();
    expect(bridge.keepProgress).not.toHaveBeenCalled();
    expect(bridge.quitToMenu).not.toHaveBeenCalled();
  });

  it("once finished, left retries, top keeps progress on the guest path and right goes to Camp", () => {
    const a = setup();
    expect(handleResultsPad(PAD_BUTTON.LEFT, a.ctx)).toBe(true);
    expect(a.bridge.restartRun).toHaveBeenCalledTimes(1);
    const b = setup();
    expect(handleResultsPad(PAD_BUTTON.TOP, b.ctx)).toBe(true);
    expect(b.bridge.keepProgress).toHaveBeenCalledTimes(1);
    const c = setup();
    expect(handleResultsPad(PAD_BUTTON.RIGHT, c.ctx)).toBe(true);
    expect(c.bridge.quitToMenu).toHaveBeenCalledTimes(1);
    const noKeep = setup({ canKeep: false });
    expect(handleResultsPad(PAD_BUTTON.TOP, noKeep.ctx)).toBe(false);
    expect(noKeep.bridge.keepProgress).not.toHaveBeenCalled();
  });
});

describe("R-33.6 every menu handler reads the bindings table, not a literal key", () => {
  it("level-up: rebinding skip, reroll, banish, card focus and card pick moves the keys", () => {
    rebound("skip", { keyboard: ["KeyX"] }, () => {
      const old = levelUp();
      expect(handleLevelUpKey(keyEvent("Escape"), old.ctx)).toBe(false);
      expect(old.bridge.skipLevelUp).not.toHaveBeenCalled();
      const next = levelUp();
      expect(handleLevelUpKey(keyEvent("x", { code: "KeyX" }), next.ctx)).toBe(true);
      expect(next.bridge.skipLevelUp).toHaveBeenCalledTimes(1);
    });
    rebound("reroll", { keyboard: ["KeyZ"] }, () => {
      const t = levelUp({ rerolls: 1 });
      expect(handleLevelUpKey(keyEvent("r"), t.ctx)).toBe(false);
      expect(handleLevelUpKey(keyEvent("z", { code: "KeyZ" }), t.ctx)).toBe(true);
      expect(t.bridge.reroll).toHaveBeenCalledTimes(1);
    });
    rebound("banish", { keyboard: ["KeyV"] }, () => {
      const t = levelUp({ banishes: 1 });
      expect(handleLevelUpKey(keyEvent("b"), t.ctx)).toBe(false);
      expect(handleLevelUpKey(keyEvent("v", { code: "KeyV" }), t.ctx)).toBe(true);
    });
    rebound("navRight", { keyboard: ["KeyL"] }, () => {
      const t = levelUp();
      expect(handleLevelUpKey(keyEvent("ArrowRight"), t.ctx)).toBe(false);
      expect(handleLevelUpKey(keyEvent("l", { code: "KeyL" }), t.ctx)).toBe(true);
      expect(t.focused).toEqual([1]);
    });
    rebound("cardPick", { keyboard: ["KeyQ", "KeyW", "KeyE"] }, () => {
      const t = levelUp();
      expect(handleLevelUpKey(keyEvent("1"), t.ctx)).toBe(false);
      expect(handleLevelUpKey(keyEvent("w", { code: "KeyW" }), t.ctx)).toBe(true);
      expect(t.bridge.selectUpgrade).toHaveBeenCalledExactlyOnceWith("up_b");
    });
  });

  it("level-up: rebinding the pad buttons moves the buttons too", () => {
    rebound("skip", { pad: [PAD_BUTTON.LEFT_BUMPER] }, () => {
      const t = levelUp();
      expect(handleLevelUpPad(PAD_BUTTON.RIGHT, t.ctx)).toBe(false);
      expect(handleLevelUpPad(PAD_BUTTON.LEFT_BUMPER, t.ctx)).toBe(true);
      expect(t.bridge.skipLevelUp).toHaveBeenCalledTimes(1);
    });
  });

  it("pause: rebinding back and pause moves Esc and P", () => {
    rebound("back", { keyboard: ["KeyG"] }, () => {
      const bridge = fakeBridge();
      const actions = createPauseActions(bridge, () => undefined);
      expect(handlePauseKey(keyEvent("Escape"), "settings", actions)).toBe(false);
      expect(handlePauseKey(keyEvent("g", { code: "KeyG" }), "menu", actions)).toBe(true);
      expect(bridge.resume).toHaveBeenCalledTimes(1);
    });
    rebound("pause", { keyboard: ["KeyH"] }, () => {
      const bridge = fakeBridge();
      const actions = createPauseActions(bridge, () => undefined);
      expect(handlePauseKey(keyEvent("p", { code: "KeyP" }), "menu", actions)).toBe(false);
      expect(handlePauseKey(keyEvent("h", { code: "KeyH" }), "menu", actions)).toBe(true);
    });
  });

  it("results: rebinding retry, keep and camp moves R, K and Esc", () => {
    const ctxFor = (bridge: ReturnType<typeof fakeBridge>): ResultsKeyContext => ({
      finished: true,
      canKeep: true,
      actions: createResultsActions(bridge),
      skip: () => undefined,
    });
    const event = (code: string) => ({
      key: code,
      code,
      repeat: false,
      ctrlKey: false,
      altKey: false,
      metaKey: false,
      onButton: false,
      preventDefault: () => undefined,
    });
    rebound("retry", { keyboard: ["KeyY"] }, () => {
      const bridge = fakeBridge();
      expect(handleResultsKey(event("KeyR"), ctxFor(bridge))).toBe(false);
      expect(handleResultsKey(event("KeyY"), ctxFor(bridge))).toBe(true);
      expect(bridge.restartRun).toHaveBeenCalledTimes(1);
    });
    rebound("keep", { keyboard: ["KeyU"] }, () => {
      const bridge = fakeBridge();
      expect(handleResultsKey(event("KeyK"), ctxFor(bridge))).toBe(false);
      expect(handleResultsKey(event("KeyU"), ctxFor(bridge))).toBe(true);
      expect(bridge.keepProgress).toHaveBeenCalledTimes(1);
    });
    rebound("camp", { keyboard: ["KeyC"] }, () => {
      const bridge = fakeBridge();
      expect(handleResultsKey(event("Escape"), ctxFor(bridge))).toBe(false);
      expect(handleResultsKey(event("KeyC"), ctxFor(bridge))).toBe(true);
      expect(bridge.quitToMenu).toHaveBeenCalledTimes(1);
    });
  });
});
