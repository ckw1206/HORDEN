/**
 * `12-save.md` §17 through the service: a recorded run is read back newest first, every write
 * rotates the replaced record into `history_backup`, a corrupt primary falls back to the backup,
 * a history newer than the build is never overwritten, and a downloaded history is merged with
 * the local one, never swapped for it.
 */

import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { SAVE_LOCAL_KEY, readRecord } from "@/services/save/storage";
import { envelopeText, freshIndexedDb, plant, quietService } from "./env";
import { historyEntry } from "../history-entry";

beforeEach(() => {
  freshIndexedDb();
});

describe("SaveService play history (12-save.md §17)", () => {
  it("reads nothing on a first launch, then the recorded runs newest first", async () => {
    const service = quietService();
    expect(await service.readRunHistory()).toEqual([]);
    expect(await service.appendRunHistory(historyEntry(1000))).toBe(true);
    expect(await service.appendRunHistory(historyEntry(2000))).toBe(true);
    expect((await service.readRunHistory()).map((r) => r.endedAt)).toEqual([2000, 1000]);
    expect(await service.appendRunHistory(historyEntry(2000))).toBe(false);
  });

  it("rotates the replaced record into history_backup and reads the backup when the primary is corrupt", async () => {
    const service = quietService();
    await service.appendRunHistory(historyEntry(1000));
    await service.appendRunHistory(historyEntry(2000));
    const backup = JSON.parse((await readRecord("history_backup", SAVE_LOCAL_KEY)) ?? "{}");
    expect(backup.payload.runs).toHaveLength(1);

    await plant("history", SAVE_LOCAL_KEY, "{not json");
    expect((await quietService().readRunHistory()).map((r) => r.endedAt)).toEqual([1000]);
  });

  it("refuses an entry outside the grammar and stores only the declared fields", async () => {
    const service = quietService();
    expect(
      await service.appendRunHistory({ ...historyEntry(1000), difficulty: "Nightmare" as never }),
    ).toBe(false);
    expect(await readRecord("history", SAVE_LOCAL_KEY)).toBeUndefined();
    await service.appendRunHistory({ ...historyEntry(1000), extra: 1 } as never);
    expect(
      JSON.parse((await readRecord("history", SAVE_LOCAL_KEY)) ?? "{}").payload.runs[0],
    ).not.toHaveProperty("extra");
  });

  it("never overwrites a history newer than the build", async () => {
    const newer = envelopeText({ runs: [historyEntry(1000)] }, { saveVersion: "99.0" });
    await plant("history", SAVE_LOCAL_KEY, newer);
    const service = quietService();
    expect(await service.appendRunHistory(historyEntry(2000))).toBe(false);
    expect(await readRecord("history", SAVE_LOCAL_KEY)).toBe(newer);
  });

  it("merges a downloaded history with the local one", async () => {
    const service = quietService();
    await service.appendRunHistory(historyEntry(3000));
    await service.appendRunHistory(historyEntry(1000));
    const remote = envelopeText({ runs: [historyEntry(2000), historyEntry(1000)] });
    expect(await service.applyRemote("history", "", remote)).toEqual({ applied: true });
    expect((await service.readRunHistory()).map((r) => r.endedAt)).toEqual([3000, 2000, 1000]);
    expect(await service.applyRemote("history", "", "{not json")).toEqual({
      applied: false,
      reason: "invalid",
    });
  });
});
