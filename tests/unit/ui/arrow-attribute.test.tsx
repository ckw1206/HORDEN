/**
 * `R-21.14` in the UI: an arrow attribute card reads "Arrow attribute" (no level) and names the
 * attribute it replaces; the HUD shows the active attribute as its own badge beside the skill
 * slots, and nothing while none is active. Both locales.
 */
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { UpgradeDefId } from "@/core/ids";
import { buildArrowAttributeView } from "@/ui/hud";
import { buildLevelUpView, contentUpgradeCopy } from "@/ui/overlays";
import { RunUiRoot } from "@/ui/root";
import { createRunUiStore } from "@/ui/store";
import { fakeBridge, plain, projection } from "./fixtures";

const choice = {
  source: "level" as const,
  level: 4,
  candidates: [
    { upgradeDefId: "up_arrow_poison" as UpgradeDefId, rarity: "Rare" as const, drawnIndex: 0 },
  ],
  rerolls: 0,
  banishes: 0,
};

describe("R-21.14 the attribute card", () => {
  it("R-21.14: reads Arrow attribute with no compare row while no attribute is active", () => {
    const card = buildLevelUpView(choice, contentUpgradeCopy).cards[0]!;
    expect(card.name).toBe("Blightfletch Arrow");
    expect(card.levelLine).toBe("Arrow attribute");
    expect(card.compare).toBeNull();
    expect(card.needsReplace).toBe(false);
  });

  it("R-21.14: names the active attribute it replaces, in both locales", () => {
    const build = { activeAbilities: [], picks: [], arrowAttribute: "fire" };
    const en = buildLevelUpView(choice, contentUpgradeCopy, build).cards[0]!;
    expect(en.compare).toEqual({ now: null, next: "Replaces Cinderfletch Arrow" });
    const zh = buildLevelUpView(choice, contentUpgradeCopy, build, "zh-Hant-TW").cards[0]!;
    expect(zh.levelLine).toBe("箭矢屬性");
    expect(zh.compare).toEqual({ now: null, next: "取代 燼羽箭" });
  });
});

describe("R-21.14 the HUD attribute badge", () => {
  const html = (arrowAttribute?: string) =>
    plain(
      renderToString(
        <RunUiRoot
          store={createRunUiStore({
            projection: projection(arrowAttribute === undefined ? {} : { arrowAttribute }),
          })}
          bridge={fakeBridge()}
        />,
      ),
    );

  it("R-21.14: draws the active attribute's badge with its name", () => {
    const out = html("lightning");
    expect(out).toContain('data-testid="hud-arrow-attribute"');
    expect(out).toContain('data-attribute-id="lightning"');
    expect(out).toContain('aria-label="Arrow attribute: Stormfletch Arrow"');
  });

  it("R-21.14: draws no badge while no attribute is active", () => {
    expect(html()).not.toContain("hud-arrow-attribute");
  });

  it("R-21.14: the badge view names the attribute in zh-Hant and ignores an unknown id", () => {
    expect(buildArrowAttributeView("ice", "zh-Hant-TW")).toEqual({
      attributeId: "ice",
      name: "霜凝箭",
      iconId: "ico_rime_arrow",
    });
    expect(buildArrowAttributeView("acid")).toBeNull();
    expect(buildArrowAttributeView(null)).toBeNull();
  });
});
