/**
 * The HUD's run-gold counter and loot toast (`08` §6.2, §9.3, §16.4). Rules: R-23.14 (the run
 * loot ledger the projection mirrors), R-23.12 (loot pickups and their events), R-23.17 (gold
 * is a counter, not a toast), R-23.19 (a merged gold pickup grows in place), R-24.7 (rarity
 * colour) and `08` §12 (the rarity is also a word).
 */
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { GameEvent } from "@/core/events";
import {
  buildHudView,
  HudBars,
  HudEnvContext,
  hudStrings,
  hudViewFromFields,
  HUD_STRINGS,
  LootToastsView,
  lootToastText,
  LOOT_TOASTS_SHOWN,
} from "@/ui/hud";
import { RunUiRoot } from "@/ui/root";
import {
  createRunTally,
  createRunUiStore,
  LOOT_FEED_MAX,
  selectHudView,
  type LootFeedEntry,
} from "@/ui/store";
import { fakeBridge, plain, projection } from "./fixtures";

const fields = (over: Partial<Parameters<typeof hudViewFromFields>[0]> = {}) => ({
  hp: 80,
  hpMax: 100,
  shield: 0,
  level: 3,
  xp: 40,
  xpToNext: 100,
  runTimeS: 75,
  essenceRunTotal: 0,
  goldRunTotal: 0,
  ...over,
});

function render(store: ReturnType<typeof createRunUiStore>): string {
  return plain(renderToString(<RunUiRoot store={store} bridge={fakeBridge()} />));
}

function dropped(
  lootIndex: number,
  lootKind: GameEvent<"LootDropped">["lootKind"],
  rarity: GameEvent<"LootDropped">["rarity"],
  amount = 1,
): GameEvent<"LootDropped"> {
  return { kind: "LootDropped", tick: 1, lootIndex, lootKind, rarity, amount, x: 0, z: 0 };
}
const collected = (lootIndex: number): GameEvent<"LootCollected"> => ({
  kind: "LootCollected",
  tick: 2,
  lootIndex,
});
const round = (roundIndex: number): GameEvent<"RoundStarted"> => ({
  kind: "RoundStarted",
  tick: 1,
  roundIndex,
});

describe("run-gold counter (R-23.14, 08 §16.4)", () => {
  it("R-23.14: selectHudView carries the projection's gold and the counter is its own element beside Essence", () => {
    const store = createRunUiStore({ projection: projection({ goldRunTotal: 340 }) });
    expect(selectHudView(store.getState())?.goldRunTotal).toBe(340);
    const html = render(store);
    expect(html).toMatch(
      /data-testid="hud-essence".*data-testid="hud-gold"[^>]*>.*Gold<\/span> 340</,
    );
    // Not folded into the dash pips (H14) or the Essence figure.
    expect(html).not.toMatch(/data-testid="hud-essence"[^>]*>[^<]*<span[^>]*>Essence<\/span> 340/);
  });

  it("R-23.14: reads 0 at run start and ticks up with the projection", () => {
    expect(render(createRunUiStore({ projection: projection() }))).toMatch(
      /data-testid="hud-gold"[^>]*>.*Gold<\/span> 0</,
    );
    const view = buildHudView(fields({ goldRunTotal: 125 }), HUD_STRINGS.xpMax);
    expect(view.goldText).toBe("125");
    const html = plain(renderToString(<HudBars view={view} />));
    expect(html).toMatch(/data-testid="hud-gold"[^>]*>.*Gold<\/span> 125</);
  });

  it("R-23.17: the label follows the locale", () => {
    const html = plain(
      renderToString(
        <HudEnvContext.Provider value={{ locale: "zh-Hant-TW", strings: hudStrings("zh-Hant-TW") }}>
          <HudBars view={buildHudView(fields({ goldRunTotal: 5 }), HUD_STRINGS.xpMax)} />
        </HudEnvContext.Provider>,
      ),
    );
    expect(html).toMatch(/data-testid="hud-gold"[^>]*>.*金幣<\/span> 5</);
  });
});

describe("loot feed (R-23.12, 08 §16.4)", () => {
  it("R-23.12: a gear pickup becomes one entry once the player collects it, with the dropped rarity", () => {
    const t = createRunTally();
    t.ingest(dropped(3, "gear", "epic"));
    expect(t.snapshot().lootFeed).toEqual([]);
    t.ingest(collected(3));
    expect(t.snapshot().lootFeed).toEqual([
      { seq: 1, lootKind: "gear", rarity: "epic", amount: 1, round: 0 },
    ]);
    // The index is spent: a second collect of it names nothing.
    t.ingest(collected(3));
    expect(t.snapshot().lootFeed).toHaveLength(1);
  });

  it("R-23.17: gold feeds the counter only; a collected gold pickup adds no toast", () => {
    const t = createRunTally();
    t.ingest(dropped(1, "gold", null, 12));
    t.ingest({ kind: "GoldMerged", tick: 1, lootIndex: 1, amount: 8 });
    t.ingest(collected(1));
    expect(t.snapshot().lootFeed).toEqual([]);
  });

  it("R-23.12: materials of a kind collapse into one entry per round and grow in place", () => {
    const t = createRunTally();
    t.ingest(round(1));
    t.ingest(dropped(1, "ember_shard", null, 3));
    t.ingest(dropped(2, "ember_shard", null, 4));
    t.ingest(dropped(3, "aether_core", null, 1));
    t.ingest(collected(1));
    t.ingest(collected(2));
    t.ingest(collected(3));
    const feed = t.snapshot().lootFeed;
    expect(feed.map((e) => [e.lootKind, e.amount])).toEqual([
      ["ember_shard", 7],
      ["aether_core", 1],
    ]);
    // A grown entry carries a fresh seq so its toast restarts.
    expect(feed[0]!.seq).toBeGreaterThan(1);
    t.ingest(round(2));
    t.ingest(dropped(4, "ember_shard", null, 2));
    t.ingest(collected(4));
    expect(
      t
        .snapshot()
        .lootFeed.filter((e) => e.lootKind === "ember_shard")
        .map((e) => e.amount),
    ).toEqual([7, 2]);
  });

  it("R-23.12: keeps the newest LOOT_FEED_MAX entries and clears on reset", () => {
    const t = createRunTally();
    for (let i = 0; i < LOOT_FEED_MAX + 3; i += 1) {
      t.ingest(dropped(i, "gear", "common"));
      t.ingest(collected(i));
    }
    const feed = t.snapshot().lootFeed;
    expect(feed).toHaveLength(LOOT_FEED_MAX);
    expect(feed[feed.length - 1]!.seq).toBe(LOOT_FEED_MAX + 3);
    t.reset(7 as never, 1);
    expect(t.snapshot().lootFeed).toEqual([]);
  });
});

describe("loot toast (R-24.7, 08 §12, §16.4)", () => {
  const gear = (rarity: NonNullable<LootFeedEntry["rarity"]>, seq: number): LootFeedEntry => ({
    seq,
    lootKind: "gear",
    rarity,
    amount: 1,
    round: 1,
  });

  it("R-24.7: each toast carries the rarity colour key and the rarity as a word", () => {
    const html = plain(
      renderToString(<LootToastsView entries={[gear("rare", 1), gear("ultimate", 2)]} />),
    );
    expect(html).toContain('data-rarity="rare"');
    expect(html).toContain("Rare gear");
    expect(html).toContain('data-rarity="ultimate"');
    expect(html).toContain("Ultimate gear");
    expect(html).toContain('role="status"');
  });

  it("R-23.12: a material reads '+n Ember Shards', in both locales", () => {
    const shard: LootFeedEntry = {
      seq: 1,
      lootKind: "ember_shard",
      rarity: null,
      amount: 7,
      round: 1,
    };
    const core: LootFeedEntry = {
      seq: 2,
      lootKind: "aether_core",
      rarity: null,
      amount: 2,
      round: 1,
    };
    expect(lootToastText(shard, HUD_STRINGS, "en-US")).toBe("+7 Ember Shards");
    expect(lootToastText(core, HUD_STRINGS, "en-US")).toBe("+2 Aether Cores");
    expect(lootToastText(shard, HUD_STRINGS, "zh-Hant-TW")).toBe("+7 燼晶碎片");
  });

  it("R-23.29, R-23.31: a Lodestone and a Mending Sigil each name themselves", () => {
    const one = (lootKind: LootFeedEntry["lootKind"]): LootFeedEntry => ({
      seq: 1,
      lootKind,
      rarity: null,
      amount: 1,
      round: 1,
    });
    expect(lootToastText(one("lodestone"), HUD_STRINGS, "en-US")).toBe("+1 Lodestone");
    expect(lootToastText(one("mending_sigil"), HUD_STRINGS, "en-US")).toBe("+1 Mending Sigils");
    expect(lootToastText(one("mending_sigil"), HUD_STRINGS, "zh-Hant-TW")).toBe("+1 修復印記");
  });

  it("08 §16.4: shows at most LOOT_TOASTS_SHOWN toasts, newest last", () => {
    const entries = Array.from({ length: LOOT_TOASTS_SHOWN + 2 }, (_, i) => gear("common", i + 1));
    const html = plain(renderToString(<LootToastsView entries={entries} />));
    expect(html.match(/data-testid="hud-loot-toast"/g)).toHaveLength(LOOT_TOASTS_SHOWN);
  });

  it("08 §16.4: the connected HUD draws the feed from the store's tally and nothing without one", () => {
    const empty = render(createRunUiStore({ projection: projection() }));
    expect(empty).not.toContain("hud-loot-toasts");
    const t = createRunTally();
    t.ingest(dropped(1, "gear", "epic"));
    t.ingest(collected(1));
    const html = render(createRunUiStore({ projection: projection(), tally: t.snapshot() }));
    expect(html).toContain("Epic gear");
  });
});
