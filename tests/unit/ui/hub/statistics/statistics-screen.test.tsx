/**
 * The Statistics screen as rendered markup (`08` §4.4): nine rows, zeros on a fresh profile, a
 * Back control and no clear or reset control. The module must not import the simulation.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { StatisticsReadModel } from "@/core/contracts";
import {
  buildStatisticsRows,
  NO_VALUE,
  STATISTICS_CATALOG,
  StatisticsScreen,
} from "@/ui/hub/statistics";
import { missingKeys } from "@/ui/root/kit";
import { CLOUD_IDLE_STATE, type CloudPort } from "@/ui/settings";

const FRESH: StatisticsReadModel = {
  totalRuns: 0,
  totalKills: 0,
  bossesDefeated: 0,
  stagesCompleted: 0,
  creaturesUnlocked: 0,
  totalPlaytimeS: 0,
  bestSurvivalTimeS: 0,
  bestRunScore: 0,
  totalEssenceEarned: 0,
};

const SAMPLE: StatisticsReadModel = { ...FRESH, totalRuns: 4, totalPlaytimeS: 3725 };

const MODULE_DIR = join(process.cwd(), "src", "ui", "hub", "statistics");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? sourceFiles(path) : [path];
  });
}

describe("08 §4.4 the Statistics screen renders exactly nine rows", () => {
  it("draws one row element per StatisticsReadModel key", () => {
    const html = renderToString(<StatisticsScreen statistics={SAMPLE} onBack={() => {}} />);
    const rows = html.match(/data-testid="statistics-row-[a-zA-Z]+"/g) ?? [];
    expect(rows).toHaveLength(9);
    for (const key of Object.keys(FRESH)) {
      expect(html).toContain(`data-testid="statistics-row-${key}"`);
    }
  });

  it("shows the playtime value as hh:mm:ss past one hour", () => {
    const html = renderToString(<StatisticsScreen statistics={SAMPLE} onBack={() => {}} />);
    expect(valueOf(html, "totalPlaytimeS")).toBe("01:02:05");
    expect(valueOf(html, "totalRuns")).toBe("4");
  });

  it("shows zeros and 00:00:00 for the times on a fresh profile", () => {
    const html = renderToString(<StatisticsScreen statistics={FRESH} onBack={() => {}} />);
    expect(valueOf(html, "totalRuns")).toBe("0");
    expect(valueOf(html, "totalPlaytimeS")).toBe("00:00:00");
    expect(valueOf(html, "bestSurvivalTimeS")).toBe("00:00:00");
    expect(valueOf(html, "totalEssenceEarned")).toBe("0");
  });
});

describe("08 §4.4 the Statistics screen has a Back control and no clear control", () => {
  it("renders exactly one button, Back", () => {
    const html = renderToString(<StatisticsScreen statistics={FRESH} onBack={() => {}} />);
    const buttons = html.match(/<button[^>]*>[^<]*<\/button>/g) ?? [];
    expect(buttons).toHaveLength(1);
    expect(buttons[0]).toContain('data-testid="statistics-back"');
    expect(buttons[0]).toContain(">Back<");
  });

  it("has no clear, reset or delete wording anywhere in the markup", () => {
    const html = renderToString(<StatisticsScreen statistics={SAMPLE} onBack={() => {}} />);
    expect(html).not.toMatch(/clear|reset|delete|erase/i);
  });

  it("wires the Back control to onBack", () => {
    const onBack = vi.fn();
    const element = StatisticsScreen({ statistics: FRESH, onBack });
    const back = findButtonProps(element);
    expect(back).toBeDefined();
    back?.onClick?.();
    expect(onBack).toHaveBeenCalledTimes(1);
  });
});

describe("UI v2 C12 stat cells (§5.3)", () => {
  it("draws nine C12 cells in the 3x3 grid, with no Back when the tab host gives none", () => {
    const html = renderToString(<StatisticsScreen statistics={SAMPLE} />);
    expect(html).toContain('class="hz-window-body hz-stat-grid"');
    expect(html.match(/class="hz-stat-cell"/g)).toHaveLength(9);
    expect(html).not.toContain("<button");
  });

  it("renders a value below zero as the dash, for counters and times alike", () => {
    const rows = buildStatisticsRows({ ...FRESH, totalKills: -1, bestSurvivalTimeS: -5 });
    const value = (key: string) => rows.find((r) => r.key === key)?.value;
    expect(value("totalKills")).toBe(NO_VALUE);
    expect(value("bestSurvivalTimeS")).toBe(NO_VALUE);
    expect(value("totalRuns")).toBe("0");
    expect(NO_VALUE).toBe("—");
  });

  it("groups large counters through Intl in the locale", () => {
    const rows = buildStatisticsRows({ ...FRESH, totalKills: 12904 });
    expect(rows.find((r) => r.key === "totalKills")?.value).toBe("12,904");
  });

  it("zh-Hant-TW labels every row and keeps the values", () => {
    expect(missingKeys(STATISTICS_CATALOG, "zh-Hant-TW")).toEqual([]);
    const zh = buildStatisticsRows(SAMPLE, "zh-Hant-TW");
    const en = buildStatisticsRows(SAMPLE);
    expect(zh.map((r) => r.label)).not.toEqual(en.map((r) => r.label));
    expect(zh.map((r) => r.value)).toEqual(en.map((r) => r.value));
  });
});

describe("UI v3 §5.3 Statistics window (08 §4.4)", () => {
  it("captions the window PROFILE · THIS DEVICE and tiles every cell with a glyph", () => {
    const html = renderToString(<StatisticsScreen statistics={FRESH} />);
    expect(html).toMatch(/data-testid="statistics-caption"[^>]*>Profile · This device</);
    expect(html.match(/class="hz-stat-tile"/g)).toHaveLength(9);
    expect(html.match(/class="hz-stat-tile"[^>]*><svg[^>]*data-glyph=/g)).toHaveLength(9);
  });

  it("says the profile is in the cloud, not this device's alone, while signed in", () => {
    const cloud = (signedIn: boolean): CloudPort =>
      ({
        getState: () => ({ ...CLOUD_IDLE_STATE, signedIn }),
        subscribe: () => () => undefined,
      }) as unknown as CloudPort;
    const caption = (port: CloudPort, locale?: "zh-Hant-TW") =>
      renderToString(
        <StatisticsScreen statistics={FRESH} cloud={port} {...(locale ? { locale } : {})} />,
      ).match(/data-testid="statistics-caption"[^>]*>([^<]*)</)?.[1];
    expect(caption(cloud(true))).toBe("Profile · Cloud save");
    expect(caption(cloud(true), "zh-Hant-TW")).toBe("個人檔案 · 雲端存檔");
    expect(caption(cloud(false))).toBe("Profile · This device");
    expect(caption(cloud(false), "zh-Hant-TW")).toBe("個人檔案 · 本裝置");
  });

  it("a fresh profile shows zeros and 00:00:00 in all nine cells, never blank", () => {
    const rows = buildStatisticsRows(FRESH);
    expect(rows).toHaveLength(9);
    for (const r of rows) expect(r.value).toMatch(/^(0|0 \/ 3|00:00:00)$/);
    expect(rows.every((r) => r.glyph.length > 0)).toBe(true);
  });
});

describe("the Statistics module is headless-safe and uses tokens, not literals", () => {
  it("imports nothing from the simulation", () => {
    const offenders = sourceFiles(MODULE_DIR).filter((file) =>
      /from\s+["']@\/sim/.test(readFileSync(file, "utf8")),
    );
    expect(offenders).toEqual([]);
  });

  it("contains no hex colour literal", () => {
    const offenders = sourceFiles(MODULE_DIR).filter((file) =>
      /#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/.test(readFileSync(file, "utf8")),
    );
    expect(offenders).toEqual([]);
  });
});

/** The rendered text of one value cell. */
function valueOf(html: string, key: string): string | undefined {
  const match = new RegExp(`data-testid="statistics-value-${key}"[^>]*>([^<]*)<`).exec(html);
  return match?.[1];
}

type ButtonProps = { onClick?: () => void };

/** The props of the Back button in the screen's element tree (no hooks, so it expands). */
function findButtonProps(node: unknown): ButtonProps | undefined {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findButtonProps(child);
      if (found !== undefined) return found;
    }
    return undefined;
  }
  if (typeof node !== "object" || node === null || !("props" in node)) return undefined;
  const el = node as { type?: unknown; props: Record<string, unknown> };
  if (typeof el.type === "function") {
    return findButtonProps((el.type as (p: unknown) => unknown)(el.props));
  }
  if (el.type === "button") return el.props as ButtonProps;
  return findButtonProps(el.props["children"]);
}
