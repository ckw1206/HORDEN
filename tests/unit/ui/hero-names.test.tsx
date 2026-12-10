/**
 * Hero names (`R-20.1`, `08` §5.2): each class's hero name is the character's name on the hero
 * select (roster and detail) and on the results unlock card, in English and Traditional Chinese,
 * with the class kept as the role label. The names come from the class records.
 */

import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CLASS_DEFS } from "@/content/classes";
import type { ClassId } from "@/content/keys";
import { CHARACTER_DEFS } from "@/content/creatures";
import { buildCreatureCards, CreatureDetails, hubStrings, RosterStrip } from "@/ui/hub";
import { createResultsActions, ResultsScreenView } from "@/ui/overlays";
import { buildResultsView } from "@/ui/overlays/results/results-view";
import { fakeBridge, plain, summary } from "./fixtures";

const EXPECTED = [
  { classId: "warrior", en: "Bram", zh: "布蘭", enClass: "Warrior", zhClass: "戰士" },
  { classId: "archer", en: "Wren", zh: "芮恩", enClass: "Archer", zhClass: "弓箭手" },
  { classId: "mage", en: "Maren", zh: "瑪倫", enClass: "Mage", zhClass: "法師" },
] as const;

const LOCALES = [
  ["en-US", "en", "enClass"],
  ["zh-Hant-TW", "zh", "zhClass"],
] as const;

describe("hero names (R-20.1)", () => {
  it("each class record carries its hero name in both locales", () => {
    for (const row of EXPECTED) {
      const def = CLASS_DEFS.find((d) => d.id === row.classId);
      expect(def?.heroName).toBe(row.en);
      expect(def?.heroNameZhHant).toBe(row.zh);
    }
  });

  it.each(LOCALES)(
    "%s: the hero select renders the hero name with the class as its label",
    (locale, nameKey, classKey) => {
      const cards = buildCreatureCards(CHARACTER_DEFS, [], undefined, locale);
      const strings = hubStrings(locale);
      const roster = plain(
        renderToString(
          <RosterStrip
            cards={cards}
            selectedId={cards[0]?.id ?? ""}
            name="roster"
            prefix="roster"
            onSelect={() => undefined}
            strings={strings}
          />,
        ),
      );
      for (const creature of CHARACTER_DEFS) {
        const row = EXPECTED.find((r) => r.classId === creature.classId);
        const card = cards.find((c) => c.id === creature.id);
        expect(row, creature.id).toBeDefined();
        if (row === undefined || card === undefined) continue;
        const detail = plain(renderToString(<CreatureDetails card={card} strings={strings} />));
        expect(detail).toContain(`data-testid="detail-name">${row[nameKey]}</h2>`);
        expect(detail).toContain(`data-testid="detail-class-tag">${row[classKey]}</span>`);
        expect(roster).toContain(
          `<span class="hz-charcard-name hz-roster-name">${row[nameKey]}<small>${row[classKey]}</small></span>`,
        );
        expect(roster).toContain(row[classKey]);
      }
    },
  );

  it.each(LOCALES)(
    "%s: a results unlock card names the hero and its class",
    (locale, nameKey, classKey) => {
      const view = buildResultsView(
        { ...summary, unlocksEarned: ["thornback"] },
        [],
        undefined,
        locale,
      );
      const warrior = EXPECTED[0];
      expect(view.unlocks).toStrictEqual([
        { id: "thornback", name: warrior[nameKey], role: warrior[classKey] },
      ]);
    },
  );

  it.each(LOCALES)(
    "%s: the rendered results unlock card shows the hero name and the class as its role tag",
    (locale, nameKey, classKey) => {
      const view = buildResultsView(
        { ...summary, unlocksEarned: ["aquafin"] },
        [],
        undefined,
        locale,
      );
      const html = plain(
        renderToString(
          <ResultsScreenView view={view} actions={createResultsActions(fakeBridge())} />,
        ),
      );
      const archer = EXPECTED[1];
      expect(html).toContain(`<strong>${archer[nameKey]}</strong>`);
      expect(html).toMatch(
        new RegExp(`data-testid="results-unlock-role-aquafin"[^>]*>${archer[classKey]}</span>`),
      );
    },
  );

  it("a creature whose class has no record keeps its own name, in both locales", () => {
    const base = CHARACTER_DEFS[0]!;
    const orphan = { ...base, classId: "unrecorded" as ClassId };
    const [en] = buildCreatureCards([orphan], []);
    const [zh] = buildCreatureCards([orphan], [], undefined, "zh-Hant-TW");
    expect(en?.name).toBe(base.displayName);
    expect(zh?.name).toBe(base.nameZhHant);
    expect(en?.className).toBe("unrecorded");
  });
});
