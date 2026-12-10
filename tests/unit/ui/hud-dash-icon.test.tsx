/**
 * `08` §16.4: the dash pips show the class's dash-style icon (H14). Each style has its own
 * icon, an absent or unknown style draws none, and the pips are unchanged.
 */
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FlashSlotView } from "@/ui/hud";
import { RunUiRoot } from "@/ui/root";
import { createRunUiStore } from "@/ui/store";
import { fakeBridge, projection } from "./fixtures";

const DASH = { charges: 2, chargesMax: 3, rechargeLeft: 1, rechargeMax: 2 };
const iconPath = (style?: string): string | null => {
  const html = renderToString(
    style === undefined ? (
      <FlashSlotView dash={DASH} />
    ) : (
      <FlashSlotView dash={DASH} dashStyle={style} />
    ),
  );
  return /data-testid="hud-dash-icon"[^>]*>.*?<path d="([^"]+)"/.exec(html)?.[1] ?? null;
};

describe("H14 dash-style icon", () => {
  it("each dash style draws a different design-system icon card", () => {
    const srcs = ["blink", "dash", "leap"].map(
      (style) =>
        /<img[^>]*data-testid="hud-dash-icon"[^>]*src="([^"]+)"|<img[^>]*src="([^"]+)"[^>]*data-testid="hud-dash-icon"/
          .exec(renderToString(<FlashSlotView dash={DASH} dashStyle={style} />))
          ?.slice(1)
          .find((v) => v !== undefined) ?? null,
    );
    expect(srcs.every((p) => p !== null)).toBe(true);
    expect(new Set(srcs).size).toBe(3);
    expect(srcs[1]).toContain("archer-dash.svg");
    expect(srcs[2]).toContain("warrior-leap.svg");
  });

  it("the blink is the design system's full-colour Mage icon card, shown in the slot well", () => {
    const html = renderToString(<FlashSlotView dash={DASH} dashStyle="blink" />);
    expect(html).toMatch(/<img[^>]*src="[^"]*assets\/ui\/skills\/mage-blink\.svg"/);
    expect(html).toContain('data-icon="card"');
  });

  it("no style, or an unknown one, draws no icon; the pips still render", () => {
    expect(iconPath()).toBeNull();
    expect(iconPath("not_a_style")).toBeNull();
    const html = renderToString(<FlashSlotView dash={DASH} />);
    expect(html).toContain('data-testid="hud-dash-pip-3"');
  });
});

describe("08 §16.4: the run's dash style reaches the connected pips", () => {
  const html = (style: string | null): string => {
    const store = createRunUiStore({
      projection: projection({}),
      ...(style === null ? {} : { dashStyle: style }),
    });
    return renderToString(<RunUiRoot store={store} bridge={fakeBridge()} />);
  };

  it("draws the stored style's icon, none without one, and a reset clears it", () => {
    expect(html("blink")).toContain('data-dash-style="blink"');
    expect(html("leap")).toContain('data-dash-style="leap"');
    expect(html(null)).not.toContain("hud-dash-icon");
    const store = createRunUiStore();
    store.getState().setDashStyle("dash");
    store.getState().reset();
    expect(store.getState().dashStyle).toBeNull();
  });
});
