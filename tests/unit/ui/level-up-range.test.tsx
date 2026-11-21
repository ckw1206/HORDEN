/**
 * `R-20.13`, `08` §7.1 — a level-up card shows the range the projection resolved for its
 * ability ("Range 14 m" / 「射程 14 公尺」), and no line for a candidate with no range.
 */
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RunUiRoot } from "@/ui/root";
import { createRunUiStore } from "@/ui/store";
import { buildLevelUpView } from "@/ui/overlays";
import { fakeBridge, fixtureCopy, levelUpProjection, plain } from "./fixtures";

const html = (rangesM: number[]) =>
  plain(
    renderToString(
      <RunUiRoot
        store={createRunUiStore({ projection: levelUpProjection({ rangesM }) })}
        bridge={fakeBridge()}
        resolveCopy={fixtureCopy}
      />,
    ),
  );

describe("level-up card range (R-20.13)", () => {
  it("R-20.13: a card with a range shows it, a card with NaN shows none", () => {
    const out = html([14, Number.NaN, 16]);
    expect(out).toContain('data-testid="level-up-range-0">Range 14 m</span>');
    expect(out).not.toContain('data-testid="level-up-range-1"');
    expect(out).toContain('data-testid="level-up-range-2">Range 16 m</span>');
  });

  it("R-20.13: the line reads 射程 in zh-Hant", () => {
    const choice = levelUpProjection({ rangesM: [14, Number.NaN, 16] }).choice!;
    const view = buildLevelUpView(choice, fixtureCopy, undefined, "zh-Hant-TW");
    expect(view.cards.map((c) => c.rangeLine)).toEqual(["射程 14 公尺", null, "射程 16 公尺"]);
  });

  it("R-20.13: a projection without ranges shows no range line", () => {
    const choice = levelUpProjection().choice!;
    expect(buildLevelUpView(choice, fixtureCopy).cards.every((c) => c.rangeLine === null)).toBe(
      true,
    );
  });
});
