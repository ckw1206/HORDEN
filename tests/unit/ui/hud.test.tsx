/**
 * HUD output against fixture projections (`08` §6.2 H1–H3, H8, §6.5, §10.7, §12.1). Rules:
 * R-1.15 (timer basis), R-9.5 (fill is xp / xpToNext), R-9.6 (MAX at the cap),
 * R-15.4 (the run's Essence figure, mirrored by the projection).
 */
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  buildHudView,
  ConnectedHud,
  fillPercent,
  formatRunTimer,
  formatWhole,
  HudBars,
  HUD_STRINGS,
  hudViewFromFields,
} from "@/ui/hud";
import { hudStrings } from "@/ui/hud";
import { createRunUiStore, type RunUiStore } from "@/ui/store";
import { RunUiRoot } from "@/ui/root";
import { fakeBridge, levelUpProjection, plain, projection } from "./fixtures";

const fields = (over: Partial<Parameters<typeof hudViewFromFields>[0]> = {}) => ({
  hp: 80,
  hpMax: 100,
  shield: 0,
  level: 3,
  xp: 40,
  xpToNext: 100,
  runTimeS: 75,
  essenceRunTotal: 0,
  goldRunTotal: 0,
  ...over,
});

describe("HUD formatting", () => {
  it("formats the run timer as mm:ss and lets minutes pass 59 (R-1.15)", () => {
    expect(formatRunTimer(0)).toBe("00:00");
    expect(formatRunTimer(75.9)).toBe("01:15");
    expect(formatRunTimer(3599)).toBe("59:59");
    expect(formatRunTimer(4503)).toBe("75:03");
    expect(formatRunTimer(-5)).toBe("00:00");
    expect(formatRunTimer(Number.NaN)).toBe("00:00");
  });

  it("fillPercent is value / max clamped to [0, 100] and 0 for a bad max", () => {
    expect(fillPercent(40, 100)).toBe(40);
    expect(fillPercent(150, 100)).toBe(100);
    expect(fillPercent(-3, 100)).toBe(0);
    expect(fillPercent(10, 0)).toBe(0);
  });

  it("formatWhole rounds up so a living player never reads 0 (08 §6.2 H1)", () => {
    expect(formatWhole(0.4)).toBe("1");
    expect(formatWhole(80)).toBe("80");
    expect(formatWhole(0)).toBe("0");
  });

  it("shows full + MAX at the level cap with no fill creep (08 §6.2 H2, R-9.6)", () => {
    const capped = buildHudView(fields({ xp: 12, xpToNext: 0 }), HUD_STRINGS.xpMax);
    expect(capped.xpMaxed).toBe(true);
    expect(capped.xpFillPct).toBe(100);
    expect(capped.xpText).toBe("MAX");
    const normal = buildHudView(fields({ xp: 25, xpToNext: 100 }), HUD_STRINGS.xpMax);
    expect(normal.xpMaxed).toBe(false);
    expect(normal.xpFillPct).toBe(25);
    expect(normal.xpText).toBe("25 / 100");
  });

  it("renders a shield segment only while shield is above zero (08 §6.2 H1)", () => {
    expect(buildHudView(fields({ shield: 0 }), "MAX").shieldText).toBeNull();
    const shielded = buildHudView(fields({ shield: 15 }), "MAX");
    expect(shielded.shieldText).toBe("+15");
    expect(shielded.shieldFillPct).toBe(15);
  });

  it("formats the run currency as a whole number, reading 0 when the run has banked nothing (08 §6.2 H8, R-15.4)", () => {
    expect(buildHudView(fields({ essenceRunTotal: 0 }), "MAX").essenceText).toBe("0");
    expect(buildHudView(fields({ essenceRunTotal: 31 }), "MAX").essenceText).toBe("31");
    // R-15.4: H8 shows the settled whole Essence, the amount the settle banks, not a ceiling.
    expect(buildHudView(fields({ essenceRunTotal: 742.5 }), "MAX").essenceText).toBe("742");
    expect(buildHudView(fields({ essenceRunTotal: 0.9999999999999999 }), "MAX").essenceText).toBe(
      "1",
    );
  });
});

describe("HudBars markup", () => {
  const html = plain(renderToString(<HudBars view={hudViewFromFields(fields({ shield: 10 }))} />));

  it("shows health, XP, level and timer as numerals as well as bars (08 §12.1)", () => {
    expect(html).toContain('data-testid="hud-hp-text">80 / 100');
    expect(html).toContain('data-testid="hud-xp-text">40 / 100');
    expect(html).toContain("01:15");
    expect(html).toMatch(/data-testid="hud-level"[^>]*>.*Lv.*3/);
    expect(html).toContain("Shield +10");
  });

  it("carries bar widths from the fill ratio", () => {
    expect(html).toContain("width:80%");
    expect(html).toContain("width:40%");
  });

  it("draws the run-currency row under the timer, reading 0 at run start (08 §6.2 H8, R-15.4)", () => {
    expect(html).toMatch(
      /data-testid="hud-timer".*data-testid="hud-essence"[^>]*>.*Essence<\/span> 0</,
    );
  });

  it("draws the run-currency row's mirrored figure once the run has banked Essence (08 §6.2 H8, R-15.4)", () => {
    const earned = plain(
      renderToString(<HudBars view={hudViewFromFields(fields({ essenceRunTotal: 27 }))} />),
    );
    expect(earned).toMatch(/data-testid="hud-essence"[^>]*>.*Essence<\/span> 27</);
  });

  it("contains nothing focusable (08 §10.7)", () => {
    expect(html).not.toMatch(/<button|<a |<input|tabindex/i);
  });
});

function render(store: RunUiStore): string {
  return plain(renderToString(<RunUiRoot store={store} bridge={fakeBridge()} />));
}

describe("the stress scene marker (D-557)", () => {
  const store = () => createRunUiStore({ projection: projection({}) });
  const withPersistence = (stressScene: boolean) =>
    plain(
      renderToString(
        <RunUiRoot
          store={store()}
          bridge={fakeBridge()}
          persistence={{
            guest: true,
            saving: false,
            kept: false,
            ...(stressScene ? { stressScene } : {}),
          }}
        />,
      ),
    );

  it("shows 'Stress scene: not saved' while the scene runs, and only then", () => {
    expect(withPersistence(true)).toContain("Stress scene: not saved");
    expect(withPersistence(true)).toContain('data-testid="hud-stress-scene"');
    expect(withPersistence(false)).not.toContain("hud-stress-scene");
    expect(render(store())).not.toContain("hud-stress-scene");
  });

  it("has a zh-Hant-TW string that differs from English", () => {
    expect(hudStrings("zh-Hant-TW").stressSceneMarker).not.toBe(
      hudStrings("en-US").stressSceneMarker,
    );
  });
});

describe("connected HUD", () => {
  it("draws from the store's projection", () => {
    const html = render(
      createRunUiStore({ projection: projection({ hp: 33, level: 12, runTimeS: 600 }) }),
    );
    expect(html).toContain('data-testid="hud"');
    expect(html).toContain("33 / 100");
    expect(html).toContain("10:00");
  });

  it("mirrors the projection's run Essence on the row (08 §6.2 H8, R-15.4)", () => {
    const start = render(createRunUiStore({ projection: projection() }));
    expect(start).toMatch(/data-testid="hud-essence"[^>]*>.*Essence<\/span> 0</);
    const earned = render(createRunUiStore({ projection: projection({ essenceRunTotal: 31 }) }));
    expect(earned).toMatch(/data-testid="hud-essence"[^>]*>.*Essence<\/span> 31</);
  });

  it("draws nothing before the first projection, in BOOTSTRAP, and on RUN_RESULTS", () => {
    expect(render(createRunUiStore())).not.toContain('data-testid="hud"');
    expect(
      render(createRunUiStore({ projection: projection({ phase: "BOOTSTRAP" }) })),
    ).not.toContain('data-testid="hud"');
    expect(
      render(createRunUiStore({ projection: projection({ phase: "RUN_RESULTS" }) })),
    ).not.toContain('data-testid="hud"');
  });

  it("stays behind the level-up overlay (08 §7.7)", () => {
    const html = render(createRunUiStore({ projection: levelUpProjection() }));
    expect(html).toContain('data-testid="hud"');
    expect(html).toContain('data-testid="level-up-overlay"');
  });

  it("layers pointer-transparently over the canvas (08 §6.5)", () => {
    const html = render(createRunUiStore({ projection: projection() }));
    expect(html).toContain("pointer-events:none");
    expect(html).toContain("position:fixed");
  });

  it("a connected component outside a provider throws", () => {
    expect(() => renderToString(<ConnectedHud />)).toThrow(/RunUiProvider/);
  });
});
