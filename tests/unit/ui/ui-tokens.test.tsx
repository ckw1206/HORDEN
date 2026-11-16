/**
 * The run UI's stylesheet takes its colours from the palette (`09` §10.8: hex lives only in
 * `render/models/palette`), and the event banner sits in the flow under the XP panel (`08` §6.5).
 */
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PALETTE_HEX } from "@/render/models";
import { RUN_UI_CSS } from "@/ui/root";
import { UI_COLOR_TOKENS, buildUiCustomProperties } from "@/ui/root/ui-tokens";
import { createRunUiStore } from "@/ui/store";
import { RunUiRoot } from "@/ui/root";
import type { UiProjection } from "@/core/contracts";
import { fakeBridge, plain, projection } from "./fixtures";

describe("run UI colour tokens — 09 §10.8", () => {
  it("defines every UI custom property from its palette token", () => {
    const declarations = buildUiCustomProperties();
    for (const [name, token] of Object.entries(UI_COLOR_TOKENS)) {
      expect(declarations).toContain(`--hz-${name}:${PALETTE_HEX[token]}`);
      expect(RUN_UI_CSS).toContain(`--hz-${name}:${PALETTE_HEX[token]}`);
    }
  });

  it("R-24.7: the gold and rarity properties are the rule's tokens: gold.medium and drop.common … drop.ultimate", () => {
    const css = buildUiCustomProperties();
    expect(css).toContain("--hz-coin:#ffc83d");
    expect(css).toContain("--hz-rarity-common:#e8e4da");
    expect(css).toContain("--hz-rarity-rare:#4da3ff");
    expect(css).toContain("--hz-rarity-epic:#b45cff");
    expect(css).toContain("--hz-rarity-ultimate:#ffb21e");
  });

  it("carries no hex colour literal outside the generated properties", () => {
    const withoutProperties = RUN_UI_CSS.replace(buildUiCustomProperties(), "");
    expect(withoutProperties).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    // The generated properties hold palette hexes only.
    const palette = new Set(Object.values(PALETTE_HEX));
    for (const hex of buildUiCustomProperties().match(/#[0-9a-fA-F]{3,8}\b/g) ?? []) {
      expect(palette.has(hex), hex).toBe(true);
    }
  });
});

describe("event banner layout — 08 §6.5", () => {
  const banner = projection({
    round: { index: 1, event: { id: "dawn_blessing", remainingS: 24.5, durationS: 25 } },
    boss: {
      handle: 1 as unknown as NonNullable<UiProjection["boss"]>["handle"],
      phase: 1,
      hp: 50,
      hpMax: 100,
      displayName: "",
      enraged: false,
    },
  });

  it("renders the banner after the boss bar inside the same top-centre stack (UI v2 §5.4)", () => {
    const store = createRunUiStore({ projection: banner });
    const html = plain(renderToString(<RunUiRoot store={store} bridge={fakeBridge()} />));
    const stack = html.indexOf('class="hz-hud-top-centre"');
    const boss = html.indexOf('data-testid="hud-boss"');
    const bannerAt = html.indexOf('data-testid="event-banner"');
    const dock = html.indexOf('data-testid="hud-dock"');
    expect(stack).toBeGreaterThanOrEqual(0);
    expect(boss).toBeGreaterThan(stack);
    expect(bannerAt).toBeGreaterThan(boss);
    expect(dock).toBeGreaterThan(bannerAt);
  });

  it("positions the banner in flow, not absolutely over the XP panel", () => {
    const rule = RUN_UI_CSS.split("\n").find((line) => line.startsWith(".hz-event-banner{"));
    expect(rule).toBeDefined();
    expect(rule).not.toMatch(/position:\s*absolute/);
    const stack = RUN_UI_CSS.split("\n").find((line) => line.startsWith(".hz-hud-top-centre{"));
    expect(stack).toMatch(/flex-direction:column/);
  });
});
