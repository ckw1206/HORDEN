/**
 * The History tab (`08` §4.4a, `12-save.md` §17) as rendered markup: one row per stored run in
 * the stored order, an empty state only once the read is back, a row that opens the run's
 * results screen with Back in place of Retry, and a full zh-Hant-TW catalog.
 */
import type { ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  buildHistoryRows,
  closeOnEscape,
  HISTORY_CATALOG,
  RunHistoryDetail,
  RunHistoryView,
} from "@/ui/hub/history";
import { missingKeys } from "@/ui/root/kit";
import { historyEntry, summary } from "../../../../save/history-entry";

const NEWER = historyEntry(2_000_000);
const OLDER = historyEntry(1_000_000, { summary: summary({ totalKills: 9, survivalSeconds: 65 }) });

describe("08 §4.4a the History tab lists the stored runs", () => {
  it("draws one row per run, in the stored (newest first) order", () => {
    const html = renderToString(<RunHistoryView runs={[NEWER, OLDER]} />);
    const ids = [...html.matchAll(/data-testid="history-row-([^"]+)"/g)].map((m) => m[1]);
    expect(ids).toEqual([NEWER.id, OLDER.id]);
    expect(html).not.toContain('data-testid="history-empty"');
  });

  it("shows time survived as the HUD timer and kills grouped in the locale", () => {
    const [newer, older] = buildHistoryRows([NEWER, OLDER]);
    expect(newer?.time).toBe("05:12");
    expect(newer?.kills).toBe("166");
    expect(older?.time).toBe("01:05");
    expect(older?.kills).toBe("9");
    expect(newer?.hero).toBe("Maren");
  });

  it("renders a run that did not tally kills as the dash", () => {
    const [row] = buildHistoryRows([historyEntry(1, { summary: summary({ totalKills: -1 }) })]);
    expect(row?.kills).toBe("—");
  });

  it("falls back to the stored creature id when the roster no longer has it", () => {
    const [row] = buildHistoryRows([historyEntry(1, { creatureId: "gone_creature" })]);
    expect(row?.hero).toBe("gone_creature");
  });

  it("shows the empty state once the read is back with no runs, and nothing while loading", () => {
    const empty = renderToString(<RunHistoryView runs={[]} />);
    expect(empty).toContain('data-testid="history-empty"');
    const loading = renderToString(<RunHistoryView runs={null} />);
    expect(loading).not.toContain('data-testid="history-empty"');
    expect(loading).not.toContain('data-testid="history-row-');
    expect(loading).toContain('aria-busy="true"');
  });

  it("each row is one button that hands its run's id to onOpen", () => {
    const onOpen = vi.fn();
    const html = renderToString(<RunHistoryView runs={[NEWER, OLDER]} onOpen={onOpen} />);
    expect(html.match(/<button/g)).toHaveLength(2);
    const list = RunHistoryView({ runs: [NEWER, OLDER], onOpen });
    const buttons = findAll(list, (el) => el.type === "button");
    buttons[1]?.props["onClick"]?.();
    expect(onOpen).toHaveBeenCalledWith(OLDER.id);
  });
});

type El = ReactElement<Record<string, ((...args: unknown[]) => unknown) | undefined> & object>;

function findAll(node: unknown, match: (el: El) => boolean, out: El[] = []): El[] {
  if (Array.isArray(node)) {
    for (const child of node) findAll(child, match, out);
    return out;
  }
  if (typeof node !== "object" || node === null || !("props" in node)) return out;
  const el = node as El;
  if (match(el)) out.push(el);
  findAll((el.props as { children?: unknown }).children, match, out);
  return out;
}

describe("08 §4.4a a row opens the run's results screen (12-save.md §17)", () => {
  const detail = (locale?: "zh-Hant-TW") =>
    renderToString(
      <RunHistoryDetail
        entry={NEWER}
        backLabel="Back"
        onBack={() => {}}
        {...(locale === undefined ? {} : { locale })}
      />,
    );

  it("draws the stored run's results with Back and no Retry, Camp or reveal rail", () => {
    const html = detail();
    expect(html).toContain('data-testid="results-screen"');
    expect(html).toContain('data-testid="results-back"');
    expect(html).not.toContain('data-testid="results-restart"');
    expect(html).not.toContain('data-testid="results-main-menu"');
    expect(html).not.toContain('data-testid="results-rail"');
    // The stored figures, not a fallback: the kills and the grouped picks of the entry.
    expect(html).toMatch(/data-testid="results-kills"[^]*?<dd>166<\/dd>/);
    expect(html).toContain('data-testid="results-picks-groups"');
    expect(html).not.toContain("Saving");
  });

  it("follows the locale", () => {
    expect(detail("zh-Hant-TW")).toContain('lang="zh-Hant-TW"');
  });

  it("Esc closes the detail and stops the key before the hub's own Esc", () => {
    const onBack = vi.fn();
    const stop = vi.fn();
    const handler = closeOnEscape(onBack);
    handler({ key: "e", stopPropagation: stop, preventDefault: () => {} });
    expect(onBack).not.toHaveBeenCalled();
    handler({ key: "Escape", stopPropagation: stop, preventDefault: () => {} });
    expect(onBack).toHaveBeenCalledOnce();
    expect(stop).toHaveBeenCalledOnce();
  });
});

describe("UI v2 F9 the History copy is complete in zh-Hant-TW", () => {
  it("has every key and translates the labels while keeping the values", () => {
    expect(missingKeys(HISTORY_CATALOG, "zh-Hant-TW")).toEqual([]);
    const zh = buildHistoryRows([NEWER], "zh-Hant-TW")[0];
    const en = buildHistoryRows([NEWER])[0];
    expect(zh?.mode).not.toBe(en?.mode);
    expect(zh?.outcome).not.toBe(en?.outcome);
    expect(zh?.time).toBe(en?.time);
    expect(zh?.kills).toBe(en?.kills);
    const html = renderToString(<RunHistoryView runs={[]} locale="zh-Hant-TW" />);
    expect(html).toContain("戰績");
    expect(html).toContain('lang="zh-Hant-TW"');
  });
});
