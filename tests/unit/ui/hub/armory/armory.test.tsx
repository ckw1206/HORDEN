/**
 * Armory (`08` §16.2). Rules: R-23.1 (slots, equip), R-23.2 and R-24.7 (rarity as colour and
 * word), R-23.4 (stat lines and the next level), R-23.6 (upgrade cost and its disabled reasons),
 * R-23.7 (salvage refund), R-23.8 (inventory count), R-23.17 (gold), R-23.20 (reroll cost and
 * reason). The view is a hook-free tree, so the tests expand it and read the real handler props;
 * the store is driven against a fake port that commits through the pure inventory operations.
 */
import type { ReactElement, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { createCampSeam } from "../../../app/hub/camp-seam";
import { CLASS_DEFS, classById } from "@/content/classes";
import {
  GEAR_UPGRADE_MAX,
  INVENTORY_CAPACITY,
  itemStatEntries,
  REROLL_SHARDS,
  rerollGold,
  upgradeCost,
} from "@/content/gear";
import { createHubPort } from "@/app/hub";
import { salvageRefund, type GlyphRecord } from "@/services/save";
import { rerollAffix, upgradeItem } from "@/services/save/inventory";
import {
  ARMORY_CATALOG,
  armoryDoneText,
  ArmoryTabView,
  buildArmoryView,
  createArmoryStore,
  refundOf,
  spentOf,
  type ArmoryActions,
  type ArmoryView,
} from "@/ui/hub/armory";
import { gearAmountsText, missingKeys, type Locale } from "@/ui/root/kit";
import { gearDoc, gearProfile, itemRecord, sampleItems } from "../../gear-profile";

type El = ReactElement<Record<string, unknown>>;

function expand(node: ReactNode, out: El[] = []): El[] {
  if (Array.isArray(node)) {
    for (const child of node) expand(child as ReactNode, out);
    return out;
  }
  if (typeof node !== "object" || node === null || !("props" in node)) return out;
  const el = node as El;
  if (typeof el.type === "function") {
    return expand((el.type as (props: unknown) => ReactNode)(el.props), out);
  }
  if (typeof el.type !== "symbol") out.push(el);
  expand(el.props["children"] as ReactNode, out);
  return out;
}

function textOf(node: ReactNode): string {
  if (Array.isArray(node)) return node.map((child) => textOf(child as ReactNode)).join("");
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (typeof node !== "object" || node === null || !("props" in node)) return "";
  const el = node as El;
  if (typeof el.type === "function")
    return textOf((el.type as (p: unknown) => ReactNode)(el.props));
  return textOf(el.props["children"] as ReactNode);
}

const NO_ACTIONS: ArmoryActions = {
  onClass: () => undefined,
  onSelectItem: () => undefined,
  onEmptySlot: () => undefined,
  onSlotFilter: () => undefined,
  onRarityFilter: () => undefined,
  onEquip: () => undefined,
  onUnequip: () => undefined,
  onUpgrade: () => undefined,
  onAwaken: () => undefined,
  onRepair: () => undefined,
  onSelectAffix: () => undefined,
  onReroll: () => undefined,
  onSalvage: () => undefined,
  onConfirmSalvage: () => undefined,
  onCancelSalvage: () => undefined,
};

interface ViewState {
  profile: ReturnType<typeof gearProfile>;
  classId: string;
  selectedUid: number | null;
  slotFilter: null;
  rarityFilter: null;
  rerollIndex: number | null;
  confirming: boolean;
}

function state(over: Partial<ViewState> = {}): ViewState {
  return {
    profile: gearProfile(sampleItems(), {
      gold: 1000,
      shards: 100,
      cores: 5,
      equipped: { archer: { weapon: 1 }, mage: {}, warrior: {} },
    }),
    classId: "archer",
    selectedUid: null,
    slotFilter: null,
    rarityFilter: null,
    rerollIndex: null,
    confirming: false,
    ...over,
  };
}

function render(view: ArmoryView, actions: ArmoryActions = NO_ACTIONS, extra = {}) {
  const els = expand(
    ArmoryTabView({
      view,
      actions,
      slotFilter: null,
      rarityFilter: null,
      rerollIndex: null,
      toast: null,
      refusal: null,
      pending: false,
      ...extra,
    }),
  );
  const byId = (id: string): El => {
    const found = els.find((el) => el.props["data-testid"] === id);
    if (found === undefined) throw new Error(`no element ${id}`);
    return found;
  };
  return {
    byId,
    has: (id: string) => els.some((el) => el.props["data-testid"] === id),
    text: (id: string) => textOf(byId(id)),
    els,
  };
}

describe("slot grid and class switcher (R-23.1)", () => {
  it("R-23.1: the grid holds exactly the class's slots and shows the equipped item in its slot", () => {
    for (const def of CLASS_DEFS) {
      const view = buildArmoryView(state({ classId: def.id }));
      expect(view.slots.map((cell) => cell.slot)).toEqual(def.slots);
    }
    expect(classById("mage")?.slots).toHaveLength(6);
    const archer = buildArmoryView(state());
    expect(archer.slots.find((cell) => cell.slot === "weapon")?.item?.name).toBe(
      "Windthread Longbow",
    );
    expect(archer.slots.find((cell) => cell.slot === "hat")?.item).toBeNull();
    expect(archer.classes.filter((c) => c.selected).map((c) => c.id)).toEqual(["archer"]);
  });

  it("R-23.1: an equipped item stays on its class's doll and leaves the inventory list", () => {
    const view = buildArmoryView(state());
    expect(view.inventory.map((chip) => chip.uid)).not.toContain(1);
    const warrior = buildArmoryView(state({ classId: "warrior" }));
    expect(warrior.slots.every((cell) => cell.item === null)).toBe(true);
  });

  it("R-23.1: the class radios and the empty-slot cell call back", () => {
    const onClass = vi.fn();
    const onEmptySlot = vi.fn();
    const ui = render(buildArmoryView(state()), { ...NO_ACTIONS, onClass, onEmptySlot });
    const radio = ui.byId("armory-class-mage");
    (radio.props["onChange"] as () => void)();
    expect(onClass).toHaveBeenCalledWith("mage");
    (ui.byId("armory-slot-hat-empty").props["onClick"] as () => void)();
    expect(onEmptySlot).toHaveBeenCalledWith("hat");
  });
});

describe("inventory list (R-23.8, R-23.2)", () => {
  it("R-23.8: shows n / INVENTORY_CAPACITY and the over-capacity tag only above it", () => {
    const view = buildArmoryView(state());
    expect(view.countText).toBe(`3 / ${INVENTORY_CAPACITY}`);
    expect(view.over).toBe(false);
    expect(render(view).has("armory-over")).toBe(false);
    const many = Array.from({ length: INVENTORY_CAPACITY + 2 }, (_, i) => itemRecord(i + 1));
    const over = buildArmoryView(state({ profile: gearProfile(many) }));
    expect(over.over).toBe(true);
    expect(over.countText).toBe(`${INVENTORY_CAPACITY + 2} / ${INVENTORY_CAPACITY}`);
    expect(render(over).has("armory-over")).toBe(true);
  });

  it("08 §16.2: sorts by rarity, best first, then drop order, and filters by slot and rarity", () => {
    const apparel = buildArmoryView(state({ bagTab: "apparel" } as never));
    expect(apparel.inventory.map((chip) => chip.rarity)).toEqual(["ultimate", "common"]);
    const gloves = buildArmoryView(state({ bagTab: "apparel", slotFilter: "gloves" } as never));
    expect(gloves.inventory.map((chip) => chip.uid)).toEqual([3]);
    const epic = buildArmoryView(state({ rarityFilter: "epic" } as never));
    expect(epic.inventory.map((chip) => chip.uid)).toEqual([2]);
  });

  it("08 §16.2: the tabs split the bag into materials, weapons and apparel", () => {
    const view = buildArmoryView(state());
    expect(view.bagTabs.map((tab) => [tab.label, tab.selected])).toEqual([
      ["Materials", false],
      ["Weapons", true],
      ["Apparel", false],
    ]);
    expect(view.inventory.map((chip) => chip.uid)).toEqual([2]);
    expect(view.slotNext).toBe("weapon");
    const apparel = buildArmoryView(state({ bagTab: "apparel" } as never));
    expect(apparel.slotNext).toBe("hat");
    expect(apparel.batch.uids).toEqual([3]);
    const ui = render(apparel);
    expect(ui.byId("armory-tab-apparel").props["aria-selected"]).toBe(true);
    expect(ui.has("armory-filter-slot")).toBe(true);
    expect(render(view).has("armory-filter-slot")).toBe(false);
    const onBagTab = vi.fn();
    (
      render(view, { ...NO_ACTIONS, onBagTab }).byId("armory-tab-materials").props[
        "onClick"
      ] as () => void
    )();
    expect(onBagTab).toHaveBeenCalledWith("materials");
    const zh = buildArmoryView(state(), "zh-Hant-TW");
    expect(zh.bagTabs.map((tab) => tab.label)).toEqual(["材料", "武器", "服飾"]);
  });

  it("R-23.41: the Materials tab counts the loose marks against their cap, then each material", () => {
    const profile = gearProfile(sampleItems(), {
      shards: 7,
      ink: 9,
      glyphs: [null, 1].map((socketedIn, i): GlyphRecord => ({
        uid: i + 1,
        trait: "damagePct",
        level: 1,
        sub: "critChance",
        rerolls: 0,
        socketedIn,
      })),
    });
    const view = buildArmoryView(state({ bagTab: "materials", profile } as never));
    expect(view.inventory).toEqual([]);
    expect(view.materialRows.slice(0, 3).map((row) => [row.name, row.amount])).toEqual([
      ["Loose marks", "1 / 40"],
      ["Folios", "9"],
      ["Ember Shards", "7"],
    ]);
    expect(view.marksNote).toContain("1 sit in weapons");
    const ui = render(view);
    expect(ui.text("armory-mat-marks-amount")).toBe("1 / 40");
    expect(ui.has("armory-list")).toBe(false);
    expect(ui.has("armory-batch-salvage")).toBe(false);
    const zh = buildArmoryView(state({ bagTab: "materials", profile } as never), "zh-Hant-TW");
    expect(zh.materialRows[0]).toMatchObject({ name: "未鑲嵌的印記", amount: "1 / 40" });
    expect(zh.materialRows[1]?.name).toBe("卷宗");
  });

  it("R-23.2, R-24.7: every item shows its rarity as a word as well as the colour key", () => {
    const ui = render(buildArmoryView(state({ bagTab: "apparel" } as never)));
    for (const uid of [3, 4]) {
      const cell = ui.byId(`armory-item-${uid}`);
      expect(cell.props["data-rarity"]).toBeTypeOf("string");
      expect(textOf(cell)).toMatch(/Common|Ultimate/);
    }
    expect(ui.text("armory-item-4")).toContain("Ultimate");
    expect(render(buildArmoryView(state())).text("armory-item-2")).toContain("Epic");
    const zh = render(buildArmoryView(state({ bagTab: "apparel" } as never), "zh-Hant-TW"));
    expect(zh.text("armory-item-4")).toContain("至臻");
  });
});

describe("item card (R-23.4)", () => {
  it("R-23.4: lists the implicit then each affix as word · label +value, from itemStatEntries", () => {
    const profile = state().profile;
    const bow = profile.inventory.items.find((i) => i.uid === 1)!;
    const view = buildArmoryView(state({ selectedUid: 1 }));
    const card = view.card!;
    const entries = itemStatEntries(bow);
    expect(card.lines).toHaveLength(entries.length);
    expect(card.lines[0]).toMatchObject({ word: null, label: "Basic Attack Damage" });
    expect(card.lines[1]).toMatchObject({ word: "Fierce", label: "Damage" });
    expect(card.lines[2]).toMatchObject({ word: "Honed", label: "Crit Rate" });
    const ui = render(view);
    expect(ui.text("armory-line-affix-0")).toContain("Fierce");
    expect(ui.text("armory-line-affix-0")).toMatch(/Fierce.*Damage\+/);
    expect(ui.text("armory-line-affix-0")).toContain("Next level:");
    expect(card.levelText).toContain(`+0 / ${GEAR_UPGRADE_MAX.rare}`);
  });

  it("R-23.4: the next-level values exceed the current ones and vanish at the maximum", () => {
    const view = buildArmoryView(state({ selectedUid: 1 }));
    const line = view.card!.lines[0]!;
    expect(parseFloat(line.next!.replace("+", ""))).toBeGreaterThan(
      parseFloat(line.value.replace("+", "")),
    );
    const maxed = gearProfile([
      itemRecord(1, { rarity: "common", upgradeLevel: GEAR_UPGRADE_MAX.common }),
    ]);
    const card = buildArmoryView(state({ profile: maxed, selectedUid: 1 })).card!;
    expect(card.maxed).toBe(true);
    expect(card.lines.every((l) => l.next === null)).toBe(true);
  });

  it("08 §16.2: names the class and weapon type, and the other class's item reads 'Bram only' (the Warrior's hero, D-562)", () => {
    const card = buildArmoryView(state({ selectedUid: 2 })).card!;
    expect(card.classText).toBe("Bram only");
    expect(card.weaponWord).toBe("Sword & shield");
    expect(card.equip.enabled).toBe(false);
    expect(card.equip.reason).toBe("Bram only");
    const asWarrior = buildArmoryView(state({ selectedUid: 2, classId: "warrior" })).card!;
    expect(asWarrior.equip).toMatchObject({ enabled: true, mode: "equip" });
    const universal = buildArmoryView(state({ selectedUid: 3 })).card!;
    expect(universal.classText).toBe("Any class");
    expect(universal.equip.enabled).toBe(true);
  });

  it("R-23.1: an equipped item offers Unequip, and one held by another class names that class", () => {
    const view = buildArmoryView(state({ selectedUid: 1 }));
    expect(view.card!.equip).toMatchObject({ mode: "unequip", enabled: true, slot: "weapon" });
    expect(view.card!.equippedHere).toBe(true);
    const profile = gearProfile(sampleItems(), {
      equipped: { archer: {}, mage: {}, warrior: { gloves: 3 } },
    });
    const other = buildArmoryView(state({ profile, selectedUid: 3 })).card!;
    expect(other.equip.enabled).toBe(false);
    expect(other.equip.reason).toBe("Equipped by Bram");
  });

  it("D-562: the class-only and equipped-by lines name the hero in Traditional Chinese too", () => {
    const zh = buildArmoryView(state({ selectedUid: 2 }), "zh-Hant-TW").card!;
    expect(zh.classText).toBe("僅限布蘭");
    expect(zh.equip.reason).toBe("僅限布蘭");
    const profile = gearProfile(sampleItems(), {
      equipped: { archer: {}, mage: {}, warrior: { gloves: 3 } },
    });
    const held = buildArmoryView(state({ profile, selectedUid: 3 }), "zh-Hant-TW").card!;
    expect(held.equip.reason).toBe("已由布蘭裝備");
  });

  it("R-20.12: a crit line reads 'No effect for the Mage' for the Mage only, in both locales", () => {
    const asArcher = buildArmoryView(state({ selectedUid: 1 })).card!;
    expect(asArcher.lines.map((l) => l.inert)).toEqual([null, null, null]);
    expect(render(buildArmoryView(state({ selectedUid: 1 }))).has("armory-inert-affix-1")).toBe(
      false,
    );
    const asMage = buildArmoryView(state({ selectedUid: 1, classId: "mage" }));
    expect(asMage.card!.lines.map((l) => l.inert)).toEqual([null, null, "No effect for the Mage"]);
    const ui = render(asMage);
    expect(ui.text("armory-inert-affix-1")).toBe("No effect for the Mage");
    expect(ui.text("armory-line-affix-1")).toContain("No effect for the Mage");
    expect(ui.has("armory-inert-affix-0")).toBe(false);
    expect(ui.has("armory-inert-implicit")).toBe(false);
    // `cruel` (crit damage) is inert for the Mage too; the Warrior keeps it.
    const axe = buildArmoryView(state({ selectedUid: 2, classId: "mage" })).card!;
    expect(axe.lines[1]).toMatchObject({ word: "Cruel", inert: "No effect for the Mage" });
    const axeWarrior = buildArmoryView(state({ selectedUid: 2, classId: "warrior" })).card!;
    expect(axeWarrior.lines[1]!.inert).toBeNull();
    const zh = buildArmoryView(state({ selectedUid: 1, classId: "mage" }), "zh-Hant-TW").card!;
    expect(zh.lines[2]!.inert).toBe("對法師無效果");
  });

  it("R-23.8: Unequip is disabled with a reason while the inventory is full", () => {
    const filler = Array.from({ length: INVENTORY_CAPACITY }, (_, i) => itemRecord(i + 10));
    const profile = gearProfile([sampleItems()[0]!, ...filler], {
      equipped: { archer: { weapon: 1 }, mage: {}, warrior: {} },
    });
    const card = buildArmoryView(state({ profile, selectedUid: 1 })).card!;
    expect(card.equip).toMatchObject({ enabled: false, reason: "Inventory full" });
  });
});

describe("upgrade (R-23.6)", () => {
  it("R-23.6: shows the full cost and is enabled when every balance covers it", () => {
    const view = buildArmoryView(state({ selectedUid: 1 }));
    const step = upgradeCost("rare", 0)!;
    expect(view.card!.upgrade.enabled).toBe(true);
    expect(view.card!.upgrade.amountText).toBe(
      gearAmountsText(
        {
          ember_shard: step.ember_shard,
          aether_core: step.aether_core,
          gold: Math.ceil(step.gold),
        },
        "en-US",
      ),
    );
    expect(view.card!.upgrade.reason).toBeNull();
  });

  it("R-23.6: a shortfall is named in the reason, per missing unit", () => {
    const poor = gearProfile(sampleItems(), { gold: 0, shards: 1 });
    const card = buildArmoryView(state({ profile: poor, selectedUid: 3 })).card!;
    const step = upgradeCost("common", 0)!;
    expect(card.upgrade.enabled).toBe(false);
    expect(card.upgrade.reason).toBe(
      `Need ${step.ember_shard - 1} more Ember Shards and ${Math.ceil(step.gold)} more Gold`,
    );
  });

  it("R-23.6: at the rarity's maximum the control reads Max level and is disabled", () => {
    const maxed = gearProfile([itemRecord(1, { upgradeLevel: GEAR_UPGRADE_MAX.common })], {
      gold: 9999,
      shards: 999,
      cores: 99,
    });
    const card = buildArmoryView(state({ profile: maxed, selectedUid: 1 })).card!;
    expect(card.upgrade).toMatchObject({ enabled: false, label: "Max level" });
    const ui = render(buildArmoryView(state({ profile: maxed, selectedUid: 1 })));
    expect(ui.byId("armory-upgrade").props["disabled"]).toBe(true);
    expect(ui.byId("armory-upgrade").props["onClick"]).toBeUndefined();
  });

  it("R-23.6: an enabled Upgrade calls back with the uid, a disabled one has no handler", () => {
    const onUpgrade = vi.fn();
    const ui = render(buildArmoryView(state({ selectedUid: 1 })), { ...NO_ACTIONS, onUpgrade });
    (ui.byId("armory-upgrade").props["onClick"] as () => void)();
    expect(onUpgrade).toHaveBeenCalledWith(1);
    const idle = render(buildArmoryView(state({ selectedUid: 1 })), NO_ACTIONS, { pending: true });
    expect(idle.byId("armory-upgrade").props["onClick"]).toBeUndefined();
  });
});

describe("awaken (R-23.35)", () => {
  const rich = { gold: 99_999, shards: 999, cores: 99 };

  it("R-23.35: a capped item offers Awaken with its cost and next cap; below the cap there is none", () => {
    const capped = gearProfile([itemRecord(1, { upgradeLevel: 10 })], rich);
    const card = buildArmoryView(state({ profile: capped, selectedUid: 1 })).card!;
    expect(card.awaken).toMatchObject({ enabled: true, label: "Awaken" });
    expect(card.awaken!.amountText).toContain("+14");
    expect(card.starsMark).toBe("☆☆☆");
    const below = gearProfile([itemRecord(1, { upgradeLevel: 9 })], rich);
    expect(buildArmoryView(state({ profile: below, selectedUid: 1 })).card!.awaken).toBeNull();
  });

  it("R-23.35: an awakened item upgrades past +10, and ★3 at +22 offers neither control", () => {
    const one = gearProfile([itemRecord(1, { upgradeLevel: 10, awakening: 1 })], rich);
    const card = buildArmoryView(state({ profile: one, selectedUid: 1 })).card!;
    expect(card.upgrade.enabled).toBe(true);
    expect(card.awaken).toBeNull();
    expect(card.starsMark).toBe("★☆☆");
    const top = gearProfile([itemRecord(1, { upgradeLevel: 22, awakening: 3 })], rich);
    const topCard = buildArmoryView(state({ profile: top, selectedUid: 1 })).card!;
    expect(topCard.upgrade).toMatchObject({ enabled: false, label: "Max level" });
    expect(topCard.awaken).toBeNull();
  });

  it("R-23.35: an enabled Awaken calls back with the uid", () => {
    const onAwaken = vi.fn();
    const capped = gearProfile([itemRecord(1, { upgradeLevel: 10 })], rich);
    const ui = render(buildArmoryView(state({ profile: capped, selectedUid: 1 })), {
      ...NO_ACTIONS,
      onAwaken,
    });
    (ui.byId("armory-awaken").props["onClick"] as () => void)();
    expect(onAwaken).toHaveBeenCalledWith(1);
    expect(ui.byId("armory-stars").props["data-stars"]).toBe(0);
  });
});

describe("awaken seals (R-23.37)", () => {
  const rich = { gold: 99_999, shards: 999, cores: 99 };

  it("R-23.37: ★1 → ★2 names its Warden Seals and is held back, with the count short, until they are held", () => {
    const at14 = itemRecord(1, { upgradeLevel: 14, awakening: 1 });
    const short = buildArmoryView(
      state({ profile: gearProfile([at14], { ...rich, wardenSeals: 5 }), selectedUid: 1 }),
    ).card!;
    expect(short.awaken!.amountText).toContain("8 Warden Seals");
    expect(short.awaken).toMatchObject({ enabled: false, reason: "Need 3 more Warden Seals" });
    const held = buildArmoryView(
      state({ profile: gearProfile([at14], { ...rich, wardenSeals: 8 }), selectedUid: 1 }),
    ).card!;
    expect(held.awaken).toMatchObject({ enabled: true, reason: null });
  });

  it("R-23.37: ★2 → ★3 names Hardened Seals, and ★0 → ★1 names no seal", () => {
    const at18 = itemRecord(1, { upgradeLevel: 18, awakening: 2 });
    const card = buildArmoryView(
      state({ profile: gearProfile([at18], rich), selectedUid: 1 }),
    ).card!;
    expect(card.awaken!.amountText).toContain("5 Hardened Seals");
    expect(card.awaken!.enabled).toBe(false);
    const at10 = itemRecord(1, { upgradeLevel: 10 });
    const first = buildArmoryView(
      state({ profile: gearProfile([at10], rich), selectedUid: 1 }),
    ).card!;
    expect(first.awaken!.amountText).not.toContain("Seal");
  });

  it("R-23.37: the wallet shows both seal counts", () => {
    const view = buildArmoryView(
      state({ profile: gearProfile([itemRecord(1)], { wardenSeals: 4, hardenedSeals: 2 }) }),
    );
    expect([view.wardenSeals, view.hardenedSeals]).toEqual(["4", "2"]);
    const ui = render(view, NO_ACTIONS);
    expect(ui.byId("armory-warden-seals")).toBeDefined();
    expect(ui.byId("armory-hardened-seals")).toBeDefined();
  });
});

describe("glyphs (R-23.40, R-23.41)", () => {
  const bow = (over = {}) => itemRecord(1, { baseId: "windthread_longbow", ...over });
  const glyph = (uid: number, over: Partial<GlyphRecord> = {}): GlyphRecord => ({
    uid,
    trait: "damagePct",
    level: 1,
    sub: "critChance",
    rerolls: 0,
    socketedIn: null,
    ...over,
  });

  it("R-23.40: only a weapon card has a glyph panel, and with no glyph it says how to find one", () => {
    const view = buildArmoryView(
      state({ profile: gearProfile([bow(), itemRecord(2)]), selectedUid: 1 }),
    );
    expect(view.card!.glyphs).toMatchObject({
      heading: "Marks · 0 of 1 sockets",
      socketed: [],
      loose: [],
    });
    expect(view.card!.glyphs!.emptyText).toContain("boss");
    const gloves = buildArmoryView(
      state({ profile: gearProfile([bow(), itemRecord(2)]), selectedUid: 2 }),
    );
    expect(gloves.card!.glyphs).toBeNull();
  });

  it("R-23.40: socketed glyphs show their summed line; a full weapon holds back Socket", () => {
    const profile = gearProfile([bow()], {
      glyphs: [glyph(1, { socketedIn: 1, level: 2 }), glyph(2)],
      ink: 3,
    });
    const panel = buildArmoryView(state({ profile, selectedUid: 1 })).card!.glyphs!;
    expect(panel.heading).toBe("Marks · 1 of 1 sockets");
    expect(panel.socketed.map((g) => [g.uid, g.name, g.place.label])).toEqual([
      [1, "Damage mark · Lv 2", "Remove"],
    ]);
    expect(panel.lines.map((line) => line.id)).toEqual(["glyph-critChance", "glyph-damagePct"]);
    expect(panel.loose[0]!.place).toMatchObject({ enabled: false, reason: "No free socket" });
    expect(panel.loose[0]!.fuse).toMatchObject({
      enabled: false,
      reason: "Needs another loose mark of the same trait and level",
    });
    expect(panel.loose[0]!.reroll.enabled).toBe(false);
  });

  it("R-23.41: Fuse and Reroll name their ink, and the wallet shows the ink held", () => {
    const profile = gearProfile([bow()], { glyphs: [glyph(1), glyph(2)], ink: 10 });
    const view = buildArmoryView(state({ profile, selectedUid: 1 }));
    const row = view.card!.glyphs!.loose[0]!;
    expect(row.fuse).toMatchObject({ enabled: true, amountText: "4 Folios" });
    expect(row.reroll).toMatchObject({ enabled: true, amountText: "6 Folios" });
    expect(view.ink).toBe("10");
    const ui = render(view, NO_ACTIONS);
    expect(ui.byId("armory-ink")).toBeDefined();
  });

  it("R-23.40, R-23.41: the glyph buttons call back with the glyph and the weapon", () => {
    const onSocketGlyph = vi.fn();
    const onFuseGlyph = vi.fn();
    const onRerollGlyph = vi.fn();
    const profile = gearProfile([bow()], { glyphs: [glyph(1), glyph(2)], ink: 10 });
    const ui = render(buildArmoryView(state({ profile, selectedUid: 1 })), {
      ...NO_ACTIONS,
      onSocketGlyph,
      onFuseGlyph,
      onRerollGlyph,
    });
    (ui.byId("armory-glyph-1-place").props["onClick"] as () => void)();
    (ui.byId("armory-glyph-2-fuse").props["onClick"] as () => void)();
    (ui.byId("armory-glyph-1-reroll").props["onClick"] as () => void)();
    expect(onSocketGlyph).toHaveBeenCalledWith(1, 1);
    expect(onFuseGlyph).toHaveBeenCalledWith(2);
    expect(onRerollGlyph).toHaveBeenCalledWith(1);
  });

  it("R-23.43: the panel shows the base's mastery rank and the next rank's signature glyph", () => {
    const panelOf = (mastery: Record<string, number>) =>
      buildArmoryView(state({ profile: gearProfile([bow()], { mastery }), selectedUid: 1 })).card!
        .glyphs!.mastery;
    expect(panelOf({})).toEqual([
      "Mastery · rank 0 of 5 · 0 victories",
      "At 5 victories: a Lv 1 Gale Volley mark",
    ]);
    expect(panelOf({ windthread_longbow: 30 })[0]).toBe("Mastery · rank 3 of 5 · 30 victories");
    expect(panelOf({ windthread_longbow: 80 })).toEqual([
      "Mastery · rank 5 of 5 · 80 victories",
      "Mastery complete",
    ]);
    const ui = render(
      buildArmoryView(state({ profile: gearProfile([bow()]), selectedUid: 1 })),
      NO_ACTIONS,
    );
    expect(ui.byId("armory-mastery")).toBeDefined();
  });

  it("R-23.43: a signature glyph is named for its trait and holds back Socket on another base", () => {
    const sword = itemRecord(2, { baseId: "ironroot_sword_shield" });
    const profile = gearProfile([bow(), sword], {
      glyphs: [glyph(1, { trait: "gale_volley", level: 2 })],
    });
    const onBow = buildArmoryView(state({ profile, selectedUid: 1 })).card!.glyphs!.loose[0]!;
    expect(onBow.name).toBe("Gale Volley mark · Lv 2");
    expect(onBow.place.enabled).toBe(true);
    const onSword = buildArmoryView(state({ profile, selectedUid: 2 })).card!.glyphs!.loose[0]!;
    expect(onSword.place).toMatchObject({
      enabled: false,
      reason: "Fits only the Windthread Longbow",
    });
  });
});

describe("reroll (R-23.20)", () => {
  it("R-23.20: asks for an affix first, then shows the cost of the item's next reroll", () => {
    const base = buildArmoryView(state({ selectedUid: 1 }));
    expect(base.card!.reroll).toMatchObject({
      enabled: false,
      reason: "Select an affix to reroll",
    });
    const picked = buildArmoryView(state({ selectedUid: 1, rerollIndex: 0 })).card!;
    expect(picked.reroll.enabled).toBe(true);
    expect(picked.reroll.amountText).toBe(
      gearAmountsText(
        { ember_shard: REROLL_SHARDS, aether_core: 0, gold: Math.ceil(rerollGold("rare", 0)) },
        "en-US",
      ),
    );
  });

  it("R-23.20: the price doubles with each reroll already made on the item", () => {
    const profile = gearProfile(
      [sampleItems()[0]!].map((i) => ({ ...i, rerolls: 2 })),
      { gold: 5000, shards: 50 },
    );
    const card = buildArmoryView(state({ profile, selectedUid: 1, rerollIndex: 1 })).card!;
    expect(card.reroll.amountText).toContain(String(Math.ceil(rerollGold("rare", 2))));
    expect(Math.ceil(rerollGold("rare", 2))).toBe(2 * Math.ceil(rerollGold("rare", 1)));
  });

  it("R-23.20: names what is missing, and the implicit line has no reroll pick", () => {
    const poor = gearProfile(sampleItems(), { gold: 10, shards: 1 });
    const card = buildArmoryView(state({ profile: poor, selectedUid: 1, rerollIndex: 0 })).card!;
    expect(card.reroll.enabled).toBe(false);
    expect(card.reroll.reason).toMatch(/^Need \d+ more Ember Shards and \d+ more Gold$/);
    const ui = render(buildArmoryView(state({ selectedUid: 1 })));
    expect(ui.has("armory-affix-pick-0")).toBe(true);
    expect(ui.has("armory-affix-pick-1")).toBe(true);
    expect(ui.has("armory-affix-pick-2")).toBe(false);
  });
});

describe("salvage (R-23.7)", () => {
  it("R-23.7: the refund shown equals the save's, after upgrades and a reroll", () => {
    let doc = gearDoc([sampleItems()[1]!], { gold: 100000, shards: 500, cores: 50 });
    for (let i = 0; i < 3; i += 1) {
      const up = upgradeItem(doc, 2);
      if (!up.ok) throw new Error("upgrade refused");
      doc = up.doc;
    }
    const re = rerollAffix(doc, 2, 1);
    if (!re.ok) throw new Error("reroll refused");
    doc = re.doc;
    const record = doc.inventory.items[0]!;
    const readItem = gearProfile([record]).inventory.items[0]!;
    expect(spentOf(readItem)).toEqual(record.spent);
    expect(refundOf(readItem)).toEqual(salvageRefund(record));
  });

  it("R-23.7: an equipped item cannot be salvaged and says so; an unequipped one shows its refund", () => {
    const equipped = buildArmoryView(state({ selectedUid: 1 })).card!;
    expect(equipped.salvage).toMatchObject({ enabled: false, reason: "Unequip to salvage" });
    const loose = buildArmoryView(state({ selectedUid: 3 })).card!;
    expect(loose.salvage.enabled).toBe(true);
    expect(loose.salvage.amountText).toBe(
      gearAmountsText({ ember_shard: 2, aether_core: 0, gold: 0 }, "en-US"),
    );
  });

  it("08 §16.2: Epic and Ultimate ask first; a common item salvages at once", () => {
    expect(buildArmoryView(state({ selectedUid: 4 })).card!.salvage.confirm).toBe(true);
    expect(buildArmoryView(state({ selectedUid: 2 })).card!.salvage.confirm).toBe(true);
    expect(buildArmoryView(state({ selectedUid: 3 })).card!.salvage.confirm).toBe(false);
    const onSalvage = vi.fn();
    const ui = render(buildArmoryView(state({ selectedUid: 4 })), { ...NO_ACTIONS, onSalvage });
    (ui.byId("armory-salvage").props["onClick"] as () => void)();
    expect(onSalvage).toHaveBeenCalledWith(4, true);
  });

  it("R-23.7: the confirm dialog names the item and the refund, and its safe choice is the first", () => {
    const view = buildArmoryView(state({ selectedUid: 4, confirming: true }));
    expect(view.card!.confirmMessage).toContain("Emberheart Pendant");
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    const ui = render(view, {
      ...NO_ACTIONS,
      onCancelSalvage: onCancel,
      onConfirmSalvage: onConfirm,
    });
    expect(ui.byId("confirm-safe").props["onClick"]).toBe(onCancel);
    (ui.byId("confirm-danger").props["onClick"] as () => void)();
    expect(onConfirm).toHaveBeenCalledWith(4);
  });
});

describe("batch salvage (08 §16.2, R-23.7)", () => {
  const glyph = (uid: number, socketedIn: number | null): GlyphRecord => ({
    uid,
    trait: "damagePct",
    level: 1,
    sub: "critChance",
    rerolls: 0,
    socketedIn,
  });
  function batchProfile() {
    return gearProfile(
      [
        ...sampleItems(),
        itemRecord(5, { rarity: "rare" }),
        itemRecord(6, { upgradeLevel: 2 }),
        itemRecord(7, { awakening: 1 }),
        itemRecord(8, { baseId: "windthread_longbow", rarity: "rare" }),
      ],
      {
        glyphs: [glyph(1, 8), glyph(2, null)],
        equipped: { archer: { weapon: 1 }, mage: {}, warrior: {} },
      },
    );
  }

  /** `08` §16.2 — batch salvage takes the shown tab; these items are apparel unless named. */
  const apparel = (over: object = {}) =>
    state({ profile: batchProfile(), bagTab: "apparel", ...over } as never);

  it("under All it takes unequipped Common and Rare items, keeping upgraded, awakened and glyph-holding ones", () => {
    const view = buildArmoryView(apparel());
    expect(view.batch.uids).toEqual([5, 3]);
    expect(view.batch.enabled).toBe(true);
  });

  it("a chosen Epic or Ultimate filter takes that rarity, and a slot filter narrows it", () => {
    const epic = buildArmoryView(apparel({ bagTab: "weapons", rarityFilter: "epic" }));
    expect(epic.batch.uids).toEqual([2]);
    const ultimate = buildArmoryView(apparel({ rarityFilter: "ultimate" }));
    expect(ultimate.batch.uids).toEqual([4]);
    const weapons = buildArmoryView(apparel({ bagTab: "weapons" }));
    expect(weapons.batch.uids).toEqual([]);
    const hats = buildArmoryView(apparel({ slotFilter: "hat" }));
    expect(hats.batch).toMatchObject({
      enabled: false,
      reason: "Nothing to salvage under these filters",
      amountText: null,
    });
  });

  it("R-23.7: the control shows the count and the summed refund", () => {
    const profile = batchProfile();
    const view = buildArmoryView(state({ profile, bagTab: "apparel" } as never));
    const items = profile.inventory.items.filter((item) => item.uid === 3 || item.uid === 5);
    const sum = { ember_shard: 0, aether_core: 0, gold: 0 };
    for (const item of items) {
      const back = refundOf(item);
      sum.ember_shard += back.ember_shard;
      sum.aether_core += back.aether_core;
      sum.gold += back.gold;
    }
    expect(view.batch.amountText).toBe(`2 items · ${gearAmountsText(sum, "en-US")}`);
  });

  it("it always asks first: the dialog lists each rarity, its safe choice cancels and its danger choice salvages the list", () => {
    expect(buildArmoryView(apparel()).batch.confirmMessage).toBeNull();
    const view = buildArmoryView({ ...apparel(), batchConfirming: true });
    expect(view.batch.confirmMessage).toContain("1 Common and 1 Rare");
    const onBatchSalvage = vi.fn();
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    const ui = render(view, {
      ...NO_ACTIONS,
      onBatchSalvage,
      onCancelBatchSalvage: onCancel,
      onConfirmBatchSalvage: onConfirm,
    });
    expect(ui.byId("armory-batch-salvage").props["data-variant"]).toBe("danger");
    (ui.byId("armory-batch-salvage").props["onClick"] as () => void)();
    expect(onBatchSalvage).toHaveBeenCalled();
    expect(ui.has("armory-batch-confirm")).toBe(true);
    (ui.byId("confirm-safe").props["onClick"] as () => void)();
    expect(onCancel).toHaveBeenCalled();
    (ui.byId("confirm-danger").props["onClick"] as () => void)();
    expect(onConfirm).toHaveBeenCalledWith([5, 3]);
  });

  it("zh-Hant-TW names it 批次分解", () => {
    const view = buildArmoryView(apparel(), "zh-Hant-TW");
    expect(view.batch.label).toBe("批次分解");
    expect(view.batch.amountText).toContain("2 件");
  });
});

describe("materials bar and gold (R-23.17)", () => {
  it("R-23.17: shows gold, Ember Shards and Aether Cores from the profile", () => {
    const ui = render(
      buildArmoryView(state({ profile: gearProfile([], { gold: 1234, shards: 56, cores: 7 }) })),
    );
    expect(ui.text("armory-gold")).toBe("Gold 1,234");
    expect(ui.text("armory-shards")).toBe("Ember Shards 56");
    expect(ui.text("armory-cores")).toBe("Aether Cores 7");
  });
});

describe("armory store (R-23.1, R-23.6, R-23.7, R-23.20)", () => {
  function rig(
    options: { gold?: number; shards?: number; live?: boolean; failWrite?: boolean } = {},
  ) {
    const holder = {
      doc: gearDoc(sampleItems(), {
        gold: options.gold ?? 1000,
        shards: options.shards ?? 100,
        cores: 5,
        equipped: { archer: { weapon: 1 }, mage: {}, warrior: {} },
      }),
    };
    const save = {
      load: () => Promise.reject(new Error("unused")),
      peekProfile: () => holder.doc,
      purchase: () => Promise.reject(new Error("unused")),
      ...createCampSeam(
        () => holder.doc,
        (doc) => {
          holder.doc = doc;
        },
        { failWrite: () => options.failWrite === true },
      ),
    };
    const port = createHubPort({
      save,
      settings: { read: vi.fn(), write: vi.fn() },
      isRunLive: () => options.live === true,
    });
    const store = createArmoryStore(
      port,
      gearProfile(sampleItems(), {
        gold: options.gold ?? 1000,
        shards: options.shards ?? 100,
        cores: 5,
        equipped: { archer: { weapon: 1 }, mage: {}, warrior: {} },
      }),
      "archer",
    );
    return { store, holder };
  }

  it("08 §16.2: the bag opens on Weapons; a tab clears the slot filter, and a slot opens its tab", () => {
    const { store } = rig();
    expect(store.getState().bagTab).toBe("weapons");
    store.getState().setSlotFilter("gloves");
    expect(store.getState()).toMatchObject({ bagTab: "apparel", slotFilter: "gloves" });
    store.getState().setBagTab("materials");
    expect(store.getState()).toMatchObject({ bagTab: "materials", slotFilter: null });
    store.getState().setSlotFilter("weapon");
    expect(store.getState().bagTab).toBe("weapons");
    store.getState().setSlotFilter(null);
    expect(store.getState().bagTab).toBe("weapons");
  });

  it("R-23.1: equip puts the item in its slot, unequip returns it, and the profile is re-read", async () => {
    const { store, holder } = rig();
    await store.getState().equip(3);
    expect(holder.doc.inventory.equipped.archer.gloves).toBe(3);
    expect(store.getState().profile.inventory.equipped["archer"]?.["gloves"]).toBe(3);
    expect(store.getState().done).toMatchObject({ kind: "equipped" });
    await store.getState().unequip("gloves");
    expect(holder.doc.inventory.equipped.archer.gloves).toBeUndefined();
    expect(store.getState().done).toMatchObject({ kind: "unequipped" });
  });

  it("R-23.6: upgrade spends the cost and raises the level; a shortfall is a refusal that changes nothing", async () => {
    const { store, holder } = rig();
    await store.getState().upgrade(3);
    const step = upgradeCost("common", 0)!;
    expect(holder.doc.inventory.items.find((i) => i.uid === 3)?.upgradeLevel).toBe(1);
    expect(holder.doc.inventory.materials.ember_shard).toBe(100 - step.ember_shard);
    expect(store.getState().done).toMatchObject({ kind: "upgraded", level: 1 });
    const poor = rig({ gold: 0 });
    const before = JSON.stringify(poor.holder.doc);
    await poor.store.getState().upgrade(3);
    expect(poor.store.getState().refusal).toBe("INSUFFICIENT_GOLD");
    expect(JSON.stringify(poor.holder.doc)).toBe(before);
  });

  it("R-23.20: reroll replaces the picked affix, spends the cost and reports from → to", async () => {
    const { store, holder } = rig();
    store.getState().selectItem(1);
    store.getState().selectAffix(0);
    await store.getState().reroll(1);
    const item = holder.doc.inventory.items.find((i) => i.uid === 1)!;
    expect(item.rerolls).toBe(1);
    expect(holder.doc.inventory.materials.ember_shard).toBe(100 - REROLL_SHARDS);
    const done = store.getState().done;
    expect(done).toMatchObject({ kind: "rerolled", from: "fierce", to: item.affixes[0]!.affixId });
    expect(armoryDoneText(done!, "en-US")).toContain("Rerolled Fierce into");
  });

  it("R-23.7: salvage removes the item, banks the refund and clears the selection", async () => {
    const { store, holder } = rig();
    store.getState().selectItem(3);
    await store.getState().salvage(3);
    expect(holder.doc.inventory.items.some((i) => i.uid === 3)).toBe(false);
    expect(store.getState().selectedUid).toBeNull();
    expect(store.getState().done).toMatchObject({ kind: "salvaged" });
    expect(holder.doc.inventory.materials.ember_shard).toBe(102);
  });

  it("R-18.15: every action is refused while a run is live, and a failed write reports WRITE_FAILED", async () => {
    const live = rig({ live: true });
    await live.store.getState().upgrade(3);
    expect(live.store.getState().refusal).toBe("RUN_LIVE");
    const failing = rig({ failWrite: true });
    await failing.store.getState().upgrade(3);
    expect(failing.store.getState().refusal).toBe("WRITE_FAILED");
    expect(failing.holder.doc.inventory.items.find((i) => i.uid === 3)?.upgradeLevel).toBe(0);
  });

  it("08 §16.2: a batch salvage removes each item, banks the summed refund and names the count", async () => {
    const { store, holder } = rig();
    store.getState().selectItem(3);
    store.getState().askBatchSalvage();
    expect(store.getState().batchConfirming).toBe(true);
    await store.getState().salvageBatch([3, 2]);
    expect(store.getState().batchConfirming).toBe(false);
    expect(holder.doc.inventory.items.map((i) => i.uid)).toEqual([1, 4]);
    expect(store.getState().selectedUid).toBeNull();
    const done = store.getState().done;
    expect(done).toMatchObject({ kind: "batchSalvaged", count: 2 });
    const refunds = sampleItems()
      .filter((i) => i.uid === 2 || i.uid === 3)
      .map((i) => salvageRefund(i));
    expect(holder.doc.inventory.materials.ember_shard).toBe(
      100 + refunds.reduce((sum, r) => sum + r.ember_shard, 0),
    );
    expect(armoryDoneText(done!, "en-US")).toMatch(/^Salvaged 2 items for /);
  });

  it("08 §16.2: a batch stops at the first refusal and keeps what it salvaged; a live run salvages nothing", async () => {
    const { store, holder } = rig();
    await store.getState().salvageBatch([3, 1, 2]);
    expect(holder.doc.inventory.items.map((i) => i.uid)).toEqual([1, 2, 4]);
    expect(store.getState().done).toMatchObject({ kind: "batchSalvaged", count: 1 });
    expect(store.getState().refusal).not.toBeNull();
    expect(store.getState().profile.inventory.items.some((i) => i.uid === 3)).toBe(false);
    const live = rig({ live: true });
    await live.store.getState().salvageBatch([3]);
    expect(live.store.getState().refusal).toBe("RUN_LIVE");
    expect(live.store.getState().done).toBeNull();
    expect(live.holder.doc.inventory.items).toHaveLength(4);
  });

  it("R-23.1: selecting a class clears the item selection", () => {
    const { store } = rig();
    store.getState().selectItem(3);
    store.getState().selectClass("mage");
    expect(store.getState().classId).toBe("mage");
    expect(store.getState().selectedUid).toBeNull();
    store.getState().selectClass("nobody");
    expect(store.getState().classId).toBe("mage");
  });
});

describe("copy (UI v2 F9)", () => {
  it("R-23.2: the zh-Hant-TW catalog covers every Armory key", () => {
    for (const locale of ["zh-Hant-TW"] as Locale[]) {
      expect(missingKeys(ARMORY_CATALOG, locale)).toEqual([]);
    }
  });

  it("R-23.4: a zh-Hant card names the item, affix word and stat in Chinese", () => {
    const card = buildArmoryView(state({ selectedUid: 1 }), "zh-Hant-TW").card!;
    expect(card.name).toBe("風弦長弓");
    expect(card.lines[1]).toMatchObject({ word: "兇猛", label: "傷害" });
    expect(card.rarityWord).toBe("稀有");
  });
});

describe("UI v3 drawn states (08 §16.2)", () => {
  const classOf = (id: string): string => classById(id)?.displayName.charAt(0) ?? "";

  it("08 §16.2: the Equipped rows carry the slot word, the item name and the rarity mark with its word", () => {
    const ui = render(buildArmoryView(state()));
    const row = ui.text("armory-slot-weapon");
    expect(row).toContain("Weapon");
    expect(row).toContain("Windthread Longbow +0");
    expect(row).toContain("◆ Rare");
    // An empty slot is a native button naming the slot and "Empty".
    expect(ui.byId("armory-slot-hat-empty").type).toBe("button");
    expect(ui.text("armory-slot-hat-empty")).toContain("Empty");
  });

  it("08 §16.2: a selected slot's tile is pressed, and no other tile is", () => {
    const ui = render(buildArmoryView(state({ selectedUid: 1, bagTab: "apparel" } as never)));
    expect(ui.byId("armory-slot-weapon-item").props["aria-pressed"]).toBe(true);
    expect(ui.byId("armory-item-3").props["aria-pressed"]).toBe(false);
  });

  it("08 §16.2: a selected inventory item is pressed and the card opens on it", () => {
    const ui = render(buildArmoryView(state({ selectedUid: 3, bagTab: "apparel" } as never)));
    expect(ui.byId("armory-item-3").props["aria-pressed"]).toBe(true);
    expect(ui.byId("armory-card").props["data-uid"]).toBe(3);
    expect(ui.has("armory-no-selection")).toBe(false);
    expect(render(buildArmoryView(state())).has("armory-no-selection")).toBe(true);
  });

  it("08 §16.2: another class's item is marked at 70% with its class letter; the class's own and universal items are not", () => {
    const view = buildArmoryView(state());
    const apparel = buildArmoryView(state({ bagTab: "apparel" } as never));
    const byUid = (uid: number) =>
      [...view.inventory, ...apparel.inventory].find((chip) => chip.uid === uid)!;
    expect(byUid(2).otherClassLetter).toBe(classOf("warrior"));
    expect(byUid(3).otherClassLetter).toBeNull();
    expect(render(view).byId("armory-item-2").props["data-other-class"]).toBe("true");
    expect(render(apparel).byId("armory-item-3").props["data-other-class"]).toBeUndefined();
    const warrior = buildArmoryView(state({ classId: "warrior" }));
    expect(warrior.inventory.find((chip) => chip.uid === 2)?.otherClassLetter).toBeNull();
  });

  it("08 §16.2: the Rarity filter is a radiogroup of All and the four marks, one checked", () => {
    const ui = render(buildArmoryView(state()), NO_ACTIONS, { rarityFilter: "epic" });
    expect(ui.byId("armory-filter-rarity").props["role"]).toBe("radiogroup");
    const marks = ["all", "common", "rare", "epic", "ultimate"].map((id) =>
      ui.byId(`armory-filter-rarity-${id}`),
    );
    expect(marks.map((el) => textOf(el))).toEqual(["All", "◇", "◆", "✦", "★"]);
    expect(marks.map((el) => el.props["aria-checked"])).toEqual([false, false, false, true, false]);
    expect(marks.map((el) => el.props["aria-label"])).toEqual([
      "All",
      "Common",
      "Rare",
      "Epic",
      "Ultimate",
    ]);
  });

  it("08 §16.2: the rarity chips and the Slot filter button call back; on Apparel, Slot cycles All, each apparel slot, All", () => {
    const onRarityFilter = vi.fn();
    const onSlotFilter = vi.fn();
    const view = buildArmoryView(state({ bagTab: "apparel" } as never));
    const ui = render(view, { ...NO_ACTIONS, onRarityFilter, onSlotFilter });
    (ui.byId("armory-filter-rarity-epic").props["onClick"] as () => void)();
    (ui.byId("armory-filter-rarity-all").props["onClick"] as () => void)();
    expect(onRarityFilter.mock.calls).toEqual([["epic"], [null]]);
    expect(ui.text("armory-filter-slot")).toBe("Slot: All");
    expect(ui.byId("armory-filter-slot").type).toBe("button");
    (ui.byId("armory-filter-slot").props["onClick"] as () => void)();
    expect(onSlotFilter).toHaveBeenCalledWith(view.slotNext);
    expect(view.slotNext).toBe("hat");
    const gloves = buildArmoryView(state({ bagTab: "apparel", slotFilter: "gloves" } as never));
    expect(gloves.slotFilterText).toBe("Slot: Gloves");
    expect(gloves.slotNext).toBe("earring");
    const last = buildArmoryView(state({ bagTab: "apparel", slotFilter: "necklace" } as never));
    expect(last.slotNext).toBeNull();
  });

  it("08 §16.2: the header holds the class radios, ← and → buttons that step the class (wrapping), and the three material chips", () => {
    const onClass = vi.fn();
    const ui = render(buildArmoryView(state()), { ...NO_ACTIONS, onClass });
    expect(ui.text("armory-class-prev")).toBe("←");
    expect(ui.byId("armory-class-prev").props["aria-label"]).toBe("Previous class");
    (ui.byId("armory-class-next").props["onClick"] as () => void)();
    (ui.byId("armory-class-prev").props["onClick"] as () => void)();
    const ids = CLASS_DEFS.map((def) => def.id);
    const at = ids.indexOf("archer");
    expect(onClass.mock.calls).toEqual([
      [ids[(at + 1) % ids.length]],
      [ids[(at - 1 + ids.length) % ids.length]],
    ]);
    expect(ui.byId("armory-gold").props["data-shape"]).toBe("gold");
    expect(ui.byId("armory-shards").props["data-shape"]).toBe("diamond");
    expect(ui.byId("armory-cores").props["data-shape"]).toBe("round");
    // The chip shapes are drawn, never glyph characters.
    expect(ui.text("armory-shards")).not.toMatch(/[◆⬤●]/);
  });

  it("08 §16.2: the card header names <mark> <Rarity> · <Slot> · +n and tags the class and the rerolls made", () => {
    const ui = render(buildArmoryView(state({ selectedUid: 1 })));
    expect(ui.text("armory-card-meta").replace(/\s+/g, " ")).toBe("◆ Rare · Weapon · +0");
    expect(ui.text("armory-rerolls")).toBe("Rerolls made: 0");
    expect(textOf(ui.byId("armory-card"))).toContain("Wren only");
    expect(ui.byId("armory-card").props["data-uid"]).toBe(1);
  });

  it("08 §16.2: the affix rows are a radiogroup; the implicit row is not in it; current → next with next after", () => {
    const ui = render(buildArmoryView(state({ selectedUid: 1 })));
    const group = ui.els.find(
      (el) => el.props["role"] === "radiogroup" && el.props["aria-label"] === "Reroll this affix",
    );
    expect(group).toBeDefined();
    expect(textOf(group)).not.toContain("Implicit");
    expect(ui.text("armory-lines")).toContain("Implicit");
    const line = ui.text("armory-line-affix-0");
    expect(line.indexOf("Damage +")).toBeLessThan(line.indexOf("→"));
    expect(line.indexOf("→")).toBeLessThan(line.indexOf("Next level:"));
    expect(ui.byId("armory-next-affix-0").props["className"]).toBe("hz-armory-next");
  });

  it("08 §16.2: the selected affix is checked and outlined, the others are not, and the Reroll button names it", () => {
    const view = buildArmoryView(state({ selectedUid: 1, rerollIndex: 1 }));
    const ui = render(view, NO_ACTIONS, { rerollIndex: 1 });
    expect(ui.byId("armory-affix-pick-1").props["checked"]).toBe(true);
    expect(ui.byId("armory-affix-pick-0").props["checked"]).toBe(false);
    expect(ui.byId("armory-line-affix-1").props["data-selected"]).toBe("true");
    expect(ui.byId("armory-line-affix-0").props["data-selected"]).toBe("false");
    expect(ui.text("armory-reroll")).toContain("Reroll affix: Honed");
    const none = render(buildArmoryView(state({ selectedUid: 1 })));
    expect(none.text("armory-reroll")).toContain("Reroll affix");
    expect(none.text("armory-reroll")).not.toContain("Honed");
  });

  it("08 §16.2: selecting an affix calls back with its index", () => {
    const onSelectAffix = vi.fn();
    const ui = render(buildArmoryView(state({ selectedUid: 1 })), { ...NO_ACTIONS, onSelectAffix });
    (ui.byId("armory-affix-pick-1").props["onChange"] as () => void)();
    expect(onSelectAffix).toHaveBeenCalledWith(1);
  });

  it("08 §16.2: the card actions are Equip (primary), Upgrade, Reroll and Salvage (danger), with costs and the refund", () => {
    const ui = render(buildArmoryView(state({ selectedUid: 3 })));
    expect(ui.byId("armory-equip").props["data-variant"]).toBe("primary");
    expect(ui.byId("armory-salvage").props["data-variant"]).toBe("danger");
    expect(ui.text("armory-equip")).toBe("Equip");
    for (const id of ["upgrade", "reroll", "salvage"]) {
      expect(ui.has(`armory-${id}-amount`)).toBe(true);
    }
  });

  it("08 §16.2: the five disabled labels are all drawn, each on a disabled button with its reason", () => {
    const poor = gearProfile(sampleItems(), { gold: 0, shards: 1 });
    // Need N more X: Upgrade and Reroll.
    const need = render(buildArmoryView(state({ profile: poor, selectedUid: 3, rerollIndex: 0 })));
    expect(need.byId("armory-upgrade").props["disabled"]).toBe(true);
    expect(need.text("armory-upgrade-reason")).toMatch(/^Need \d+ more Ember Shards/);
    // Max level.
    const maxed = gearProfile([itemRecord(1, { upgradeLevel: GEAR_UPGRADE_MAX.common })]);
    const max = render(buildArmoryView(state({ profile: maxed, selectedUid: 1 })));
    expect(max.text("armory-upgrade")).toBe("Max level");
    expect(max.byId("armory-upgrade").props["disabled"]).toBe(true);
    // Unequip to salvage.
    const held = render(buildArmoryView(state({ selectedUid: 1 })));
    expect(held.text("armory-salvage-reason")).toBe("Unequip to salvage");
    expect(held.byId("armory-salvage").props["disabled"]).toBe(true);
    // "<Class> only".
    const onlyView = buildArmoryView(state({ classId: "archer", selectedUid: 2 }));
    const only = render(onlyView);
    expect(only.text("armory-equip-reason")).toBe("Bram only");
    expect(only.byId("armory-equip").props["disabled"]).toBe(true);
    // Inventory full.
    const filler = Array.from({ length: INVENTORY_CAPACITY }, (_, i) => itemRecord(i + 10));
    const full = gearProfile([sampleItems()[0]!, ...filler], {
      equipped: { archer: { weapon: 1 }, mage: {}, warrior: {} },
    });
    const fullUi = render(buildArmoryView(state({ profile: full, selectedUid: 1 })));
    expect(fullUi.text("armory-equip-reason")).toBe("Inventory full");
    expect(fullUi.byId("armory-equip").props["disabled"]).toBe(true);
  });
});
