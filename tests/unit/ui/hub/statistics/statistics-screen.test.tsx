/**
 * The Statistics screen as rendered markup (`08` §4.4): nine rows, zeros on a fresh profile, a
 * Back control and no clear or reset control. The module must not import the simulation.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { StatisticsReadModel } from "@/core/contracts";
import { StatisticsScreen } from "@/ui/hub/statistics";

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
