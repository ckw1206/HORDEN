/**
 * Results Loot panel (`08` §8.3, §16.4). Rules: R-23.14 (the run's loot ledger), R-23.8 (the
 * overflow salvage lines), R-23.17 (gold collected and gold discarded at the cap), R-24.7
 * (rarity colour) with `08` §12 (rarity as a word too), `08` §2.5 (the unbanked notice).
 */
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { RunLootLedger, RunResultSummary } from "@/core/contracts";
import {
  buildLootSettleLines,
  buildLootView,
  buildResultsView,
  createResultsActions,
  ResultsScreenView,
  type ResultsLootSettle,
  type ResultsPersistence,
} from "@/ui/overlays";
import { fakeBridge, plain, summary } from "./fixtures";

const LEDGER: RunLootLedger = {
  gold: 1234,
  emberShards: 12,
  aetherCores: 2,
  mendingSigils: 0,
  items: [
    { baseId: "windthread_longbow", rarity: "rare", affixes: [] },
    { baseId: "emberheart_pendant", rarity: "ultimate", affixes: [] },
  ],
};

const withLoot = (loot: RunLootLedger | undefined): RunResultSummary => ({
  ...summary,
  ...(loot === undefined ? {} : { loot }),
});

function html(
  opts: { loot?: RunLootLedger; persistence?: ResultsPersistence; locale?: "zh-Hant-TW" } = {},
) {
  const view = buildResultsView(withLoot(opts.loot), [], undefined, opts.locale ?? "en-US");
  return plain(
    renderToString(
      <ResultsScreenView
        view={view}
        actions={createResultsActions(fakeBridge())}
        {...(opts.persistence === undefined ? {} : { persistence: opts.persistence })}
      />,
    ),
  );
}

const GUEST: ResultsPersistence = { guest: true, saving: false, kept: false };

describe("collected loot (R-23.14, R-23.17)", () => {
  it("R-23.14: builds gold, items with rarity words and the material line from the ledger", () => {
    const view = buildLootView(withLoot(LEDGER))!;
    expect(view.gold).toBe("1,234");
    expect(view.items.map((i) => [i.name, i.rarity, i.rarityWord])).toEqual([
      ["Windthread Longbow", "rare", "Rare"],
      ["Emberheart Pendant", "ultimate", "Ultimate"],
    ]);
    expect(view.materials).toBe("12 Ember Shards, 2 Aether Cores");
    expect(view.any).toBe(true);
  });

  it("R-23.31: collected Mending Sigils are listed after the materials, or alone", () => {
    expect(buildLootView(withLoot({ ...LEDGER, mendingSigils: 1 }))!.materials).toBe(
      "12 Ember Shards, 2 Aether Cores, 1 Mending Sigils",
    );
    const only = { items: [], emberShards: 0, aetherCores: 0, gold: 0, mendingSigils: 2 };
    expect(buildLootView(withLoot(only))).toMatchObject({
      materials: "2 Mending Sigils",
      any: true,
    });
  });

  it("R-23.14: a summary with no ledger has no Loot panel; an empty ledger still shows gold 0", () => {
    expect(buildLootView(withLoot(undefined))).toBeNull();
    expect(html({})).not.toContain('data-testid="results-loot"');
    const empty = buildLootView(
      withLoot({ items: [], emberShards: 0, aetherCores: 0, gold: 0, mendingSigils: 0 }),
    )!;
    expect(empty).toMatchObject({ gold: "0", items: [], materials: null, any: false });
  });

  it("R-24.7, 08 §12: the panel draws each item with its rarity colour key and its rarity word", () => {
    const out = html({ loot: LEDGER });
    expect(out).toContain('data-testid="results-loot"');
    expect(out).toContain('data-testid="results-loot-gold"');
    expect(out).toContain("1,234");
    expect(out).toContain('data-rarity="rare"');
    expect(out).toContain(">Rare<");
    expect(out).toContain('data-rarity="ultimate"');
    expect(out).toContain(">Ultimate<");
    expect(out).toContain("12 Ember Shards, 2 Aether Cores");
  });

  it("R-23.14: zh-Hant-TW names items and rarities in Chinese", () => {
    const out = html({ loot: LEDGER, locale: "zh-Hant-TW" });
    expect(out).toContain("風弦長弓");
    expect(out).toContain(">稀有<");
    expect(out).toContain("戰利品");
  });
});

describe("the settle's cap report (R-23.8, R-23.17)", () => {
  const SETTLE: ResultsLootSettle = {
    goldDiscarded: 500,
    materialsDiscarded: { ember_shard: 30, aether_core: 0 },
    salvaged: [
      {
        item: { baseId: "wildgrip_gloves", rarity: "common" },
        refund: { ember_shard: 2, aether_core: 0, gold: 0 },
      },
      {
        item: { baseId: "ironroot_sword_shield", rarity: "rare" },
        refund: { ember_shard: 5, aether_core: 1, gold: 12 },
      },
    ],
  };

  it("R-23.17: gold discarded at the cap is named", () => {
    const rows = buildLootSettleLines(SETTLE);
    expect(rows[0]!.value).toBe("Gold discarded at the cap: 500");
  });

  it("R-23.8: materials discarded and each overflow salvage read 'Inventory full — salvaged … into …'", () => {
    const rows = buildLootSettleLines(SETTLE).map((r) => r.value);
    expect(rows).toContain("30 Ember Shards discarded at the cap");
    expect(rows).toContain("Inventory full — salvaged Wildgrip Gloves into 2 Ember Shards");
    expect(rows).toContain(
      "Inventory full — salvaged Ironroot Sword & Shield into 5 Ember Shards, 1 Aether Cores, 12 Gold",
    );
    expect(rows).toHaveLength(4);
  });

  it("R-23.37: the seals a settle paid lead the lines, in both locales, and none are listed at zero", () => {
    const paid = { ...SETTLE, seals: { warden: 3, hardened: 1 } };
    expect(buildLootSettleLines(paid)[0]).toMatchObject({
      id: "loot-seals",
      value: "Seals earned: 3 Warden Seals, 1 Hardened Seals",
    });
    expect(buildLootSettleLines(paid, "zh-Hant-TW")[0]!.value).toBe("獲得印記：3 守衛印, 1 墨鐵印");
    const wardenOnly = { ...SETTLE, seals: { warden: 2, hardened: 0 } };
    expect(buildLootSettleLines(wardenOnly)[0]!.value).toBe("Seals earned: 2 Warden Seals");
    const none = buildLootSettleLines({ ...SETTLE, seals: { warden: 0, hardened: 0 } });
    expect(none.map((r) => r.id)).not.toContain("loot-seals");
  });

  it("R-23.41: the glyphs a settle paid follow the seals, with the ink the full pouch returned", () => {
    const paid = { ...SETTLE, glyphs: { found: 2, dissolvedInk: 4 } };
    const rows = buildLootSettleLines(paid);
    expect(rows.slice(0, 2).map((r) => [r.id, r.value])).toEqual([
      ["loot-glyphs", "Glyphs found: 2"],
      ["loot-glyph-ink", "Loose glyphs full: dissolved into 4 Ink"],
    ]);
    expect(buildLootSettleLines(paid, "zh-Hant-TW")[0]!.value).toBe("獲得印文：2");
    const none = buildLootSettleLines({ ...SETTLE, glyphs: { found: 0, dissolvedInk: 0 } });
    expect(none.map((r) => r.id)).not.toContain("loot-glyphs");
  });

  it("R-23.43: the weapon's mastery follows, naming the signature glyph a new rank paid", () => {
    const count = buildLootSettleLines({
      ...SETTLE,
      mastery: { baseId: "windthread_longbow", victories: 6, rankReached: null },
    });
    expect(count.find((r) => r.id === "loot-mastery")!.value).toBe(
      "Windthread Longbow mastery: 6 victories",
    );
    const rank = buildLootSettleLines({
      ...SETTLE,
      mastery: { baseId: "windthread_longbow", victories: 5, rankReached: 1 },
    });
    expect(rank.find((r) => r.id === "loot-mastery")!.value).toBe(
      "Windthread Longbow mastery rank 1: a Lv 1 Gale Volley glyph",
    );
    expect(buildLootSettleLines({ ...SETTLE }).map((r) => r.id)).not.toContain("loot-mastery");
  });

  it("R-23.8: nothing to report gives no lines, and the screen lists the lines once the loot is banked", () => {
    expect(
      buildLootSettleLines({
        salvaged: [],
        goldDiscarded: 0,
        materialsDiscarded: { ember_shard: 0, aether_core: 0 },
      }),
    ).toEqual([]);
    const banked = html({
      loot: LEDGER,
      persistence: { guest: true, saving: false, kept: true, loot: SETTLE },
    });
    expect(banked).toContain("Inventory full — salvaged Wildgrip Gloves into 2 Ember Shards");
    expect(banked).toContain("Gold discarded at the cap: 500");
    expect(html({ loot: LEDGER, persistence: GUEST })).not.toContain("Inventory full");
  });

  it("R-23.8: zh-Hant-TW words the salvage line in Chinese", () => {
    const rows = buildLootSettleLines(SETTLE, "zh-Hant-TW").map((r) => r.value);
    expect(rows).toContain("背包已滿 — 已將野握手套分解為 2 燼晶碎片");
  });
});

describe("no unbanked notice (the run saves itself)", () => {
  it("the loot panel never carries an unbanked notice, kept or not", () => {
    expect(html({ loot: LEDGER, persistence: GUEST })).not.toContain("results-loot-unbanked");
    expect(html({ loot: LEDGER, persistence: { ...GUEST, kept: true } })).not.toContain(
      "results-loot-unbanked",
    );
  });
});
