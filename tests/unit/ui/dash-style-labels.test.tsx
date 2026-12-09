/**
 * The dash input's words follow the class's dash style (`R-21.2`, `R-21.3`, D-567): the HUD
 * dash pips (H14) and the hub detail tile's value read Dash, Blink or Leap (衝刺, 閃現, 躍擊)
 * under the class-neutral tile label Movement (位移).
 */

import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CHARACTER_DEFS } from "@/content/creatures";
import { buildCreatureCards, CreatureDetails, hubStrings } from "@/ui/hub";
import { FlashSlotView, HudEnvContext, hudStrings } from "@/ui/hud";
import { plain } from "./fixtures";

const DASH = { charges: 1, chargesMax: 1, rechargeLeft: 0, rechargeMax: 2 };

const WORDS = {
  "en-US": { dash: "Dash", blink: "Blink", leap: "Leap" },
  "zh-Hant-TW": { dash: "衝刺", blink: "閃現", leap: "躍擊" },
} as const;

const STYLE_OF_CLASS = { archer: "dash", mage: "blink", warrior: "leap" } as const;

const TILE_LABEL = { "en-US": "Movement", "zh-Hant-TW": "位移" } as const;

function pipsLabel(locale: keyof typeof WORDS, style?: string): string {
  const html = renderToString(
    <HudEnvContext.Provider value={{ locale, strings: hudStrings(locale) }}>
      {style === undefined ? (
        <FlashSlotView dash={DASH} />
      ) : (
        <FlashSlotView dash={DASH} dashStyle={style} />
      )}
    </HudEnvContext.Provider>,
  );
  return /aria-label="([^"]+) \d+ \/ \d+" data-testid="hud-dash"/.exec(html)?.[1] ?? "";
}

describe("H14: the Flash slot is named for the class's dash style", () => {
  it.each(Object.keys(WORDS) as (keyof typeof WORDS)[])(
    "%s: Dash, Blink and Leap; no style or an unknown one reads Dash",
    (locale) => {
      const words = WORDS[locale];
      expect(pipsLabel(locale, "dash")).toBe(words.dash);
      expect(pipsLabel(locale, "blink")).toBe(words.blink);
      expect(pipsLabel(locale, "leap")).toBe(words.leap);
      expect(pipsLabel(locale)).toBe(words.dash);
      expect(pipsLabel(locale, "not_a_style")).toBe(words.dash);
    },
  );

  it("the Mage's pips read Blink in the aria label too", () => {
    const html = renderToString(<FlashSlotView dash={DASH} dashStyle="blink" />);
    expect(html).toContain('aria-label="Blink 1 / 1"');
  });
});

describe("hub detail tile: labelled Movement, valued with the class's dash style", () => {
  it.each(Object.keys(WORDS) as (keyof typeof WORDS)[])("%s", (locale) => {
    const cards = buildCreatureCards(CHARACTER_DEFS, [], undefined, locale);
    const strings = hubStrings(locale);
    let seen = 0;
    for (const creature of CHARACTER_DEFS) {
      const card = cards.find((c) => c.id === creature.id);
      const style = STYLE_OF_CLASS[creature.classId as keyof typeof STYLE_OF_CLASS];
      if (card === undefined || style === undefined) continue;
      const detail = plain(renderToString(<CreatureDetails card={card} strings={strings} />));
      const tile =
        /data-testid="detail-dash".*?<span class="hz-detail-label">([^<]*)<\/span><strong class="hz-ability-name">([^<]*)<\/strong>/.exec(
          detail,
        );
      expect(tile?.[1], creature.id).toBe(TILE_LABEL[locale]);
      expect(tile?.[2], creature.id).toBe(WORDS[locale][style]);
      seen += 1;
    }
    expect(seen).toBe(3);
  });
});
