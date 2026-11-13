/**
 * `tests/save/storage/connection-lifecycle.test.ts` — the save layer's one
 * cached connection (charter §6.2, `12-save.md` §3.2, R-18.8): the first
 * operation opens it lazily (§8.5), every later operation rides the same
 * handle, a `versionchange` steps the handle down and the cache forgets it in
 * the same dispatch, teardown and retirement reopen transparently on the
 * next operation, a swapped `indexedDB` is a different origin whose handle is
 * never shared with its predecessor, and a failed open leaves nothing cached.
 * Both directions per AGENTS §6: reuse is asserted against COUNTED opens and
 * freshness against counted reopens; committed bytes survive every reopen;
 * every retired handle is verified dead, not merely unused.
 *
 * `openSaveDb` is wrapped (mocked through its module) to count opens and
 * capture the resolved handle — the counting door, not the connection path:
 * the wrapper adds no behavior to `idb.ts`.
 */

import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const opens = vi.hoisted(() => ({
  count: 0,
  failNext: 0,
  last: null as { transaction(storeNames: string | string[], mode?: string): unknown } | null,
}));

vi.mock("@/services/save/idb", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/services/save/idb")>();
  return {
    ...actual,
    openSaveDb: (): ReturnType<typeof actual.openSaveDb> => {
      opens.count += 1;
      if (opens.failNext > 0) {
        opens.failNext -= 1;
        return Promise.reject(new Error("forced-open-failure(test)"));
      }
      const opening = actual.openSaveDb();
      void opening.then(
        (db) => {
          opens.last = db;
        },
        () => undefined,
      );
      return opening;
    },
  };
});

import {
  closeSaveDb,
  readRecord,
  runTx,
  SAVE_DB_VERSION,
  SAVE_LOCAL_KEY,
  writeRecord,
} from "@/services/save/storage";
import { SaveService } from "@/services/save/save-service";
import { defaultSettings } from "@/services/save/defaults";
import { freshIndexedDb, rawOpen } from "./db-env";

let factory: IDBFactory;

beforeEach(async () => {
  await closeSaveDb();
  factory = freshIndexedDb();
  opens.count = 0;
  opens.failNext = 0;
  opens.last = null;
});

describe("the one cached connection (charter §6.2, `12-save.md` §3.2, R-18.8)", () => {
  it("opens lazily on the first operation and reuses one handle for every operation after it (§8.5)", async () => {
    expect(opens.count).toBe(0); // no open before the layer's first operation
    await writeRecord("settings", SAVE_LOCAL_KEY, "alpha");
    expect(await readRecord("settings", SAVE_LOCAL_KEY)).toBe("alpha");
    await writeRecord("profile", SAVE_LOCAL_KEY, "beta");
    await runTx(["settings", "settings_backup"], "readonly", (tx) =>
      tx.objectStore("settings").getAll(),
    );
    expect(opens.count).toBe(1); // four operations, one open — per-operation opens would be 4
    expect(await readRecord("profile", SAVE_LOCAL_KEY)).toBe("beta");
    expect(opens.count).toBe(1); // the reused handle is live, not stale
  });

  it("steps the cached handle down on `versionchange`: a higher-version open is not blocked by us, and the dead handle never outlives the cache", async () => {
    await writeRecord("settings", SAVE_LOCAL_KEY, "held");
    expect(opens.count).toBe(1);
    const handle = opens.last;
    if (handle === null) throw new Error("the first operation captured no handle");

    // The real path: a raw open at a higher version. `db-env.rawOpen`
    // REJECTS on `blocked`, so this resolving proves the cached connection
    // stepped down instead of holding the upgrade up.
    await rawOpen(factory, SAVE_DB_VERSION + 1);
    expect(() => handle.transaction(["settings"], "readonly")).toThrow(); // stepped down

    // The store now sits above this build: the cache reopens and the reopen
    // is REFUSED (`idb.ts` refuses a database newer than the build) — the
    // old bytes must never be served through the retired handle.
    await expect(readRecord("settings", SAVE_LOCAL_KEY)).rejects.toThrow();
    expect(opens.count).toBe(2); // exactly one reopen attempt, and it failed
  });

  it("closeSaveDb() closes the handle, and the next operation transparently reopens on the committed bytes", async () => {
    await writeRecord("profile", SAVE_LOCAL_KEY, "kept");
    const handle = opens.last;
    if (handle === null) throw new Error("the first operation captured no handle");
    await closeSaveDb();
    expect(() => handle.transaction(["profile"], "readonly")).toThrow(); // closed, not kept

    expect(await readRecord("profile", SAVE_LOCAL_KEY)).toBe("kept"); // reopened; bytes intact
    expect(opens.count).toBe(2);
    await closeSaveDb(); // close with no open handle is a no-op
    await closeSaveDb();
    expect(opens.count).toBe(2);
  });

  it("SaveService.dispose() releases the layer's connection, and a later write reopens it (charter §6.2)", async () => {
    const service = new SaveService({ log: () => undefined });
    expect(opens.count).toBe(0); // dispose before the first operation opens nothing
    await service.dispose();
    expect(opens.count).toBe(0);

    await service.loadSettings(); // a read settings record lifts the write gate (§6.4)
    expect(opens.count).toBe(1); // the load's read rides one connection
    const first = service.saveSettings({ ...defaultSettings(), camSensitivity: 0.4 });
    await service.flushSettings();
    await first;
    expect(opens.count).toBe(1); // the write rode the load's connection
    expect(String(await readRecord("settings", SAVE_LOCAL_KEY))).toContain("0.4");

    await service.dispose();
    const second = service.saveSettings({ ...defaultSettings(), camSensitivity: 0.6 });
    await service.flushSettings(); // the handle reopens — dispose frees it, it does not end the service
    await second;
    expect(String(await readRecord("settings", SAVE_LOCAL_KEY))).toContain("0.6");
    expect(opens.count).toBe(2);
  });

  it("a swapped `indexedDB` is another origin: the stale handle closes, the reopen goes through the new factory, and the old bytes stay unreachable", async () => {
    await writeRecord("settings", SAVE_LOCAL_KEY, "origin-one");
    const stale = opens.last;
    if (stale === null) throw new Error("the first operation captured no handle");
    freshIndexedDb(); // the harness isolation swap (db-env): a new factory, a new origin

    expect(await readRecord("settings", SAVE_LOCAL_KEY)).toBeUndefined(); // not "origin-one"
    await writeRecord("settings", SAVE_LOCAL_KEY, "origin-two");
    expect(await readRecord("settings", SAVE_LOCAL_KEY)).toBe("origin-two");
    expect(opens.count).toBe(2);
    expect(() => stale.transaction(["settings"], "readonly")).toThrow(); // closed, not shared
  });

  it("a failed open is not cached: the error reaches the caller and the next operation opens again", async () => {
    opens.failNext = 1;
    await expect(writeRecord("settings", SAVE_LOCAL_KEY, "x")).rejects.toThrow(
      "forced-open-failure(test)",
    );
    expect(opens.count).toBe(1);
    await writeRecord("settings", SAVE_LOCAL_KEY, "y"); // no lingering rejection
    expect(await readRecord("settings", SAVE_LOCAL_KEY)).toBe("y");
    expect(opens.count).toBe(2);
  });
});
