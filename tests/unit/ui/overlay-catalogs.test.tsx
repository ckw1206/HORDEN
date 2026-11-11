/**
 * The overlay catalogs (UI v2 F9, `11.3`): every English key has a zh-Hant-TW draft, every
 * placeholder survives translation, and the views render the active locale.
 */
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { missingKeys, type Catalog } from "@/ui/root/kit";
import {
  buildLevelUpView,
  buildResultsView,
  createResultsActions,
  fill,
  OVERLAY_CATALOG,
  RESULTS_CATALOG,
  ResultsScreenView,
} from "@/ui/overlays";
import { buildPauseView, PAUSE_CATALOG } from "@/ui/overlays/pause";
import { choice, fakeBridge, fixtureCopy, plain, projection, summary } from "./fixtures";

const placeholders = (text: string): string[] =>
  [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();

describe.each([
  ["overlay", OVERLAY_CATALOG],
  ["pause", PAUSE_CATALOG],
  ["results", RESULTS_CATALOG],
] as const)("%s catalog", (_name, catalog) => {
  const c = catalog as Catalog<string>;
  it("has a zh-Hant-TW draft for every key", () => {
    expect(missingKeys(c, "zh-Hant-TW")).toEqual([]);
  });
  it("keeps every placeholder in the translation", () => {
    for (const [key, en] of Object.entries(c["en-US"])) {
      expect(placeholders(c["zh-Hant-TW"][key] ?? ""), key).toEqual(placeholders(en));
    }
  });
});

describe("fill", () => {
  it("replaces known placeholders and leaves unknown ones visible", () => {
    expect(fill("Lv {current} → {next}", { current: 3, next: 4 })).toBe("Lv 3 → 4");
    expect(fill("{a} {b}", { a: "x" })).toBe("x {b}");
  });
});

describe("views render the active locale", () => {
  it("level-up: heading, disabled labels and rarity word in zh-Hant-TW", () => {
    const v = buildLevelUpView(choice(), fixtureCopy, undefined, "zh-Hant-TW");
    expect(v.heading).toBe("升級 4");
    expect(v.rerollLabel).toBe("沒有重抽次數");
    expect(v.banishLabel).toBe("沒有移除次數");
    expect(v.cards[0]?.rarityLabel).toBe("普通");
    expect(buildLevelUpView(choice(), fixtureCopy).cards[0]?.rarityLabel).toBe("Common");
  });
  it("pause: tab strings and active count", () => {
    const v = buildPauseView(projection(), undefined, undefined, "zh-Hant-TW");
    expect(v.strings.tabBuild).toBe("配置");
    expect(v.activeCount).toBe("主動 · 0 / 4");
  });
  it("results: headline, Camp and lang attribute", () => {
    const view = buildResultsView(summary, [], undefined, "zh-Hant-TW");
    expect(view.headline).toBe("落敗");
    const html = plain(
      renderToString(
        <ResultsScreenView view={view} actions={createResultsActions(fakeBridge())} />,
      ),
    );
    expect(html).toContain('lang="zh-Hant-TW"');
    expect(html).toContain("營地");
    expect(html).not.toContain("Camp");
  });
});
