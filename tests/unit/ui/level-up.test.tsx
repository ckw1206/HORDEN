/**
 * Level-up overlay (`08` §7.1, §7.3, §7.4, §10.6, §10.8). Rules: R-9.9 (order), R-9.10
 * (reroll / banish budgets, skip always available), R-10.2 (rarity word + glyph).
 */
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  buildLevelUpView,
  clampIndex,
  contentUpgradeCopy,
  createLevelUpActions,
  handleLevelUpKey,
  LevelUpOverlayView,
  offerKey,
  type LevelUpKeyContext,
  type LevelUpView,
} from "@/ui/overlays";
import { RunUiRoot } from "@/ui/root";
import { createRunUiStore } from "@/ui/store";
import { UPGRADE_DEFS } from "@/content/upgrades";
import {
  byTestId,
  choice,
  fakeBridge,
  fixtureCopy,
  keyEvent,
  levelUpProjection,
  plain,
  projection,
  uid,
} from "./fixtures";

const viewFor = (over: Parameters<typeof choice>[0] = {}): LevelUpView =>
  buildLevelUpView(choice(over), fixtureCopy);

const rootHtml = (p: ReturnType<typeof projection>) =>
  plain(
    renderToString(
      <RunUiRoot
        store={createRunUiStore({ projection: p })}
        bridge={fakeBridge()}
        resolveCopy={fixtureCopy}
      />,
    ),
  );

describe("overlay visibility (08 §7, §7.7)", () => {
  it("is shown when the phase is LEVEL_UP and an offer is published", () => {
    const html = rootHtml(levelUpProjection());
    expect(html).toContain('data-testid="level-up-overlay"');
    expect(html).toContain("Sharpened Claws");
  });

  it("is hidden in RUN_ACTIVE, with or without a stale offer", () => {
    expect(rootHtml(projection())).not.toContain("level-up-overlay");
    expect(rootHtml(projection({ choice: choice() }))).not.toContain("level-up-overlay");
  });

  it("is hidden in LEVEL_UP when no offer is published", () => {
    expect(rootHtml(projection({ phase: "LEVEL_UP" }))).not.toContain("level-up-overlay");
  });
});

describe("cards (08 §7.1, §7.2)", () => {
  it("lists every candidate in the order given and never re-sorts (R-9.9)", () => {
    const view = buildLevelUpView(
      choice({
        candidates: [
          { upgradeDefId: uid("up_c"), rarity: "Epic", drawnIndex: 7 },
          { upgradeDefId: uid("up_a"), rarity: "Common", drawnIndex: 2 },
        ],
      }),
      fixtureCopy,
    );
    expect(view.cards.map((c) => c.upgradeDefId)).toEqual(["up_c", "up_a"]);
    expect(view.cards.map((c) => c.hotkey)).toEqual(["1", "2"]);
  });

  it("each card shows name, description, category, rarity word and glyph", () => {
    const html = rootHtml(levelUpProjection());
    expect(html).toContain("Copy for Thick Hide");
    expect(html).toContain("Attribute");
    for (const word of ["Common", "Rare", "Legendary"]) expect(html).toContain(word);
    for (const glyph of ["◇", "◆", "★"]) expect(html).toContain(glyph);
  });

  it("a candidate with no record shows its id, visibly", () => {
    const view = buildLevelUpView(
      choice({ candidates: [{ upgradeDefId: uid("ghost"), rarity: "Common", drawnIndex: 0 }] }),
      fixtureCopy,
    );
    expect(view.cards[0]?.name).toBe("ghost");
    expect(view.cards[0]?.description).toBe("");
    expect(view.cards[0]?.categoryLabel).toBeNull();
  });

  it("resolves real offered upgrades from the shipped content", () => {
    const def = UPGRADE_DEFS[0];
    expect(def).toBeDefined();
    if (def === undefined) return;
    const copy = contentUpgradeCopy(def.id);
    expect(copy).toMatchObject({
      name: def.name,
      description: def.description,
      category: def.category,
    });
    expect(contentUpgradeCopy(uid("no_such_upgrade"))).toBeUndefined();
  });
});

/** The rendered `<button>` carrying `testId`, open tag through its label. */
const button = (html: string, testId: string): string =>
  new RegExp(`<button[^>]*data-testid="${testId}"[^>]*>.*?</button>`).exec(html)?.[0] ?? "";

describe("controls at count 0 versus above 0 (R-9.10, 08 §7.3; AGENTS.md §5)", () => {
  it("renders reroll and banish disabled with their No … labels when both budgets are 0", () => {
    const html = rootHtml(levelUpProjection({ rerolls: 0, banishes: 0 }));
    const reroll = button(html, "level-up-reroll");
    const banish = button(html, "level-up-banish");
    expect(reroll).toMatch(/disabled/);
    expect(reroll).toContain("No rerolls");
    expect(banish).toMatch(/disabled/);
    expect(banish).toContain("No banishes");
  });

  it("enables reroll when rerolls > 0, showing the count; banish stays disabled", () => {
    const html = rootHtml(levelUpProjection({ rerolls: 2, banishes: 0 }));
    expect(button(html, "level-up-reroll")).not.toMatch(/disabled/);
    expect(button(html, "level-up-reroll")).toContain("Reroll (2)");
    expect(button(html, "level-up-banish")).toMatch(/disabled/);
  });

  it("enables banish when banishes > 0, showing the count; reroll stays disabled", () => {
    const html = rootHtml(levelUpProjection({ rerolls: 0, banishes: 1 }));
    expect(button(html, "level-up-banish")).not.toMatch(/disabled/);
    expect(button(html, "level-up-banish")).toContain("(1)");
    expect(button(html, "level-up-reroll")).toContain("No rerolls");
  });

  it("always renders skip enabled with its Esc keycap: it has no budget (R-9.10, 08 §7.3)", () => {
    for (const p of [levelUpProjection(), levelUpProjection({ rerolls: 3, banishes: 3 })]) {
      const skip = button(rootHtml(p), "level-up-skip");
      expect(skip).not.toBe("");
      expect(skip).not.toMatch(/disabled/);
      expect(skip).toContain('aria-keyshortcuts="Escape"');
      expect(skip).toContain('data-prompt="keyboard-mouse"');
      expect(skip).toContain(">Esc</kbd>");
    }
  });

  it("has no close control: skip resolves the offer, nothing closes it (08 §7.4)", () => {
    const html = rootHtml(levelUpProjection());
    expect(html).not.toMatch(/aria-label="Close"|level-up-close/);
  });
});

describe("F3 compare row and level line (08 §7.1, UI v2 C10)", () => {
  const real = (id: string, rarity: "Common" | "Rare" | "Legendary" = "Common") => ({
    upgradeDefId: uid(id),
    rarity,
    drawnIndex: 0,
  });
  const card = (id: string, build?: Parameters<typeof buildLevelUpView>[2]) =>
    buildLevelUpView(choice({ candidates: [real(id)] }), contentUpgradeCopy, build).cards[0];
  const slot = (abilityId: string, level: number) => ({
    slotIndex: 0,
    abilityId,
    level,
    cooldownLeft: 0,
    cooldownMax: 1,
  });

  it("an ability upgrade shows Lv c → n and the track's now → next text (04 §6)", () => {
    const c = card("up_ability_cinder_bolt", {
      activeAbilities: [slot("cinder_bolt", 3)],
      picks: [],
    });
    expect(c?.levelLine).toBe("Lv 3 → 4 / 5");
    expect(c?.reachesMax).toBe(false);
    expect(c?.compare).toEqual({ now: "Burn chance +15%.", next: "Jets one extra pillar." });
    expect(c?.effectText).toBe("Jets one extra pillar.");
  });

  it("the pick that reaches the last level wears the MAX badge", () => {
    const c = card("up_ability_cinder_bolt", {
      activeAbilities: [slot("cinder_bolt", 4)],
      picks: [],
    });
    expect(c?.levelLine).toBe("Lv 4 → 5 / 5");
    expect(c?.reachesMax).toBe(true);
    expect(c?.maxBadge).toBe("MAX");
  });

  it("a pick past the last level reads MAX+N (D-652)", () => {
    const c = card("up_ability_cinder_bolt", {
      activeAbilities: [slot("cinder_bolt", 5)],
      picks: [],
    });
    expect(c?.reachesMax).toBe(true);
    expect(c?.maxBadge).toBe("MAX+1");
  });

  it("a new ability shows New and the free active slots (R-5.1)", () => {
    const c = card("up_new_flame_nova", {
      activeAbilities: [slot("cinder_bolt", 1)],
      picks: [],
    });
    expect(c?.levelLine).toBe("New");
    expect(c?.compare?.next).toBe("3 of 4 slots free");
  });

  it("an evolution shows Evolve and the ability it replaces (R-10.12)", () => {
    const special = UPGRADE_DEFS.find((d) => d.category === "Special");
    expect(special).toBeDefined();
    const c = card(special?.id ?? "");
    expect(c?.levelLine).toBe("Evolve");
    expect(c?.compare?.next).toBe("Replaces Blaze Pillar");
  });

  it("an attribute's level comes from the F2 picks; no compare row", () => {
    const attr = UPGRADE_DEFS.find((d) => d.category === "Attribute");
    expect(attr).toBeDefined();
    const id = attr?.id ?? uid("");
    expect(card(id)?.levelLine).toBe("New");
    const picked = card(id, {
      activeAbilities: [],
      picks: [{ upgradeDefId: id, category: "Attribute", newLevel: 2 }],
    });
    expect(picked?.levelLine).toMatch(/^Lv 2 → 3 \/ \d+$/);
    expect(picked?.compare).toBeNull();
  });
});

describe("handlers the component wires call the bridge (08 §3.4)", () => {
  const setup = (over: Parameters<typeof choice>[0] = {}) => {
    const bridge = fakeBridge();
    const view = viewFor(over);
    const tree = LevelUpOverlayView({
      view,
      focusedIndex: 1,
      actions: createLevelUpActions(bridge, view),
    });
    const click = (id: string): void => {
      const [el] = byTestId(tree, id);
      expect(el, id).toBeDefined();
      (el?.props["onClick"] as () => void)();
    };
    return { bridge, click };
  };

  it("clicking a card calls selectUpgrade with that card's id", () => {
    const { bridge, click } = setup();
    click("level-up-card-2");
    expect(bridge.selectUpgrade).toHaveBeenCalledExactlyOnceWith("up_c");
  });

  it("clicking skip calls skipLevelUp", () => {
    const { bridge, click } = setup();
    click("level-up-skip");
    expect(bridge.skipLevelUp).toHaveBeenCalledTimes(1);
    expect(bridge.selectUpgrade).not.toHaveBeenCalled();
  });

  it("clicking reroll calls reroll", () => {
    const { bridge, click } = setup({ rerolls: 1 });
    click("level-up-reroll");
    expect(bridge.reroll).toHaveBeenCalledTimes(1);
  });

  it("clicking banish banishes the focused card", () => {
    const { bridge, click } = setup({ banishes: 1 });
    click("level-up-banish");
    expect(bridge.banish).toHaveBeenCalledExactlyOnceWith("up_b");
  });
});

describe("actions guard the bridge (R-9.10)", () => {
  it("drops select for an id that is not on the offer", () => {
    const bridge = fakeBridge();
    createLevelUpActions(bridge, viewFor()).select(uid("not_offered"));
    expect(bridge.selectUpgrade).not.toHaveBeenCalled();
  });

  it("the first resolving command wins; select and skip after it are dropped", () => {
    const bridge = fakeBridge();
    const actions = createLevelUpActions(bridge, viewFor());
    actions.select(uid("up_a"));
    actions.select(uid("up_b"));
    actions.skip();
    expect(bridge.selectUpgrade).toHaveBeenCalledExactlyOnceWith("up_a");
    expect(bridge.skipLevelUp).not.toHaveBeenCalled();
  });

  it("a fresh actions object for a new offer sends again", () => {
    const bridge = fakeBridge();
    createLevelUpActions(bridge, viewFor({ level: 4 })).select(uid("up_a"));
    createLevelUpActions(bridge, viewFor({ level: 5 })).select(uid("up_a"));
    expect(bridge.selectUpgrade).toHaveBeenCalledTimes(2);
  });

  it("reroll and banish are dropped at budget 0 and sent above it", () => {
    const bridge = fakeBridge();
    const none = createLevelUpActions(bridge, viewFor());
    none.reroll();
    none.banish(uid("up_a"));
    expect(bridge.reroll).not.toHaveBeenCalled();
    expect(bridge.banish).not.toHaveBeenCalled();
    const some = createLevelUpActions(bridge, viewFor({ rerolls: 1, banishes: 1 }));
    some.reroll();
    some.reroll();
    some.banish(uid("up_c"));
    expect(bridge.reroll).toHaveBeenCalledTimes(2);
    expect(bridge.banish).toHaveBeenCalledExactlyOnceWith("up_c");
  });
});

describe("offerKey", () => {
  it("changes with the level, candidates and budgets, and not otherwise", () => {
    const base = offerKey(viewFor());
    expect(offerKey(viewFor())).toBe(base);
    expect(offerKey(viewFor({ level: 5 }))).not.toBe(base);
    expect(offerKey(viewFor({ rerolls: 1 }))).not.toBe(base);
    expect(offerKey(viewFor({ banishes: 1 }))).not.toBe(base);
    expect(
      offerKey(
        viewFor({ candidates: [{ upgradeDefId: uid("up_a"), rarity: "Common", drawnIndex: 0 }] }),
      ),
    ).not.toBe(base);
  });
});

describe("keyboard (08 §7.4, §10.6, §10.8)", () => {
  const setup = (over: Parameters<typeof choice>[0] = {}, focusedIndex = 0) => {
    const bridge = fakeBridge();
    const view = viewFor(over);
    const focused: number[] = [];
    const ctx: LevelUpKeyContext = {
      view,
      focusedIndex,
      actions: createLevelUpActions(bridge, view),
      focusCard: (i) => focused.push(i),
    };
    return { bridge, ctx, focused };
  };

  it("digits 1, 2, 3 select the card at that position", () => {
    for (const [key, id] of [
      ["1", "up_a"],
      ["2", "up_b"],
      ["3", "up_c"],
    ] as const) {
      const { bridge, ctx } = setup();
      const event = keyEvent(key);
      expect(handleLevelUpKey(event, ctx)).toBe(true);
      expect(event.preventDefault).toHaveBeenCalledTimes(1);
      expect(bridge.selectUpgrade).toHaveBeenCalledExactlyOnceWith(id);
    }
  });

  it("a digit past the last card falls through", () => {
    const { bridge, ctx } = setup();
    const event = keyEvent("4");
    expect(handleLevelUpKey(event, ctx)).toBe(false);
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(bridge.selectUpgrade).not.toHaveBeenCalled();
  });

  it("the physical digit row selects whatever the legend prints (`08` §10.2)", () => {
    const { bridge, ctx } = setup();
    const event = keyEvent("&", { code: "Digit1" }); // an AZERTY top row legend at position 1
    expect(handleLevelUpKey(event, ctx)).toBe(true);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(bridge.selectUpgrade).toHaveBeenCalledExactlyOnceWith("up_a");
  });

  it("the numpad is not bound (`08` §10.2)", () => {
    const { bridge, ctx } = setup();
    const event = keyEvent("1", { code: "Numpad1" });
    expect(handleLevelUpKey(event, ctx)).toBe(false);
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(bridge.selectUpgrade).not.toHaveBeenCalled();
  });

  it("s/S are unbound — skip has no hotkey, both cases fall through unprevented (08 §7.4)", () => {
    for (const key of ["s", "S"]) {
      const { bridge, ctx } = setup();
      const event = keyEvent(key, { code: "KeyS" }); // the physical position, under either legend
      expect(handleLevelUpKey(event, ctx)).toBe(false);
      expect(event.preventDefault).not.toHaveBeenCalled();
      expect(bridge.skipLevelUp).not.toHaveBeenCalled();
    }
  });

  it("Escape skips the offer at any budget (08 §7.3, §7.4)", () => {
    for (const over of [{}, { rerolls: 2, banishes: 1 }]) {
      const { bridge, ctx } = setup(over);
      const event = keyEvent("Escape");
      expect(handleLevelUpKey(event, ctx)).toBe(true);
      expect(event.preventDefault).toHaveBeenCalledTimes(1);
      expect(bridge.skipLevelUp).toHaveBeenCalledTimes(1);
      expect(bridge.selectUpgrade).not.toHaveBeenCalled();
    }
  });

  it("R rerolls only when rerolls > 0; otherwise it falls through unprevented", () => {
    const some = setup({ rerolls: 1 });
    expect(handleLevelUpKey(keyEvent("r"), some.ctx)).toBe(true);
    expect(some.bridge.reroll).toHaveBeenCalledTimes(1);
    const none = setup({ rerolls: 0 });
    const event = keyEvent("r");
    expect(handleLevelUpKey(event, none.ctx)).toBe(false);
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(none.bridge.reroll).not.toHaveBeenCalled();
  });

  it("B banishes the focused card only when banishes > 0", () => {
    const some = setup({ banishes: 1 }, 2);
    expect(handleLevelUpKey(keyEvent("b"), some.ctx)).toBe(true);
    expect(some.bridge.banish).toHaveBeenCalledExactlyOnceWith("up_c");
    const none = setup({ banishes: 0 }, 2);
    expect(handleLevelUpKey(keyEvent("b"), none.ctx)).toBe(false);
    expect(none.bridge.banish).not.toHaveBeenCalled();
  });

  it("arrow keys move card focus and clamp at the ends", () => {
    const mid = setup({}, 1);
    handleLevelUpKey(keyEvent("ArrowRight"), mid.ctx);
    handleLevelUpKey(keyEvent("ArrowLeft"), mid.ctx);
    expect(mid.focused).toEqual([2, 0]);
    const end = setup({}, 2);
    handleLevelUpKey(keyEvent("ArrowRight"), end.ctx);
    expect(end.focused).toEqual([2]);
    expect(clampIndex(-4, 3)).toBe(0);
    expect(clampIndex(9, 3)).toBe(2);
    expect(clampIndex(1, 0)).toBe(0);
  });

  it("drops auto-repeat before anything runs (08 §10.6)", () => {
    const { bridge, ctx, focused } = setup({ rerolls: 1, banishes: 1 });
    for (const key of ["1", "Escape", "r", "b", "ArrowRight"]) {
      const event = keyEvent(key, { repeat: true });
      expect(handleLevelUpKey(event, ctx)).toBe(false);
      expect(event.preventDefault).not.toHaveBeenCalled();
    }
    expect(focused).toEqual([]);
    for (const fn of Object.values(bridge)) expect(fn).not.toHaveBeenCalled();
  });

  it("never swallows a chord with Ctrl, Alt or Meta held (08 §10.8)", () => {
    for (const mod of ["ctrlKey", "altKey", "metaKey"] as const) {
      const { bridge, ctx } = setup({ rerolls: 1 });
      const event = keyEvent("r", { [mod]: true });
      expect(handleLevelUpKey(event, ctx)).toBe(false);
      expect(event.preventDefault).not.toHaveBeenCalled();
      expect(bridge.reroll).not.toHaveBeenCalled();
    }
  });

  it("Tab, Enter, Space and unbound keys are inert and unprevented (08 §7.4, §10.8)", () => {
    const { bridge, ctx } = setup({ rerolls: 1, banishes: 1 });
    for (const key of ["Tab", "x", "F5", "Enter", " "]) {
      const event = keyEvent(key);
      expect(handleLevelUpKey(event, ctx)).toBe(false);
      expect(event.preventDefault).not.toHaveBeenCalled();
    }
    for (const fn of Object.values(bridge)) expect(fn).not.toHaveBeenCalled();
  });
});

describe("canvas look (08 §7.1, §7.8)", () => {
  const html = (over: Parameters<typeof levelUpProjection>[0] = {}) =>
    rootHtml(levelUpProjection(over));

  it("an XP level-up draws its level as a chip after the title; a round-end heading stays whole", () => {
    expect(html()).toMatch(/level-up-title">Level up <span class="hz-level-up-level">4<\/span>/);
    expect(html({ source: "round", roundIndex: 2 })).not.toContain('class="hz-level-up-level"');
  });

  it("a first pick is marked kind=new and a level step kind=level on the card's level tag", () => {
    const view = viewFor();
    expect(view.cards.map((c) => c.levelKind)).toEqual(
      view.cards.map((c) => (c.levelLine === "New" ? "new" : c.levelKind)),
    );
    expect(view.cards.every((c) => c.levelKind !== null)).toBe(true);
    expect(html()).toContain('data-kind="new"');
  });
});
