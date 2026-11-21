/**
 * `R-20.13`, `08` §5.1 — the camp creature panel shows the played class's attack range as one
 * line, read from the class record, in English and Traditional Chinese.
 */

import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CHARACTER_DEFS } from "@/content/creatures";
import { buildCreatureCards, CreatureDetails, hubStrings } from "@/ui/hub";
import { plain } from "../fixtures";

const EXPECTED: Readonly<Record<string, { en: string; zh: string }>> = {
  aquafin: { en: "Attack range 18 m", zh: "射程 18 公尺" },
  emberling: { en: "Attack range 16 m", zh: "射程 16 公尺" },
  thornback: { en: "Attack range 14 m", zh: "射程 14 公尺" },
};

describe("camp attack range (R-20.13)", () => {
  it.each([
    ["en-US", "en"],
    ["zh-Hant-TW", "zh"],
  ] as const)("%s: each creature's panel shows its class's attack range", (locale, key) => {
    const cards = buildCreatureCards(CHARACTER_DEFS, [], undefined, locale);
    const strings = hubStrings(locale);
    for (const card of cards) {
      const html = plain(renderToString(<CreatureDetails card={card} strings={strings} />));
      expect(html).toContain(`data-testid="detail-attack-range">${EXPECTED[card.id]![key]}</p>`);
    }
  });

  it("a creature whose class has no record shows no range line", () => {
    const orphan = { ...CHARACTER_DEFS[0]!, classId: "nobody" as never };
    const [card] = buildCreatureCards([orphan], []);
    expect(card!.attackRangeM).toBeNull();
    const html = renderToString(<CreatureDetails card={card!} strings={hubStrings("en-US")} />);
    expect(html).not.toContain("detail-attack-range");
  });
});
