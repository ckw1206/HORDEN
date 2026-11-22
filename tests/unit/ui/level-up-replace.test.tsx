/**
 * The level-up overlay's replace step (R-10.9, R-5.1; `08` §7.1, §7.4; `DECISIONS.md` D-568).
 * With every active slot full a new ability's card reads "Replaces a skill" and opens a second
 * step: choose the skill it replaces. Keyboard, mouse and pad each reach it; `Esc` and the pad's
 * back button go Back there instead of skipping; Skip still resolves the offer.
 */
import { describe, expect, it } from "vitest";
import { ABILITY_DEFS } from "@/content/abilities";
import { PAD_BUTTON } from "@/services/input";
import {
  buildLevelUpView,
  contentUpgradeCopy,
  createLevelUpActions,
  handleLevelUpKey,
  handleLevelUpPad,
  LevelUpOverlayView,
  type LevelUpKeyContext,
  type LevelUpView,
} from "@/ui/overlays";
import type { UiProjection } from "@/core/contracts";
import { byTestId, choice, fakeBridge, keyEvent, uid } from "./fixtures";

const NEW = uid("up_new_cinder_bolt");
const ATTR = uid("up_attr_damage");

const row = (slotIndex: number, abilityId: string, level: number) => ({
  slotIndex,
  abilityId,
  level,
  cooldownLeft: 0,
  cooldownMax: 1,
});

const FULL: UiProjection["activeAbilities"] = [
  row(0, "ember_mote", 2),
  row(1, "flame_nova", 1),
  row(2, "frost_shard", 3),
  row(3, "voltaic_arc", 1),
];

function viewWith(
  activeAbilities: UiProjection["activeAbilities"],
  locale: "en-US" | "zh-Hant-TW" = "en-US",
): LevelUpView {
  return buildLevelUpView(
    choice({
      candidates: [
        { upgradeDefId: ATTR, rarity: "Common", drawnIndex: 0 },
        { upgradeDefId: NEW, rarity: "Rare", drawnIndex: 1 },
      ],
    }),
    contentUpgradeCopy,
    { activeAbilities, picks: [] },
    locale,
  );
}

interface Harness {
  readonly bridge: ReturnType<typeof fakeBridge>;
  readonly ctx: LevelUpKeyContext;
  readonly calls: string[];
}

/**
 * `focusedButton` is the slot button holding real focus; `null` stands for focus on Skip or
 * Back (reached by `Tab`).
 */
function harness(
  replacing: number | null,
  slotFocus = 1,
  focusedIndex = 1,
  focusedButton: number | null = slotFocus,
): Harness {
  const bridge = fakeBridge();
  const view = viewWith(FULL);
  const calls: string[] = [];
  const ctx: LevelUpKeyContext = {
    view,
    focusedIndex,
    actions: createLevelUpActions(bridge, view),
    focusCard: (i) => calls.push(`card:${i}`),
    replacing,
    slotFocus,
    beginReplace: (i) => calls.push(`begin:${i}`),
    endReplace: () => calls.push("back"),
    focusSlot: (s) => calls.push(`slot:${s}`),
    focusedSlotButton: () => focusedButton ?? undefined,
  };
  return { bridge, ctx, calls };
}

describe("view (R-10.9, R-5.1)", () => {
  it("a NewAbility card with every slot full reads 'Replaces a skill'; with a free slot it counts the free slots", () => {
    const full = viewWith(FULL);
    expect(full.cards[1]).toMatchObject({
      needsReplace: true,
      compare: { next: "Replaces a skill" },
    });
    expect(full.cards[0]!.needsReplace).toBe(false);
    const free = viewWith(FULL.slice(0, 3));
    expect(free.cards[1]).toMatchObject({
      needsReplace: false,
      compare: { next: "1 of 4 slots free" },
    });
    expect(free.replace.slots).toEqual([]);
  });

  it("the replace step lists slots 0..3 with names and levels; slot 0 is locked with its reason", () => {
    const step = viewWith(FULL).replace;
    expect(step.heading).toBe("Choose a skill to replace");
    expect(step.note).toBe("New skill starts at Lv 1");
    expect(step.backLabel).toBe("Back");
    expect(step.slots.map((s) => [s.slotIndex, s.name, s.line, s.locked, s.hotkey])).toEqual([
      [0, "Ember Mote", "Basic attack cannot be replaced", true, null],
      [1, "Flame Nova", "Lost if replaced", false, "1"],
      [2, "Frost Shard", "Lost if replaced", false, "2"],
      [3, "Voltaic Arc", "Lost if replaced", false, "3"],
    ]);
  });

  it("every slot, slot 0 too, carries a level badge from the projection's level and the track's last level (R-10.9)", () => {
    const max = (id: string) => ABILITY_DEFS.find((d) => d.id === id)!.levelMax;
    const slots = viewWith(FULL).replace.slots;
    expect(slots.map((s) => [s.slotIndex, s.level, s.levelLabel])).toEqual(
      FULL.map((r) => [r.slotIndex, r.level, `Lv ${r.level} / ${max(r.abilityId)}`]),
    );
    expect(slots[2]!.levelLabel).toBe("Lv 3 / 5");
    // Changing only the projected level changes the badge: it is not a constant.
    const raised = viewWith(FULL.map((r) => (r.slotIndex === 2 ? { ...r, level: 4 } : r)));
    expect(raised.replace.slots[2]!.levelLabel).toBe("Lv 4 / 5");
    // An ability with no content record keeps the bare level.
    const unknown = viewWith(
      FULL.map((r) => (r.slotIndex === 3 ? { ...r, abilityId: "nope" } : r)),
    );
    expect(unknown.replace.slots[3]!.levelLabel).toBe("Lv 1");
    expect(viewWith(FULL, "zh-Hant-TW").replace.slots[2]!.levelLabel).toBe("Lv 3 / 5");
  });

  it("zh-Hant-TW strings follow the glossary (技能, 普通攻擊)", () => {
    const view = viewWith(FULL, "zh-Hant-TW");
    expect(view.cards[1]!.compare?.next).toBe("取代一項技能");
    expect(view.replace.heading).toBe("選擇要取代的技能");
    expect(view.replace.note).toBe("新技能從 Lv 1 開始");
    expect(view.replace.backLabel).toBe("返回");
    expect(view.replace.slots[0]!.line).toBe("普通攻擊無法取代");
    expect(view.replace.slots[2]!.line).toBe("取代後將失去");
  });
});

describe("actions (R-10.9)", () => {
  it("select ignores a card that needs a target; replace takes slot 1..3 only, once", () => {
    const { bridge, ctx } = harness(null);
    ctx.actions.select(NEW);
    ctx.actions.replace(NEW, 0);
    ctx.actions.replace(NEW, 4);
    ctx.actions.replace(ATTR, 2);
    expect(bridge.selectUpgrade).not.toHaveBeenCalled();
    ctx.actions.replace(NEW, 2);
    ctx.actions.replace(NEW, 3);
    expect(bridge.selectUpgrade).toHaveBeenCalledExactlyOnceWith(NEW, 2);
  });
});

describe("keyboard (08 §7.4)", () => {
  it("on the cards a digit on the new-ability card opens the replace step instead of selecting", () => {
    const { bridge, ctx, calls } = harness(null);
    expect(handleLevelUpKey(keyEvent("2"), ctx)).toBe(true);
    expect(calls).toEqual(["begin:1"]);
    expect(bridge.selectUpgrade).not.toHaveBeenCalled();
    // Another card still selects at once.
    expect(handleLevelUpKey(keyEvent("1"), ctx)).toBe(true);
    expect(bridge.selectUpgrade).toHaveBeenCalledExactlyOnceWith(ATTR);
  });

  it("in the replace step Esc goes Back and never skips", () => {
    const { bridge, ctx, calls } = harness(1);
    const esc = keyEvent("Escape");
    expect(handleLevelUpKey(esc, ctx)).toBe(true);
    expect(esc.preventDefault).toHaveBeenCalled();
    expect(calls).toEqual(["back"]);
    expect(bridge.skipLevelUp).not.toHaveBeenCalled();
    // On the cards the same key still skips.
    const cards = harness(null);
    handleLevelUpKey(keyEvent("Escape"), cards.ctx);
    expect(cards.bridge.skipLevelUp).toHaveBeenCalledTimes(1);
  });

  it("digits 1-3 take that slot", () => {
    const { bridge, ctx } = harness(1);
    expect(handleLevelUpKey(keyEvent("3"), ctx)).toBe(true);
    expect(bridge.selectUpgrade).toHaveBeenCalledExactlyOnceWith(NEW, 3);
  });

  it("arrows move slot focus within 1..3 without wrapping; Enter takes the focused slot", () => {
    const mid = harness(1, 2);
    handleLevelUpKey(keyEvent("ArrowLeft"), mid.ctx);
    handleLevelUpKey(keyEvent("ArrowRight"), mid.ctx);
    expect(mid.calls).toEqual(["slot:1", "slot:3"]);
    const first = harness(1, 1);
    handleLevelUpKey(keyEvent("ArrowLeft"), first.ctx);
    expect(first.calls).toEqual(["slot:1"]);
    const enter = harness(1, 2);
    expect(handleLevelUpKey(keyEvent("Enter"), enter.ctx)).toBe(true);
    expect(enter.bridge.selectUpgrade).toHaveBeenCalledExactlyOnceWith(NEW, 2);
  });

  it("Enter with focus on Skip or Back falls through to that button, replacing nothing", () => {
    const off = harness(1, 2, 1, null);
    const enter = keyEvent("Enter");
    expect(handleLevelUpKey(enter, off.ctx)).toBe(false);
    expect(enter.preventDefault).not.toHaveBeenCalled();
    expect(off.bridge.selectUpgrade).not.toHaveBeenCalled();
    expect(off.calls).toEqual([]);
  });

  it("Enter takes the slot button holding real focus, not the remembered slot focus", () => {
    const t = harness(1, 1, 1, 3);
    expect(handleLevelUpKey(keyEvent("Enter"), t.ctx)).toBe(true);
    expect(t.bridge.selectUpgrade).toHaveBeenCalledExactlyOnceWith(NEW, 3);
  });
});

describe("pad (R-33.10)", () => {
  it("on the cards BOTTOM on the new-ability card opens the replace step", () => {
    const { bridge, ctx, calls } = harness(null, 1, 1);
    expect(handleLevelUpPad(PAD_BUTTON.BOTTOM, ctx)).toBe(true);
    expect(calls).toEqual(["begin:1"]);
    expect(bridge.selectUpgrade).not.toHaveBeenCalled();
  });

  it("in the replace step the d-pad moves, BOTTOM confirms and RIGHT goes Back (not Skip)", () => {
    const move = harness(1, 1);
    handleLevelUpPad(PAD_BUTTON.DPAD_RIGHT, move.ctx);
    expect(move.calls).toEqual(["slot:2"]);
    const confirm = harness(1, 3);
    expect(handleLevelUpPad(PAD_BUTTON.BOTTOM, confirm.ctx)).toBe(true);
    expect(confirm.bridge.selectUpgrade).toHaveBeenCalledExactlyOnceWith(NEW, 3);
    const back = harness(1, 1);
    expect(handleLevelUpPad(PAD_BUTTON.RIGHT, back.ctx)).toBe(true);
    expect(back.calls).toEqual(["back"]);
    expect(back.bridge.skipLevelUp).not.toHaveBeenCalled();
  });
});

describe("mouse (08 §7.4)", () => {
  function tree(replacing: number | null) {
    const bridge = fakeBridge();
    const view = viewWith(FULL);
    const calls: string[] = [];
    const node = LevelUpOverlayView({
      view,
      focusedIndex: 1,
      actions: createLevelUpActions(bridge, view),
      replacing,
      slotFocus: 1,
      onBeginReplace: (i) => calls.push(`begin:${i}`),
      onBack: () => calls.push("back"),
    });
    const el = (id: string) => {
      const [found] = byTestId(node, id);
      expect(found, id).toBeDefined();
      return found!;
    };
    const click = (id: string): void => (el(id).props["onClick"] as () => void)();
    return { bridge, calls, el, click, node };
  }

  it("the replace step renders each slot's level badge with its level", () => {
    const t = tree(1);
    for (const r of FULL) {
      const badge = t.el(`level-up-slot-level-${r.slotIndex}`);
      expect(badge.props["data-level"]).toBe(r.level);
      expect(badge.props["children"]).toBe(`Lv ${r.level} / 5`);
    }
  });

  it("clicking the new-ability card opens the replace step; the cards step shows no slots", () => {
    const t = tree(null);
    t.click("level-up-card-1");
    expect(t.calls).toEqual(["begin:1"]);
    expect(t.bridge.selectUpgrade).not.toHaveBeenCalled();
    expect(byTestId(t.node, "level-up-replace")).toHaveLength(0);
  });

  it("the replace step replaces the cards; clicking a slot replaces it, slot 0 is disabled, Back returns", () => {
    const t = tree(1);
    expect(byTestId(t.node, "level-up-card-0")).toHaveLength(0);
    expect(t.el("level-up-slot-0").props["disabled"]).toBe(true);
    expect(t.el("level-up-slot-2").props["disabled"]).toBe(false);
    t.click("level-up-back");
    expect(t.calls).toEqual(["back"]);
    t.click("level-up-slot-2");
    expect(t.bridge.selectUpgrade).toHaveBeenCalledExactlyOnceWith(NEW, 2);
  });

  /** The `InputPrompt` actions among a button's children. */
  function promptActions(button: { props: Record<string, unknown> }): string[] {
    const kids = ([] as unknown[]).concat(button.props["children"]);
    return kids
      .map((k) => (k as { props?: { action?: string } } | null)?.props?.action)
      .filter((a): a is string => a !== undefined);
  }

  it("Skip shows its keycap on the cards and none in the replace step, where Esc goes Back", () => {
    expect(promptActions(tree(null).el("level-up-skip"))).toEqual(["skip"]);
    expect(tree(null).el("level-up-skip").props["aria-keyshortcuts"]).toBe("Escape");
    const step = tree(1);
    expect(promptActions(step.el("level-up-skip"))).toEqual([]);
    expect(step.el("level-up-skip").props["aria-keyshortcuts"]).toBeUndefined();
    expect(promptActions(step.el("level-up-back"))).toEqual(["back"]);
  });

  it("Skip stays visible and resolves the offer from the replace step", () => {
    const t = tree(1);
    t.click("level-up-skip");
    expect(t.bridge.skipLevelUp).toHaveBeenCalledTimes(1);
    expect(tree(null).el("level-up-skip")).toBeDefined();
  });
});
