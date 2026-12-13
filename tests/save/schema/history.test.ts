/**
 * `12-save.md` §17 — the play history record's validator, cap and merge
 * (`services/save/history.ts`). The validator repairs by dropping an entry outside the grammar and
 * rejects only a payload that is not a history; the cap keeps the newest runs under both limits;
 * the merge is the union by id, so two devices that merge each other's records converge.
 */

import { describe, expect, it } from "vitest";
import {
  RUN_HISTORY_MAX,
  RUN_HISTORY_MAX_BYTES,
  appendHistory,
  capHistory,
  mergeHistory,
  parseHistoryEntry,
  validateHistoryDoc,
} from "@/services/save/history";
import { historyEntry, summary } from "../history-entry";

describe("validateHistoryDoc (12-save.md §17)", () => {
  it("accepts a well-formed history unchanged", () => {
    const runs = [
      historyEntry(3000),
      historyEntry(2000, { defense: { roundsCleared: 4, devotionEarned: 12 } }),
    ];
    expect(validateHistoryDoc({ runs })).toEqual({ status: "ok", value: { runs } });
  });

  it("rejects a payload that is not a history record", () => {
    for (const raw of [null, "runs", [], { runs: "x" }, {}]) {
      expect(validateHistoryDoc(raw).status).toBe("reject");
    }
  });

  it("drops each entry outside the grammar and keeps the rest", () => {
    const good = historyEntry(5000);
    const broken = [
      { ...historyEntry(4000), difficulty: "Nightmare" },
      { ...historyEntry(3900), summary: summary({ mode: "arcade" as never }) },
      { ...historyEntry(3800), summary: { ...summary(), killsByTier: { basic: 1 } } },
      { ...historyEntry(3700), summary: summary({ runTimeS: Number.NaN }) },
      { ...historyEntry(3600), picks: [{ upgradeDefId: "x", category: "Magic", newLevel: 1 }] },
      { ...historyEntry(3500), defense: { roundsCleared: -1, devotionEarned: 0 } },
      { ...historyEntry(3400), id: "" },
      "not an entry",
    ];
    const out = validateHistoryDoc({ runs: [good, ...broken] });
    expect(out.status).toBe("repaired");
    if (out.status !== "repaired") return;
    expect(out.value.runs).toEqual([good]);
    expect(out.repairs.filter((r) => r.action === "entry-dropped")).toHaveLength(broken.length);
  });

  it("keeps the first copy of a duplicate id and re-sorts newest first", () => {
    const older = historyEntry(1000);
    const newer = historyEntry(2000);
    const out = validateHistoryDoc({ runs: [older, newer, { ...older, creatureId: "aquafin" }] });
    expect(out.status).toBe("repaired");
    if (out.status !== "repaired") return;
    expect(out.value.runs).toEqual([newer, older]);
    expect(out.repairs.map((r) => r.action)).toEqual(["entry-dropped", "sorted-deduped"]);
  });

  it("rebuilds an entry from its declared fields, dropping the rest", () => {
    const entry = { ...historyEntry(1000), extra: 1, summary: { ...summary(), stray: true } };
    const parsed = parseHistoryEntry(entry);
    expect(parsed).toEqual(historyEntry(1000));
    expect(parsed).not.toHaveProperty("extra");
  });

  it("keeps a summary with no loot and an untallied kill count", () => {
    const noLoot = summary({ totalKills: -1 });
    delete (noLoot as { loot?: unknown }).loot;
    expect(parseHistoryEntry(historyEntry(1000, { summary: noLoot }))?.summary).toEqual(noLoot);
  });
});

describe("capHistory, appendHistory, mergeHistory (12-save.md §17)", () => {
  it("keeps at most RUN_HISTORY_MAX runs, dropping the oldest", () => {
    const runs = Array.from({ length: RUN_HISTORY_MAX + 5 }, (_, i) => historyEntry(1000 + i));
    const kept = capHistory(runs);
    expect(kept).toHaveLength(RUN_HISTORY_MAX);
    expect(kept[0]!.endedAt).toBe(1000 + RUN_HISTORY_MAX + 4);
    expect(kept.at(-1)!.endedAt).toBe(1005);
  });

  it("keeps the entry JSON under RUN_HISTORY_MAX_BYTES, dropping the oldest", () => {
    const big = (t: number) =>
      historyEntry(t, { summary: summary({ unlocksEarned: ["x".repeat(30_000)] }) });
    const kept = capHistory([big(1), big(2), big(3), big(4), big(5), big(6), big(7), big(8)]);
    expect(kept.length).toBeLessThan(8);
    expect(kept[0]!.endedAt).toBe(8);
    expect(new TextEncoder().encode(JSON.stringify({ runs: kept })).length).toBeLessThanOrEqual(
      RUN_HISTORY_MAX_BYTES,
    );
  });

  it("appends newest first and ignores an id already stored", () => {
    const first = appendHistory({ runs: [] }, historyEntry(1000));
    const second = appendHistory(first, historyEntry(2000));
    expect(second.runs.map((r) => r.endedAt)).toEqual([2000, 1000]);
    expect(appendHistory(second, historyEntry(1000))).toBe(second);
  });

  it("merges two devices' histories into the same union, whichever merges first", () => {
    const a = { runs: [historyEntry(4000), historyEntry(2000)] };
    const b = { runs: [historyEntry(3000), historyEntry(2000), historyEntry(1000)] };
    const ab = mergeHistory(a, b);
    expect(ab.runs.map((r) => r.endedAt)).toEqual([4000, 3000, 2000, 1000]);
    expect(mergeHistory(b, a)).toEqual(ab);
  });
});
