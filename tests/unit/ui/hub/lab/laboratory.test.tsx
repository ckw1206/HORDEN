/**
 * Laboratory (`08` §4.3, §4.6). Rules: R-15.5 (five upgrades, price, level cap), R-15.9 and
 * R-15.13 (the clamp and the capped badge), R-18.15 (hub-only purchase). The view is a
 * hook-free tree, so these tests expand it and read the real handler props; the store is
 * driven against a fake port.
 */
import { GEAR_PROFILE_FIELDS } from "../../fixtures";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ReactElement, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { META_UPGRADE_DEFS } from "@/content/meta";
import type { HubPort, MetaUpgradeId, ProfileReadModel, PurchaseOutcome } from "@/core/contracts";
import {
  buildLabView,
  createLabStore,
  LAB_CATALOG,
  labRefusalText,
  labToastText,
  REFUSAL_KEY,
  UpgradeLaboratoryView,
  type LabView,
} from "@/ui/hub/lab";
import { missingKeys } from "@/ui/root/kit";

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
  return textOf((node as El).props["children"] as ReactNode);
}

function profile(
  essenceBalance: number,
  levels: Partial<Record<MetaUpgradeId, number>> = {},
): ProfileReadModel {
  return {
    essenceBalance,
    ...GEAR_PROFILE_FIELDS,
    ownedCreatureIds: ["sproutling"],
    bestRunScore: 0,
    metaLevels: { vitality: 0, power: 0, agility: 0, precision: 0, recovery: 0, ...levels },
    statistics: {
      totalRuns: 0,
      totalKills: 0,
      bossesDefeated: 0,
      stagesCompleted: 0,
      creaturesUnlocked: 1,
      totalPlaytimeS: 0,
      bestSurvivalTimeS: 0,
      bestRunScore: 0,
      totalEssenceEarned: 0,
    },
  };
}

function render(
  view: LabView,
  props: {
    pending?: boolean;
    onBuy?: (id: MetaUpgradeId) => void;
    toast?: string;
  } = {},
) {
  const tree = UpgradeLaboratoryView({
    view,
    toast: props.toast ?? null,
    refusal: null,
    pending: props.pending ?? false,
    onBuy: props.onBuy ?? (() => undefined),
  });
  const els = expand(tree);
  const byId = (id: string): El => {
    const found = els.find((el) => el.props["data-testid"] === id);
    if (found === undefined) throw new Error(`no element ${id}`);
    return found;
  };
  // An `InputPrompt` carries its test id as `testId`; the Buy button's prompt is the Enter keycap.
  const has = (id: string): boolean =>
    els.some((el) => el.props["data-testid"] === id || el.props["testId"] === id);
  return { byId, has, text: (id: string) => textOf(byId(id)) };
}

function row(p: ProfileReadModel, id: MetaUpgradeId) {
  const found = buildLabView(p).rows.find((r) => r.id === id);
  if (found === undefined) throw new Error(id);
  return found;
}

describe("rows (R-15.5)", () => {
  it("shows exactly the five upgrades, no Fortune or Magnetism", () => {
    const view = buildLabView(profile(0));
    expect(view.rows.map((r) => r.id)).toEqual(META_UPGRADE_DEFS.map((d) => d.id));
    expect(view.rows).toHaveLength(5);
    const ui = render(view);
    expect(ui.has("lab-row-fortune")).toBe(false);
    expect(ui.has("lab-row-magnetism")).toBe(false);
  });

  it("shows name, level, effect and next price from durable state", () => {
    const ui = render(buildLabView(profile(1000, { vitality: 2 })));
    expect(ui.text("lab-name-vitality")).toBe("Hardened Vessel");
    expect(ui.text("lab-level-vitality")).toBe("Lv 2 / 10");
    expect(ui.text("lab-effect-vitality")).toContain("+4%");
    expect(ui.text("lab-price-vitality")).toBe("Price 150");
  });

  it("has no Back control when the host gives none (tabs have no history, UI v2 §5.3)", () => {
    expect(render(buildLabView(profile(0))).has("lab-back")).toBe(false);
  });
});

describe("one primary action (UI v2 §5.3)", () => {
  it("the first purchasable row is primary and every other Purchase is secondary", () => {
    // vitality maxed, power unaffordable at 50 (price 60), agility affordable.
    const view = buildLabView(profile(50, { vitality: 10, power: 0 }));
    const affordable = view.rows.filter((r) => r.state === "purchasable").map((r) => r.id);
    const primary = view.rows.filter((r) => r.primary).map((r) => r.id);
    expect(primary).toEqual([affordable[0]]);
    expect(primary).not.toEqual(["vitality"]);
    const ui = render(view);
    for (const r of view.rows) {
      expect(ui.byId(`lab-buy-${r.id}`).props["data-variant"]).toBe(
        r.primary ? "primary" : "secondary",
      );
    }
  });

  it("no row is primary when nothing is purchasable", () => {
    expect(buildLabView(profile(0)).rows.some((r) => r.primary)).toBe(false);
  });

  it("only the primary row carries the Enter keycap, the row tint flag and the initial focus (UI v3 §5.3)", () => {
    const view = buildLabView(profile(1000, { vitality: 10 }));
    const ui = render(view);
    const primary = view.rows.find((r) => r.primary);
    expect(primary?.id).toBe("power");
    for (const r of view.rows) {
      expect(ui.has(`lab-enter-${r.id}`)).toBe(r.primary);
      expect(ui.byId(`lab-row-${r.id}`).props["data-primary"]).toBe(r.primary ? "true" : "false");
      expect(ui.byId(`lab-buy-${r.id}`).props["data-autofocus"]).toBe(
        r.primary ? "true" : undefined,
      );
    }
  });

  it("the cost cell is an essence tile plus the bare number; a maxed row has no tile", () => {
    const view = buildLabView(profile(1000, { vitality: 10 }));
    const ui = render(view);
    expect(ui.text("lab-price-power")).toBe("Price 50");
    const tile = (id: string) =>
      expand(ui.byId(`lab-price-${id}`)).some((e) => e.props["data-glyph"] === "essence");
    expect(tile("power")).toBe(true);
    expect(tile("vitality")).toBe(false);
    expect(textOf(ui.byId("lab-price-power"))).not.toContain("◆");
    expect(ui.text("lab-price-vitality")).toBe("Price —");
  });

  it("each slot shows the two-letter monogram of its name", () => {
    expect(row(profile(0), "vitality").monogram).toBe("HV");
  });
});

describe("purchase states (05 §9.4 order)", () => {
  it("affordable -> enabled Buy with a handler that calls onBuy", () => {
    const onBuy = vi.fn();
    const ui = render(buildLabView(profile(50)), { onBuy });
    const buy = ui.byId("lab-buy-vitality");
    expect(buy.props["disabled"]).toBe(false);
    expect(ui.text("lab-buy-vitality")).toBe("Purchase");
    expect(ui.has("lab-enter-vitality")).toBe(true);
    (buy.props["onClick"] as () => void)();
    expect(onBuy).toHaveBeenCalledWith("vitality");
  });

  it("insufficient -> disabled, 'need N' with the price, and no handler", () => {
    const ui = render(buildLabView(profile(49)));
    const buy = ui.byId("lab-buy-vitality");
    expect(buy.props["disabled"]).toBe(true);
    expect(buy.props["onClick"]).toBeUndefined();
    expect(ui.text("lab-buy-vitality")).toBe("Insufficient Essence — need 50");
    expect(ui.text("lab-buy-precision")).toBe("Insufficient Essence — need 60");
  });

  it("maxed -> disabled 'Max level' with no handler, even at zero balance", () => {
    const ui = render(buildLabView(profile(0, { agility: 10 })));
    const buy = ui.byId("lab-buy-agility");
    expect(buy.props["disabled"]).toBe(true);
    expect(buy.props["onClick"]).toBeUndefined();
    expect(ui.text("lab-buy-agility")).toBe("Max level");
    expect(ui.text("lab-price-agility")).toBe("Price —");
  });

  it("an in-flight request makes every Buy inert", () => {
    const ui = render(buildLabView(profile(10000)), { pending: true });
    for (const def of META_UPGRADE_DEFS) {
      expect(ui.byId(`lab-buy-${def.id}`).props["onClick"]).toBeUndefined();
      expect(ui.byId(`lab-buy-${def.id}`).props["disabled"]).toBe(true);
    }
  });
});

describe("Effect capped (R-15.9, R-15.13)", () => {
  const cases: readonly [MetaUpgradeId, number][] = [
    ["vitality", 6],
    ["power", 8],
    ["recovery", 5],
  ];
  for (const [id, first] of cases) {
    it(`${id}: badge from level ${first}, not before`, () => {
      expect(row(profile(1e6, { [id]: first - 1 }), id).capped).toBe(false);
      for (let level = first; level < 10; level++) {
        expect(row(profile(1e6, { [id]: level }), id).capped).toBe(true);
      }
      expect(row(profile(1e6, { [id]: 10 }), id).capped).toBe(false);
      const ui = render(buildLabView(profile(1e6, { [id]: first })));
      expect(ui.has(`lab-capped-${id}`)).toBe(true);
      expect(ui.text(`lab-capped-${id}`)).toBe("Effect capped");
      expect(ui.byId(`lab-buy-${id}`).props["disabled"]).toBe(false);
    });
  }

  it("never on agility or precision at any level", () => {
    for (const id of ["agility", "precision"] as const) {
      for (let level = 0; level <= 10; level++) {
        expect(row(profile(1e6, { [id]: level }), id).capped).toBe(false);
      }
    }
  });

  it("shows the clamped delta for a capped level", () => {
    // vitality 6 -> 7: sum 0.24 -> 0.28, clamped to 0.25, so +1%, not +4%.
    expect(row(profile(1e6, { vitality: 6 }), "vitality").effectDelta).toBe("+1%");
    // recovery 5 -> 6: 0.25 -> 0.30 clamped to 0.25, so +0%.
    expect(row(profile(1e6, { recovery: 5 }), "recovery").effectDelta).toBe("+0%");
    expect(row(profile(1e6, { vitality: 5 }), "vitality").effectDelta).toBe("+4%");
    expect(row(profile(1e6, { precision: 3 }), "precision").effectDelta).toBe("+1.5%");
  });
});

/** A port over a mutable durable profile, like the app's. */
function fakePort(initial: ProfileReadModel, result?: PurchaseOutcome) {
  let current = initial;
  const port: Pick<HubPort, "purchaseUpgrade" | "readProfile"> = {
    readProfile: () => Promise.resolve(current),
    purchaseUpgrade: (id) => {
      if (result !== undefined) return Promise.resolve(result);
      const level = current.metaLevels[id];
      const def = META_UPGRADE_DEFS.find((d) => d.id === id);
      if (def === undefined) throw new Error(id);
      const price = def.costBase * (level + 1);
      current = {
        ...current,
        essenceBalance: current.essenceBalance - price,
        metaLevels: { ...current.metaLevels, [id]: level + 1 },
      };
      return Promise.resolve({ ok: true });
    },
  };
  return port;
}

describe("store outcomes (08 §4.6, R-18.15)", () => {
  it("after a purchase the row shows the durable level and balance", async () => {
    const start = profile(200);
    const store = createLabStore(fakePort(start), start);
    await store.getState().buy("vitality");
    const state = store.getState();
    const ui = render(buildLabView(state.profile));
    expect(ui.text("lab-level-vitality")).toBe("Lv 1 / 10");
    expect(state.profile.essenceBalance).toBe(150);
    expect(state.purchased).toBe("vitality");
    expect(state.refusal).toBeNull();
  });

  it("a purchase is worded as the C13 toast with the durable level", async () => {
    const start = profile(500, { vitality: 2 });
    const store = createLabStore(fakePort(start), start);
    await store.getState().buy("vitality");
    const { purchased, profile: fresh } = store.getState();
    if (purchased === null) throw new Error("no purchase");
    const text = labToastText(purchased, fresh);
    expect(text).toBe("Upgrade purchased · Hardened Vessel 3/10");
    const ui = render(buildLabView(fresh), { toast: text });
    expect(ui.text("lab-toast")).toBe(`✓ ${text}`);
    expect(ui.byId("lab-toast").props["role"]).toBe("status");
    expect(ui.has("lab-refusal")).toBe(false);
    store.getState().dismiss();
    expect(store.getState().purchased).toBeNull();
  });

  it("a request's own claim does not move the level: the read model decides", async () => {
    const start = profile(200);
    const port = fakePort(start);
    // The port reports success but the durable profile is unchanged.
    const store = createLabStore(
      { purchaseUpgrade: () => Promise.resolve({ ok: true }), readProfile: port.readProfile },
      start,
    );
    await store.getState().buy("vitality");
    expect(buildLabView(store.getState().profile).rows[0]?.level).toBe(0);
  });

  for (const reason of ["RUN_LIVE", "WRITE_FAILED", "MAX_LEVEL", "INSUFFICIENT_ESSENCE"] as const) {
    it(`${reason} shows its message and leaves the level unchanged`, async () => {
      const start = profile(200);
      const store = createLabStore(fakePort(start, { ok: false, reason }), start);
      await store.getState().buy("power");
      const state = store.getState();
      expect(state.refusal).toBe(reason);
      expect(state.purchased).toBeNull();
      expect(labRefusalText(reason)).toBe(LAB_CATALOG["en-US"][REFUSAL_KEY[reason]]);
      expect(state.profile).toBe(start);
      expect(state.pending).toBe(false);
    });
  }

  it("a rejected request reads as WRITE_FAILED", async () => {
    const start = profile(200);
    const store = createLabStore(
      {
        purchaseUpgrade: () => Promise.reject(new Error("boom")),
        readProfile: () => Promise.resolve(start),
      },
      start,
    );
    await store.getState().buy("power");
    expect(store.getState().refusal).toBe("WRITE_FAILED");
  });

  it("a second request while one is pending is ignored", async () => {
    const start = profile(500);
    const purchase = vi.fn(fakePort(start).purchaseUpgrade);
    const store = createLabStore(
      { purchaseUpgrade: purchase, readProfile: () => Promise.resolve(start) },
      start,
    );
    const first = store.getState().buy("vitality");
    await store.getState().buy("vitality");
    await first;
    expect(purchase).toHaveBeenCalledTimes(1);
  });
});

describe("R-20.12 crit ceiling note", () => {
  it("R-20.12: precision reads 'No effect for the Mage'; no other row carries a note", () => {
    const view = buildLabView(profile(0));
    for (const r of view.rows) {
      expect(r.inert, r.id).toBe(r.id === "precision" ? "No effect for the Mage" : null);
    }
    const ui = render(view);
    expect(ui.text("lab-inert-precision")).toBe("No effect for the Mage");
    expect(ui.has("lab-inert-power")).toBe(false);
    const zh = buildLabView(profile(0), "zh-Hant-TW");
    expect(zh.rows.find((r) => r.id === "precision")?.inert).toBe("對法師無效果");
  });
});

describe("locale (UI v2 F9)", () => {
  it("zh-Hant-TW has every key and changes the visible copy", () => {
    expect(missingKeys(LAB_CATALOG, "zh-Hant-TW")).toEqual([]);
    const en = buildLabView(profile(0, { agility: 10 }));
    const zh = buildLabView(profile(0, { agility: 10 }), "zh-Hant-TW");
    expect(zh.rows[2]?.buyLabel).not.toBe(en.rows[2]?.buyLabel);
    expect(zh.rows[0]?.buyLabel).toContain(LAB_CATALOG["zh-Hant-TW"].needPrefix);
  });
});

describe("module hygiene", () => {
  it("imports nothing from sim and no colour literals", () => {
    const dir = join(process.cwd(), "src/ui/hub/lab");
    for (const file of readdirSync(dir)) {
      const source = readFileSync(join(dir, file), "utf8");
      expect(source, file).not.toMatch(/from\s+["'][^"']*\/sim(\/|["'])/);
      expect(source, file).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    }
  });
});
