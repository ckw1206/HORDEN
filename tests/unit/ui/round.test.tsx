/**
 * Round UI (`08` HUD and level-up overlay; R-19.1 round index, R-19.7 events, R-19.9 and
 * R-19.10 round-end choice; `PRES_EVENT_BANNER_S`). Everything renders headless through the
 * store and `renderToString`.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ROUND_EVENT_DEFS } from "@/content/events";
import { ROUND_EVENT_IDS } from "@/content/keys";
import { RUN_UI_CSS, RunUiRoot } from "@/ui/root";
import {
  createRunUiStore,
  eventBannerVisible,
  PRES_EVENT_BANNER_S,
  selectEventBannerId,
} from "@/ui/store";
import { eventCopy } from "@/ui/hud";
import { fakeBridge, fixtureCopy, plain, projection } from "./fixtures";

const rootHtml = (p: ReturnType<typeof projection>, reduceMotion?: boolean) =>
  plain(
    renderToString(
      <RunUiRoot
        store={createRunUiStore({ projection: p })}
        bridge={fakeBridge()}
        resolveCopy={fixtureCopy}
        {...(reduceMotion === undefined ? {} : { reduceMotion })}
      />,
    ),
  );

const withEvent = (id: string, remainingS: number, durationS = 20) =>
  projection({ round: { index: 2, event: { id, remainingS, durationS } } });

describe("round event banner (PRES_EVENT_BANNER_S, R-19.7)", () => {
  it("shows the event's name and description at its start", () => {
    const html = rootHtml(withEvent("blessing_aura", 20));
    expect(html).toContain('data-testid="event-banner"');
    expect(html).toContain("Dawn Blessing");
    expect(html).toContain("A warm light: more damage and steady healing.");
  });

  it("has copy for every round event id", () => {
    for (const id of ROUND_EVENT_IDS) {
      const copy = eventCopy(id);
      expect(copy?.name, id).toBeTruthy();
      expect(copy?.description, id).toBeTruthy();
    }
    expect(ROUND_EVENT_DEFS.length).toBe(ROUND_EVENT_IDS.length);
  });

  it("hides once the banner window has elapsed, while the event is still active", () => {
    const inside = rootHtml(withEvent("demon_surge", 20 - (PRES_EVENT_BANNER_S - 0.5)));
    const outside = rootHtml(withEvent("demon_surge", 20 - PRES_EVENT_BANNER_S));
    expect(inside).toContain('data-testid="event-banner"');
    expect(outside).not.toContain('data-testid="event-banner"');
    expect(eventBannerVisible(PRES_EVENT_BANNER_S)).toBe(false);
    expect(eventBannerVisible(0)).toBe(true);
  });

  it("is absent when the projection has no active event", () => {
    expect(rootHtml(projection({ round: { index: 1 } }))).not.toContain(
      'data-testid="event-banner"',
    );
    expect(rootHtml(projection())).not.toContain('data-testid="event-banner"');
  });

  it("follows the store: appears with the event, disappears when it ends", () => {
    const store = createRunUiStore({ projection: projection({ round: { index: 1 } }) });
    expect(selectEventBannerId(store.getState())).toBeNull();
    store.getState().setProjection(withEvent("star_fall", 19));
    expect(selectEventBannerId(store.getState())).toBe("star_fall");
    store.getState().setProjection(projection({ round: { index: 2 } }));
    expect(selectEventBannerId(store.getState())).toBeNull();
  });
});

describe("round indicator (R-19.1)", () => {
  it("shows the Survival round in the wave panel", () => {
    const html = rootHtml(projection({ round: { index: 7 } }));
    expect(html).toMatch(
      /data-testid="hud-region-layer".*data-testid="hud-round">Survival · Round 7</,
    );
  });

  it("Classic shows its waves, not a round: none in a wave region nor in the waveless region 3", () => {
    const wave = rootHtml(projection({ regionIndex: 1, waveIndex: 2, round: { index: 2 } }));
    expect(wave).toContain('data-testid="hud-wave-strip"');
    expect(wave).not.toContain('data-testid="hud-round"');
    const sanctum = rootHtml(projection({ regionIndex: 3, round: { index: 11 } }));
    expect(sanctum).not.toContain('data-testid="hud-round"');
  });

  it("is absent before the first round", () => {
    expect(rootHtml(projection())).not.toContain('data-testid="hud-round"');
  });
});

describe("round-end overlay (R-19.9, R-19.10)", () => {
  const offer = (source: "level" | "round", roundIndex?: number) =>
    projection({
      phase: "LEVEL_UP",
      round: { index: 3 },
      choice: {
        source,
        level: 4,
        ...(roundIndex === undefined ? {} : { roundIndex }),
        rerolls: 0,
        banishes: 0,
        candidates: [
          { upgradeDefId: "up_a" as never, rarity: "Common", drawnIndex: 0 },
          { upgradeDefId: "up_b" as never, rarity: "Rare", drawnIndex: 1 },
        ],
      },
    });

  it("shows the round header iff the source is round", () => {
    const round = rootHtml(offer("round", 3));
    expect(round).toContain("Round 3 cleared — choose a reward");
    expect(round).not.toContain("Level up");
    const level = rootHtml(offer("level"));
    // The XP heading draws the level in its own chip, so read the text between the tags.
    expect(level.replace(/<[^>]*>/g, "")).toContain("Level up 4");
    expect(level).not.toContain("cleared");
  });

  it("keeps the cards in the projection's order and the level-up interactions", () => {
    const html = rootHtml(offer("round", 3));
    expect(html.indexOf("Sharpened Claws")).toBeLessThan(html.indexOf("Thick Hide"));
    expect(html).toContain('data-testid="level-up-skip"');
    expect(html).toContain('data-source="round"');
  });
});

describe("reduced motion (08 §12.3)", () => {
  it("marks the root and gates the banner animation in the stylesheet", () => {
    expect(rootHtml(projection(), true)).toContain('data-reduce-motion="true"');
    expect(rootHtml(projection())).toContain('data-reduce-motion="false"');
    const lines = RUN_UI_CSS.split("\n");
    const media = lines.find((l) => l.startsWith("@media (prefers-reduced-motion:reduce)"));
    expect(media).toMatch(/[{,]\.hz-event-banner[,{].*\{animation:none/);
    const attr = lines.find((l) =>
      l.includes('.hz-root[data-reduce-motion="true"] .hz-event-banner'),
    );
    expect(attr).toMatch(/\{animation:none;transition:none\}$/);
  });
});

describe("layering (IR-5)", () => {
  it("no ui file outside debug imports sim", () => {
    const offenders: string[] = [];
    const walk = (dir: string): void => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) {
          if (name !== "debug") walk(path);
        } else if (/\.tsx?$/.test(name) && /from\s+["']@\/sim/.test(readFileSync(path, "utf8"))) {
          offenders.push(path);
        }
      }
    };
    walk(join(process.cwd(), "src/ui"));
    expect(offenders).toEqual([]);
  });
});
