/**
 * The HUD reactions (`R-28.13`, `08` §6.9): the hurt vignette, the low-health pulse, the level
 * flash, the threat arrows and the narrow-viewport dock, drawn from the store's view-model.
 */
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { UiProjection } from "@/core/contracts";
import { HUD_CSS, arrowPlacement } from "@/ui/hud";
import { RunUiRoot } from "@/ui/root";
import {
  EMPTY_REACTIONS,
  HUD_HURT_FLASH_S,
  HUD_LEVEL_FLASH_S,
  HUD_LOW_HEALTH_FRACTION,
  HUD_LOW_HEALTH_PULSE_S,
  HUD_NARROW_PX,
  createRunUiStore,
  selectLevelUpOpen,
  selectLowHealth,
  selectResultsOpen,
  type HudReactions,
} from "@/ui/store";
import { choice, fakeBridge, projection } from "./fixtures";

function html(
  over: Partial<UiProjection>,
  reactions: Partial<HudReactions> = {},
  reduceMotion = false,
): string {
  // Seeded, not set: a server render reads the store's initial state.
  const store = createRunUiStore({
    projection: projection(over),
    reactions: { ...EMPTY_REACTIONS, ...reactions },
  });
  return renderToString(
    <RunUiRoot store={store} bridge={fakeBridge()} reduceMotion={reduceMotion} />,
  ).replace(/<style>[\s\S]*?<\/style>/, "");
}

describe("R-28.13 hurt vignette", () => {
  it("draws nothing before a hit, and an element keyed on the hit counter after one, at its strength", () => {
    expect(html({})).not.toContain("hud-vignette-hurt");
    const out = html({}, { hurtSeq: 3, hurtStrength: 0.8 });
    expect(out).toContain('data-testid="hud-vignette-hurt"');
    expect(out).toContain('data-seq="3"');
    expect(out).toContain("--hz-hurt:0.8");
  });

  it("the stylesheet plays it for HUD_HURT_FLASH_S and fades it out", () => {
    expect(HUD_CSS).toContain(`.hz-vignette-hurt{`);
    expect(HUD_CSS).toContain(`animation:hz-hurt ${HUD_HURT_FLASH_S}s`);
    expect(HUD_CSS).toMatch(/@keyframes hz-hurt\{0%\{opacity:1\}100%\{opacity:0\}\}/);
  });
});

describe("R-28.13 low-health pulse", () => {
  it("is on at and below the threshold, off above it and when dead (a projection of hp and hpMax)", () => {
    const at = (hp: number): boolean =>
      selectLowHealth(createRunUiStore({ projection: projection({ hp, hpMax: 100 }) }).getState());
    expect(at(100 * HUD_LOW_HEALTH_FRACTION)).toBe(true);
    expect(at(100 * HUD_LOW_HEALTH_FRACTION + 1)).toBe(false);
    expect(at(0)).toBe(false);
    expect(html({ hp: 20, hpMax: 100 })).toContain('data-testid="hud-low-health"');
    expect(html({ hp: 90, hpMax: 100 })).not.toContain("hud-low-health");
  });

  it("the stylesheet pulses it once per HUD_LOW_HEALTH_PULSE_S", () => {
    expect(HUD_CSS).toContain(`animation:hz-low ${HUD_LOW_HEALTH_PULSE_S}s ease-in-out infinite`);
  });
});

describe("R-28.13 level flash", () => {
  it("draws on the level and XP row keyed on the level counter, and not before a level", () => {
    expect(html({})).not.toContain("hud-level-flash");
    const out = html({}, { levelSeq: 2 });
    expect(out).toContain('data-testid="hud-level-flash"');
    expect(out).toContain('data-seq="2"');
    // Inside the XP row.
    expect(out.indexOf('data-testid="hud-xp"')).toBeLessThan(out.indexOf("hud-level-flash"));
    expect(HUD_CSS).toContain(`animation:hz-xp-flash ${HUD_LEVEL_FLASH_S}s`);
  });
});

describe("R-28.13 threat arrows", () => {
  it("draws one arrow per threat at its rim position, boss and elite distinguishable", () => {
    const out = html(
      {},
      {
        threats: [
          { id: 1, kind: "boss", angleDeg: 0 },
          { id: 2, kind: "elite", angleDeg: 180 },
        ],
      },
    );
    expect(out).toContain('data-testid="hud-threat-boss"');
    expect(out).toContain('data-testid="hud-threat-elite"');
    expect(out).toContain("left:50%;top:10%");
    expect(out).toContain("--hz-threat-angle:180deg");
    expect(html({})).not.toContain("hud-threats");
  });

  it("arrowPlacement puts 0° at the top, 90° at the right, 180° at the bottom and 270° at the left", () => {
    const at = (deg: number) => arrowPlacement(deg);
    expect(at(0).top).toBeLessThan(50);
    expect(at(0).left).toBeCloseTo(50, 6);
    expect(at(90).left).toBeGreaterThan(50);
    expect(at(180).top).toBeGreaterThan(50);
    expect(at(270).left).toBeLessThan(50);
    for (const deg of [0, 45, 90, 135, 180, 225, 270, 315]) {
      expect(at(deg).left).toBeGreaterThan(0);
      expect(at(deg).left).toBeLessThan(100);
      expect(at(deg).top).toBeGreaterThan(0);
      expect(at(deg).top).toBeLessThan(100);
    }
  });
});

describe("R-28.13 narrow viewport", () => {
  /** The declarations inside the stylesheet's narrow media block. */
  const narrow = (): string => {
    const start = HUD_CSS.indexOf(`@media (max-width:${HUD_NARROW_PX - 1}px){`);
    expect(start, "the narrow-viewport media block").toBeGreaterThanOrEqual(0);
    return HUD_CSS.slice(start, HUD_CSS.indexOf("\n}", start));
  };

  it("the bottom row always wraps inside the safe margin; below HUD_NARROW_PX the vitals take their own line", () => {
    expect(HUD_CSS).toMatch(
      /\.hz-dock\{[^}]*max-width:calc\(100% - 2 \* var\(--hz-safe\)\);display:flex;flex-wrap:wrap/,
    );
    const block = narrow();
    expect(block).toContain(".hz-dock-vitals{flex:1 1 100%;align-items:center}");
    expect(block).toContain(".hz-skillbar{flex-wrap:wrap;justify-content:center}");
    // The wide rule does not take the vitals' own line: both directions.
    expect(HUD_CSS.replace(block, "")).not.toContain("flex:1 1 100%");
  });

  it("the breakpoint sits where the old dock started to overflow (about 670 px)", () => {
    expect(HUD_NARROW_PX).toBe(670);
  });
});

describe("R-28.13 reduced motion", () => {
  it("the root marks reduce-motion and the stylesheet swaps the flash for a calm fade and drops the sweep", () => {
    expect(html({}, { hurtSeq: 1, hurtStrength: 1 }, true)).toContain('data-reduce-motion="true"');
    expect(HUD_CSS).toContain(
      '.hz-root[data-reduce-motion="true"] .hz-vignette-hurt{animation:hz-hurt-calm',
    );
    expect(HUD_CSS).toContain('.hz-root[data-reduce-motion="true"] .hz-xp-flash{display:none}');
    expect(HUD_CSS).toContain('.hz-root[data-reduce-motion="true"] .hz-vignette-low');
    expect(HUD_CSS).toContain(
      "@media (prefers-reduced-motion:reduce){.hz-vignette-hurt{animation:hz-hurt-calm",
    );
  });
});

describe("R-28.9, R-28.12 held overlays", () => {
  it("the level-up overlay opens on LEVEL_UP with an offer, and not while the beat holds it", () => {
    const store = createRunUiStore({
      projection: projection({ phase: "LEVEL_UP", choice: choice() }),
    });
    expect(selectLevelUpOpen(store.getState())).toBe(true);
    store.getState().setHold("level_up");
    expect(selectLevelUpOpen(store.getState())).toBe(false);
    store.getState().setHold("none");
    expect(selectLevelUpOpen(store.getState())).toBe(true);
  });

  it("the results screen opens on RUN_RESULTS, and not while the run-end beat holds it", () => {
    const store = createRunUiStore({ projection: projection({ phase: "RUN_RESULTS" }) });
    expect(selectResultsOpen(store.getState())).toBe(true);
    store.getState().setHold("run_end");
    expect(selectResultsOpen(store.getState())).toBe(false);
    // A hold of the other kind does not close it.
    store.getState().setHold("level_up");
    expect(selectResultsOpen(store.getState())).toBe(true);
  });

  it("a reset clears the hold and the reactions", () => {
    const store = createRunUiStore();
    store.getState().setHold("run_end");
    store.getState().setReactions({ ...EMPTY_REACTIONS, hurtSeq: 4 });
    store.getState().reset();
    expect(store.getState().hold).toBe("none");
    expect(store.getState().reactions).toBe(EMPTY_REACTIONS);
  });
});
