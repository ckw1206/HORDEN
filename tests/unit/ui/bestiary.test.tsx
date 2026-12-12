import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BESTIARY_ENTRIES } from "@/core/contracts";
import { BestiaryView } from "@/ui/hub/bestiary/bestiary";
import { BESTIARY_CATALOG } from "@/ui/hub/bestiary/bestiary-strings";
import { buildBestiary, discoveredCount } from "@/ui/hub/bestiary/bestiary-view";

// Rules protected: D-667 (an unseen entry shows no name or stats; a seen one shows its name,
// blurb and base stats read from content; both locales carry every entry).

describe("Bestiary view", () => {
  it("hides an entry that was not met and shows one that was", () => {
    const entries = buildBestiary(["basic_crawler"], "en-US");
    const crawler = entries.find((entry) => entry.id === "basic_crawler")!;
    const skitter = entries.find((entry) => entry.id === "fast_skitter")!;
    expect(crawler.seen).toBe(true);
    expect(crawler.name).toBe("Gloomimp");
    expect(crawler.stats.map((stat) => stat.id)).toEqual(["health", "damage", "speed"]);
    expect(skitter.seen).toBe(false);
    expect(skitter.name).toBe("???");
    expect(skitter.stats).toEqual([]);
  });

  it("counts only ids the codex knows", () => {
    expect(discoveredCount(["basic_crawler", "not_an_entry"])).toBe(1);
  });

  it("has a name and a blurb in both locales for every entry", () => {
    for (const entry of BESTIARY_ENTRIES) {
      for (const key of [`name_${entry.id}`, `blurb_${entry.id}`] as const) {
        expect(BESTIARY_CATALOG["en-US"], key).toHaveProperty(key);
        expect(BESTIARY_CATALOG["zh-Hant-TW"], key).toHaveProperty(key);
      }
    }
  });

  it("renders the progress line, a card per entry and the picked entry's details", () => {
    const html = renderToString(
      <BestiaryView
        seen={["guardian_rootbeast"]}
        pickedId="guardian_rootbeast"
        onPick={() => {}}
      />,
    );
    expect(html).toContain("1 / 10 discovered");
    for (const entry of BESTIARY_ENTRIES)
      expect(html).toContain(`data-testid="bestiary-${entry.id}"`);
    expect(html).toContain('data-entry="guardian_rootbeast"');
    expect(html).toContain("Rootbeast");
  });

  it("speaks Traditional Chinese", () => {
    const html = renderToString(
      <BestiaryView seen={[]} pickedId="" onPick={() => {}} locale="zh-Hant-TW" />,
    );
    expect(html).toContain("怪物圖鑑");
    expect(html).toContain("已發現 0 / 10");
  });
});
