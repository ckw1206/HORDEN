/**
 * Laboratory (`08` §4.3, §4.6). Rules: R-15.5 (five upgrades, price, level cap), R-15.9 and
 * R-15.13 (the clamp and the capped badge), R-18.15 (hub-only purchase). The view is a
 * hook-free tree, so these tests expand it and read the real handler props; the store is
 * driven against a fake port.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ReactElement, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { META_UPGRADE_DEFS } from "@/content/meta";
import type { HubPort, MetaUpgradeId, ProfileReadModel, PurchaseOutcome } from "@/core/contracts";
import {
  buildLabView,
  createLabStore,
  REFUSAL_TEXT,
  UpgradeLaboratoryView,
  type LabView,
} from "@/ui/hub/lab";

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
  props: { pending?: boolean; onBuy?: (id: MetaUpgradeId) => void } = {},
) {
  const tree = UpgradeLaboratoryView({
    view,
    notice: null,
    noticeKind: null,
    pending: props.pending ?? false,
    onBuy: props.onBuy ?? (() => undefined),
    onBack: () => undefined,
  });
  const els = expand(tree);
  const byId = (id: string): El => {
    const found = els.find((el) => el.props["data-testid"] === id);
    if (found === undefined) throw new Error(`no element ${id}`);
    return found;
  };
  const has = (id: string): boolean => els.some((el) => el.props["data-testid"] === id);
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
    expect(ui.text("lab-level-vitality")).toBe("Level 2 / 10");
    expect(ui.text("lab-effect-vitality")).toContain("+4%");
    expect(ui.text("lab-price-vitality")).toBe("Price: 150");
  });
});

describe("purchase states (05 §9.4 order)", () => {
  it("affordable -> enabled Buy with a handler that calls onBuy", () => {
    const onBuy = vi.fn();
    const ui = render(buildLabView(profile(50)), { onBuy });
    const buy = ui.byId("lab-buy-vitality");
    expect(buy.props["disabled"]).toBe(false);
    expect(ui.text("lab-buy-vitality")).toBe("Buy");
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
    expect(ui.text("lab-price-agility")).toBe("—");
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
    expect(ui.text("lab-level-vitality")).toBe("Level 1 / 10");
    expect(ui.text("lab-essence")).toBe("Essence: 150");
    expect(state.noticeKind).toBe("success");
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
      expect(state.notice).toBe(REFUSAL_TEXT[reason]);
      expect(state.noticeKind).toBe("refusal");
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
    expect(store.getState().notice).toBe(REFUSAL_TEXT.WRITE_FAILED);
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
