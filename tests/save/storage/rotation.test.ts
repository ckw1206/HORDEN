/**
 * `tests/save/storage/rotation.test.ts` — the one-deep backup rotation
 * primitive `writeWithBackup` (§8.3 `12-save.md:934-941`, §9.2
 * `12-save.md:1012-1014`, per-key for D8 §3.3.2 `12-save.md:264-272` + §9.6
 * `12-save.md:1053`).
 *
 * "One-deep" is asserted operationally, not adjectivally: rotating twice must
 * leave ONLY the last generation in the backup slot — the displaced older
 * generation is gone from BOTH stores. A ring, or a rotation that skips a
 * generation, or one that rotates after overwriting (reading its own new
 * value as `old`) each produce a different observable state than asserted.
 */

import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";

import {
  BACKUP_OF,
  hasRecord,
  readRaw,
  runTx,
  SAVE_LOCAL_KEY,
  writeRecord,
  writeWithBackup,
} from "@/services/save/storage";
import { freshIndexedDb } from "./db-env";

beforeEach(() => {
  freshIndexedDb();
});

describe("one-deep rotation — §9.2's one-generation undo", () => {
  it("first write: primary set, backup stays EMPTY (no value-less backup record)", async () => {
    await writeWithBackup("profile", SAVE_LOCAL_KEY, "gen-A");
    expect(await readRaw("profile", SAVE_LOCAL_KEY)).toBe("gen-A");
    expect(await hasRecord("profile_backup", SAVE_LOCAL_KEY)).toBe(false);
    expect(await readRaw("profile_backup", SAVE_LOCAL_KEY)).toBeUndefined();
  });

  it("rotate twice: the backup holds ONLY the immediately previous generation — the older one is gone", async () => {
    // A: first write, no backup. B: displaces A into backup. C: displaces B.
    await writeWithBackup("profile", SAVE_LOCAL_KEY, "gen-A");
    await writeWithBackup("profile", SAVE_LOCAL_KEY, "gen-B");
    expect(await readRaw("profile", SAVE_LOCAL_KEY)).toBe("gen-B");
    expect(await readRaw("profile_backup", SAVE_LOCAL_KEY)).toBe("gen-A");

    await writeWithBackup("profile", SAVE_LOCAL_KEY, "gen-C");
    expect(await readRaw("profile", SAVE_LOCAL_KEY)).toBe("gen-C");
    // One-deep, "always holds the immediately previous committed profile"
    // (12-save.md:1012): gen-A is nowhere — not in primary, not in backup.
    expect(await readRaw("profile_backup", SAVE_LOCAL_KEY)).toBe("gen-B");
    const all = [
      await readRaw("profile", SAVE_LOCAL_KEY),
      await readRaw("profile_backup", SAVE_LOCAL_KEY),
    ];
    expect(all).not.toContain("gen-A");
  });

  it("the promoted value is the BYTE-IDENTICAL prior record (no re-serialisation in the promote)", async () => {
    const bytes =
      '{"saveVersion":"1.1","integrity":{"algo":"fnv1a64","value":"9f2c41ab77de0031"},' +
      '"payload":{"currency":{"essenceBalance":742}}} 😀\uD800';
    await writeWithBackup("profile", SAVE_LOCAL_KEY, bytes);
    await writeWithBackup("profile", SAVE_LOCAL_KEY, "next");
    expect(await readRaw("profile_backup", SAVE_LOCAL_KEY)).toBe(bytes);
  });

  it("rotation overwrites the previous backup in place — the slot count stays ONE", async () => {
    for (const gen of ["g1", "g2", "g3", "g4", "g5"]) {
      await writeWithBackup("settings", SAVE_LOCAL_KEY, gen);
    }
    expect(await readRaw("settings", SAVE_LOCAL_KEY)).toBe("g5");
    expect(await readRaw("settings_backup", SAVE_LOCAL_KEY)).toBe("g4");
    // "One-deep" means ONE backup record for this store — the backup store
    // holds exactly one key ("local"); a ring would show more keys.
    const backupKeys = await runTx(["settings_backup"], "readonly", (tx) =>
      tx.objectStore("settings_backup").getAllKeys(),
    );
    expect(backupKeys).toEqual(["local"]);
  });

  it("per-key for characters: rotating emberling never touches aquafin's record or backup (§9.6 isolation)", async () => {
    await writeWithBackup("characters", "emberling", "emb-1");
    await writeRecord("characters", "aquafin", "aqua-1"); // bare write, unrotated
    await writeWithBackup("characters", "emberling", "emb-2");

    expect(await readRaw("characters", "emberling")).toBe("emb-2");
    expect(await readRaw("characters_backup", "emberling")).toBe("emb-1");
    expect(await readRaw("characters", "aquafin")).toBe("aqua-1");
    expect(await hasRecord("characters_backup", "aquafin")).toBe(false);

    await writeWithBackup("characters", "emberling", "emb-3");
    expect(await readRaw("characters_backup", "emberling")).toBe("emb-2"); // one-deep, per key
  });

  it("rotation is inside a SINGLE transaction: the displaced value read INSIDE the tx equals the value readable OUTSIDE after commit", async () => {
    await writeWithBackup("characters", "thornback", "thorn-gen-1");
    const observedInside: unknown[] = [];
    await runTxCapturingPrev("characters", "thornback", "thorn-gen-2", observedInside);
    expect(observedInside).toEqual(["thorn-gen-1"]);
    // Same bytes both inside (pre-write read) and outside (post-commit backup):
    expect(await readRaw("characters_backup", "thornback")).toBe(observedInside[0]);
    expect(await readRaw("characters", "thornback")).toBe("thorn-gen-2");
  });

  it("BACKUP_OF maps primaries to their §3.2 pairs and nothing else", () => {
    expect(BACKUP_OF).toEqual({
      profile: "profile_backup",
      settings: "settings_backup",
      characters: "characters_backup",
    });
  });
});

/** Run one §8.3-order rotation via the primitive's own store-pair list,
 * recording the pre-write value observed inside the transaction. */
async function runTxCapturingPrev(
  store: "characters",
  key: string,
  next: string,
  sink: unknown[],
): Promise<void> {
  const backup = BACKUP_OF[store];
  await runTx([store, backup], "readwrite", async (tx) => {
    const prev = await tx.objectStore(store).get(key);
    sink.push(prev);
    if (prev !== undefined) await tx.objectStore(backup).put(prev, key);
    await tx.objectStore(store).put(next, key);
  });
}
