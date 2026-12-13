/**
 * Upgrade risk in the Armory (`08` §16.2; R-23.24 odds, R-23.26 broken, R-23.27 repair): the
 * card's odds line, the broken label and disabled upgrade, the repair control with the sigil
 * count, and the store's attempt result and repair, through the real port over the pure camp
 * operations. The view is a hook-free tree, expanded and read as in `armory.test.tsx`.
 */
import type { ReactElement, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { createCampSeam } from "../../../app/hub/camp-seam";
import { createHubPort, toProfileReadModel } from "@/app/hub";
import { upgradeOutcomeOf, upgradeRoll } from "@/services/save/inventory";
import type { ItemRecord } from "@/services/save";
import {
  armoryDoneFailed,
  armoryDoneText,
  ArmoryTabView,
  buildArmoryView,
  createArmoryStore,
  type ArmoryActions,
  type ArmoryView,
} from "@/ui/hub/armory";
import { gearDoc, gearProfile, itemRecord } from "../../gear-profile";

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

const NOOP = () => undefined;
const ACTIONS: ArmoryActions = {
  onClass: NOOP,
  onSelectItem: NOOP,
  onEmptySlot: NOOP,
  onSlotFilter: NOOP,
  onRarityFilter: NOOP,
  onEquip: NOOP,
  onUnequip: NOOP,
  onUpgrade: NOOP,
  onAwaken: NOOP,
  onRepair: NOOP,
  onSelectAffix: NOOP,
  onReroll: NOOP,
  onSalvage: NOOP,
  onConfirmSalvage: NOOP,
  onCancelSalvage: NOOP,
};

function render(view: ArmoryView, extra = {}) {
  const els = expand(
    ArmoryTabView({
      view,
      actions: ACTIONS,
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
  };
}

const at = (level: number, over: Partial<ItemRecord> = {}): ItemRecord =>
  itemRecord(3, { rarity: "ultimate", upgradeLevel: level, ...over });

const RICH = { gold: 99999, shards: 999, cores: 99 } as const;

function viewOf(items: ItemRecord[], sigils = 0): ArmoryView {
  return buildArmoryView({
    profile: gearProfile(items, { ...RICH, sigils }),
    classId: "archer",
    selectedUid: 3,
    slotFilter: null,
    rarityFilter: null,
    rerollIndex: null,
    confirming: false,
  });
}

describe("the card (R-23.24, R-23.26, R-23.27)", () => {
  it("R-23.24: shows the next attempt's odds, safe below +5 and none at the maximum", () => {
    expect(viewOf([at(2)]).card!.oddsText).toBe("Next attempt: Always succeeds");
    expect(viewOf([at(5)]).card!.oddsText).toBe(
      "Next attempt: Success 75% · No change 22% · Back to +0 2% · Break 1%",
    );
    expect(viewOf([at(9)]).card!.oddsText).toBe(
      "Next attempt: Success 35% · No change 40% · Back to +0 16% · Break 9%",
    );
    expect(viewOf([at(10)]).card!.oddsText).toBeNull();
    expect(render(viewOf([at(6)])).text("armory-odds")).toMatch(/^Next attempt: Success 65%/);
  });

  it("R-23.26: a broken item is labelled, its upgrade is disabled with the reason, and repair shows the sigil count", () => {
    const view = viewOf([at(8, { broken: true })], 2);
    const card = view.card!;
    expect(card.broken).toBe(true);
    expect(card.upgrade).toMatchObject({ enabled: false, reason: "Repair it before upgrading" });
    expect(card.repair).toMatchObject({ enabled: true, label: "Repair", reason: null });
    expect(card.repair?.amountText).toBe("1 Mending Sigil · 2 held");
    // The lines still show what a repair restores.
    expect(card.lines.length).toBeGreaterThan(0);
    const ui = render(view);
    expect(ui.text("armory-card-broken")).toBe("Broken");
    expect(ui.text("armory-broken-text")).toBe("Broken: gives no stats until repaired.");
    expect(ui.byId("armory-repair").props["disabled"]).toBe(false);
    expect(ui.byId("armory-upgrade").props["disabled"]).toBe(true);
    expect(ui.text("armory-sigils")).toBe("Mending Sigils 2");
  });

  it("R-23.27: with no sigil the repair is disabled and says why; an unbroken item has no repair control", () => {
    expect(viewOf([at(8, { broken: true })], 0).card!.repair).toMatchObject({
      enabled: false,
      reason: "Need a Mending Sigil",
    });
    const whole = render(viewOf([at(8)], 3));
    expect(whole.has("armory-repair")).toBe(false);
    expect(whole.has("armory-card-broken")).toBe(false);
    expect(whole.byId("armory-upgrade").props["disabled"]).toBe(false);
  });

  it("R-23.24: zh-Hant-TW words the odds and the broken state", () => {
    const zh = buildArmoryView(
      {
        profile: gearProfile([at(5, { broken: true })], { ...RICH, sigils: 1 }),
        classId: "archer",
        selectedUid: 3,
        slotFilter: null,
        rarityFilter: null,
        rerollIndex: null,
        confirming: false,
      },
      "zh-Hant-TW",
    ).card!;
    expect(zh.oddsText).toBe("下次強化：成功 75% · 無變化 22% · 歸零 2% · 損壞 1%");
    expect(zh.brokenText).toBe("已損壞：修復前不提供任何屬性。");
    expect(zh.repair?.label).toBe("修復");
  });

  it("a failed attempt's toast is marked with a cross, a success with a tick", () => {
    expect(render(viewOf([at(7)]), { toast: "x", toastFailed: true }).text("armory-toast")).toBe(
      "✕ x",
    );
    expect(render(viewOf([at(7)]), { toast: "x" }).text("armory-toast")).toBe("✓ x");
  });
});

describe("the store (R-23.24, R-23.27)", () => {
  function rig(record: ItemRecord, sigils: number) {
    const holder = { doc: gearDoc([record], { ...RICH, sigils }) };
    const save = {
      load: () => Promise.reject(new Error("unused")),
      peekProfile: () => holder.doc,
      ...createCampSeam(
        () => holder.doc,
        (doc) => {
          holder.doc = doc;
        },
      ),
    };
    const port = createHubPort({
      save,
      settings: { read: vi.fn(), write: vi.fn() },
      isRunLive: () => false,
    });
    return { store: createArmoryStore(port, toProfileReadModel(holder.doc), "archer"), holder };
  }

  it("R-23.24, R-23.27: a breaking attempt is reported, a broken upgrade is refused, and a repair spends a sigil", async () => {
    let attempts = 0;
    while (upgradeOutcomeOf(7, upgradeRoll(3, attempts)) !== "break") attempts += 1;
    const { store, holder } = rig(at(7, { attempts }), 1);
    await store.getState().upgrade(3);
    expect(store.getState().done).toEqual({
      kind: "upgraded",
      baseId: "wildgrip_gloves",
      level: 7,
      outcome: "break",
    });
    expect(armoryDoneText(store.getState().done!)).toBe(
      "Wildgrip Gloves broke at +7. Repair it with a Mending Sigil",
    );
    expect(holder.doc.inventory.items[0]).toMatchObject({ upgradeLevel: 7, broken: true });
    await store.getState().upgrade(3);
    expect(store.getState().refusal).toBe("ITEM_BROKEN");
    await store.getState().repair(3);
    expect(store.getState().done).toEqual({ kind: "repaired", baseId: "wildgrip_gloves" });
    expect(holder.doc.inventory.items[0]!.broken).toBe(false);
    expect(store.getState().profile.inventory.mendingSigils).toBe(0);
  });

  it("R-23.27: a repair with no sigil is refused as NO_SIGIL and changes nothing", async () => {
    const { store, holder } = rig(at(7, { broken: true }), 0);
    const before = JSON.stringify(holder.doc);
    await store.getState().repair(3);
    expect(store.getState().refusal).toBe("NO_SIGIL");
    expect(JSON.stringify(holder.doc)).toBe(before);
  });

  it("R-23.24: a failed and a reset attempt each have their own toast", () => {
    const base = { kind: "upgraded", baseId: "wildgrip_gloves" } as const;
    expect(armoryDoneText({ ...base, level: 7, outcome: "fail" })).toBe(
      "The upgrade failed: Wildgrip Gloves stays +7",
    );
    expect(armoryDoneText({ ...base, level: 0, outcome: "reset" })).toBe(
      "The upgrade failed: Wildgrip Gloves fell back to +0",
    );
    expect(armoryDoneText({ ...base, level: 8, outcome: "success" })).toBe(
      "Wildgrip Gloves is now +8",
    );
  });

  it("R-23.24: the toast marks a success ✓ and a fail, reset or break ✕", () => {
    const base = { kind: "upgraded", baseId: "wildgrip_gloves", level: 6 } as const;
    expect(armoryDoneFailed({ ...base, outcome: "success" })).toBe(false);
    expect(armoryDoneFailed({ ...base, outcome: "fail" })).toBe(true);
    expect(armoryDoneFailed({ ...base, outcome: "reset" })).toBe(true);
    expect(armoryDoneFailed({ ...base, outcome: "break" })).toBe(true);
    expect(armoryDoneFailed({ kind: "repaired", baseId: "wildgrip_gloves" })).toBe(false);
  });
});
