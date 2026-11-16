/**
 * `08` §16.4: the dash pips show the class's dash-style icon (H14). Each style has its own
 * icon, an absent or unknown style draws none, and the pips are unchanged.
 */
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DashPipsView } from "@/ui/hud";

const DASH = { charges: 2, chargesMax: 3, rechargeLeft: 1, rechargeMax: 2 };
const iconPath = (style?: string): string | null => {
  const html = renderToString(
    style === undefined ? (
      <DashPipsView dash={DASH} />
    ) : (
      <DashPipsView dash={DASH} dashStyle={style} />
    ),
  );
  return /data-testid="hud-dash-icon"[^>]*>.*?<path d="([^"]+)"/.exec(html)?.[1] ?? null;
};

describe("H14 dash-style icon", () => {
  it("each dash style draws a different icon", () => {
    const paths = ["dash", "blink", "leap"].map(iconPath);
    expect(paths.every((p) => p !== null)).toBe(true);
    expect(new Set(paths).size).toBe(3);
  });

  it("no style, or an unknown one, draws no icon; the pips still render", () => {
    expect(iconPath()).toBeNull();
    expect(iconPath("not_a_style")).toBeNull();
    const html = renderToString(<DashPipsView dash={DASH} />);
    expect(html).toContain('data-testid="hud-dash-pip-3"');
  });
});
