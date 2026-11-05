/**
 * REV3-03 — `copyToQuarantine`'s copy-dedupe, BOTH directions (§6 rule):
 * the same bytes arriving twice (the double-F6-load shape) must collapse to
 * ONE retained entry — the cap of 3 spent on duplicates evicts the
 * legitimate older copies the store exists to preserve (§9.3.5) — while
 * DISTINCT rejected bytes must ALL be retained (the dedupe must never eat a
 * real diagnostic copy). Serialized scan+add: concurrent callers see each
 * other's copies (unserialized, two racing scans both see an empty store
 * and both add).
 */

import { beforeEach, describe, expect, it } from "vitest";
import { copyToQuarantine } from "@/services/save/quarantine";
import {
  openSaveDb,
  quarantineAdd,
  quarantineList,
  readRaw,
  SAVE_DB_VERSION,
  SaveStorageError,
} from "@/services/save/storage";
import { freshIndexedDb } from "./env";
import { rawOpen } from "../storage/db-env";

/**
 * Plant a FOREIGN value into `quarantine` through the RAW door — the same
 * external-writer door the storage suite's `plantRaw` uses (imported door
 * helper; nothing here edits that suite). Auto-increment assigns the key.
 */
async function plantRawQuarantine(value: unknown): Promise<number> {
  const factory = freshIndexedDb();
  const seed = await openSaveDb(); // the legit 7-store v1 schema first
  seed.close();
  const raw = await rawOpen(factory, SAVE_DB_VERSION);
  try {
    return await new Promise<number>((resolve, reject) => {
      const tx = raw.transaction("quarantine", "readwrite");
      const request = tx.objectStore("quarantine").add(value);
      request.addEventListener("success", () => resolve(request.result as number));
      tx.addEventListener("error", () => reject(tx.error));
      tx.addEventListener("abort", () => reject(tx.error));
    });
  } finally {
    raw.close();
  }
}

describe("copyToQuarantine — copy-dedupe (REV3-03, §9.3 :1022)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("same bytes twice: ONE entry, and the second call resolves to the EXISTING entry's key", async () => {
    const k1 = await copyToQuarantine("same-rejected-bytes", "integrity_mismatch");
    const k2 = await copyToQuarantine("same-rejected-bytes", "integrity_mismatch");
    expect(k2).toBe(k1); // the copy already exists — the §9.3 ordering law is satisfied by it
    const q = await quarantineList();
    expect(q).toHaveLength(1);
    expect(q[0]?.key).toBe(k1);
  });

  it("control — DISTINCT bytes: both retained, two distinct keys (dedupe never filters real evidence)", async () => {
    const k1 = await copyToQuarantine("bytes-A", "integrity_mismatch");
    const k2 = await copyToQuarantine("bytes-B", "migration_failed");
    expect(k2).not.toBe(k1);
    const q = await quarantineList();
    expect(q.map((i) => i.entry.record)).toEqual(["bytes-A", "bytes-B"]);
  });

  it("the double-load race: two CONCURRENT copies of the same bytes still produce exactly ONE entry (scan+add serialized)", async () => {
    const keys = await Promise.all([
      copyToQuarantine("racy-bytes", "envelope_decode_failed"),
      copyToQuarantine("racy-bytes", "envelope_decode_failed"),
    ]);
    expect(new Set(keys).size).toBe(1); // both resolve to the ONE retained copy
    expect(await quarantineList()).toHaveLength(1);
  });

  it("the cap keeps its meaning: three DISTINCT rejections retained, the fourth evicts only the OLDEST (dedupe changed no eviction law)", async () => {
    await copyToQuarantine("d1", "integrity_mismatch");
    await copyToQuarantine("d2", "integrity_mismatch");
    await copyToQuarantine("d3", "integrity_mismatch");
    await copyToQuarantine("d4", "integrity_mismatch");
    const q = await quarantineList();
    expect(q.map((i) => i.entry.record)).toEqual(["d2", "d3", "d4"]); // SAVE_QUARANTINE_MAX = 3, oldest evicted (storage.ts's law, untouched)
  });

  it("storage-level add is unchanged: quarantineAdd still ALWAYS adds (the dedupe lives in copyToQuarantine, not in the storage contract)", async () => {
    const a = await quarantineAdd("raw-always-adds", "migration_failed");
    const b = await quarantineAdd("raw-always-adds", "migration_failed");
    expect(b).not.toBe(a);
    expect(await quarantineList()).toHaveLength(2);
  });

  it("fail-open under a POISONED store: the dedupe scan fails on a foreign value, the copy still LANDS and the log port records the failure (REV5-02)", async () => {
    // The poison is the shape the storage suite already pins as refused
    // (checkQuarantineEntry's object branch, storage.ts:479-480) — planted
    // through the raw door. The typed scan over it MUST fail…
    const poisonKey = await plantRawQuarantine({ malformed: true });
    const logged: Record<string, unknown>[] = [];
    const key = await copyToQuarantine("poison-store-copy", "integrity_mismatch", {
      log: (entry) => logged.push(entry),
    });
    // …(a) FAIL-OPEN: the copy landed anyway — observable through the raw
    // door, where the still-poisoned typed door cannot reach. A catch that
    // decided to skip-copy (the break below) dies on this line.
    expect(key).not.toBe(poisonKey);
    expect(await readRaw("quarantine", key)).toEqual(
      expect.objectContaining({
        record: "poison-store-copy",
        reason: "integrity_mismatch",
      }),
    );
    // (b) NEVER SILENCE: the log port recorded exactly one scan-failure
    // entry, naming the reason and carrying the typed refusal as detail.
    expect(logged).toHaveLength(1);
    expect(logged[0]?.where).toBe("copyToQuarantine");
    expect(logged[0]?.reason).toBe("integrity_mismatch");
    expect(String(logged[0]?.dedupeScanFailed)).toContain("stored value for quarantine");
    expect(String(logged[0]?.dedupeScanFailed)).toContain(
      "not a { record: string, reason: string, at: finite number } entry",
    );
    // (c) The fail-open changed nothing else: the poison is still there and
    // the typed door still refuses it (no silent repair on the failure arm).
    await expect(quarantineList()).rejects.toBeInstanceOf(SaveStorageError);
    expect(await readRaw("quarantine", poisonKey)).toEqual({ malformed: true });
  });
});
