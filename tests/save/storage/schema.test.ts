/**
 * `tests/save/storage/schema.test.ts` — the nine-store schema of
 * `12-save.md` §3.2 (`12-save.md`), its version 2 and the version 1 → 2
 * upgrade (§17), plus reopen idempotence.
 *
 * Discrimination, both directions per AGENTS §6: the expected set below is a
 * literal copy of the doc table — NOT the implementation's constant — so a
 * missing store fails the set equality, a tenth store fails it too (exact
 * `toEqual` on a sorted full enumeration), and a renamed store fails it. The
 * exported `SAVE_STORE_NAMES` is cross-checked against the same literal; the
 * live database is cross-checked against both.
 */

import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";

import {
  openSaveDb,
  SAVE_DB_NAME,
  SAVE_DB_VERSION,
  SAVE_LOCAL_KEY,
  SAVE_STORE_NAMES,
  writeRecord,
  readRecord,
} from "@/services/save/storage";
import { freshIndexedDb, rawOpen } from "./db-env";

/* ------------------------------------------------------------------ *
 * the doc-literal expectation (`12-save.md`, copied not imported) *
 * ------------------------------------------------------------------ */

const DOC_TABLE_STORES = [
  "characters",
  "characters_backup",
  "history",
  "history_backup",
  "profile",
  "profile_backup",
  "quarantine",
  "settings",
  "settings_backup",
]; // sorted; rows of 12-save.md

/** Key configuration per the table: auto-increment is named once. */
const DOC_TABLE_AUTO_INCREMENT: Record<string, boolean> = {
  profile: false,
  profile_backup: false,
  settings: false,
  settings_backup: false,
  quarantine: true,
  characters: false, // key = character content id
  characters_backup: false, // key = character content id
  history: false, // key "local" (§17)
  history_backup: false, // key "local" (§17)
};

beforeEach(() => {
  freshIndexedDb();
});

describe("schema — exactly the nine stores of 12-save.md", () => {
  it("creates exactly the doc's nine stores: full enumeration, both directions", async () => {
    const db = await openSaveDb();
    try {
      const live = Array.from(db.objectStoreNames).sort();
      // Missing a store fails this equality; a TENTH store fails it too —
      // a sorted exact enumeration rejects both directions, no subset check.
      expect(live).toEqual(DOC_TABLE_STORES);
      expect(live).toHaveLength(9);
    } finally {
      db.close();
    }
  });

  it("the implementation's declared store list equals the doc literal (drift guard)", () => {
    expect([...SAVE_STORE_NAMES].sort()).toEqual(DOC_TABLE_STORES);
  });

  it('keys the stores as the table says: "local"/content-id out-of-line, quarantine auto-increment', async () => {
    const db = await openSaveDb();
    try {
      expect(db.objectStoreNames.length).toBe(9);
      for (const name of DOC_TABLE_STORES) {
        const tx = db.transaction(name, "readonly");
        const store = tx.objectStore(name);
        // Out-of-line keys for every store: the key is supplied at put time,
        // never a keyPath inside the value (12-save.md; the values
        // are opaque strings that carry no key field).
        expect(store.keyPath, `${name} must have no key path`).toBeNull();
        expect(store.autoIncrement, `${name} autoIncrement`).toBe(DOC_TABLE_AUTO_INCREMENT[name]);
      }
    } finally {
      db.close();
    }
  });

  it("opens version 2 (12-save.md §3.2) under the stable name (12-save.md)", async () => {
    const db = await openSaveDb();
    try {
      expect(db.version).toBe(2);
      expect(SAVE_DB_VERSION).toBe(2);
      expect(SAVE_DB_NAME).toBe("horden-save");
    } finally {
      db.close();
    }
  });

  it("refuses a database a foreign writer bumped past this build (the §6.4 newer-refusal at storage level)", async () => {
    const factory = freshIndexedDb();
    // First establish the legit 9-store v2 schema…
    const legit = await openSaveDb();
    legit.close();
    // …then have a foreign writer add a TENTH store and bump to version 3.
    const foreign = await rawOpen(factory, 3, (db) => {
      db.createObjectStore("extra_store");
    });
    expect(Array.from(foreign.objectStoreNames)).toHaveLength(10);
    foreign.close();

    // openSaveDb asks for version 2: IndexedDB itself refuses a downgrade
    // (VersionError) — the adapter cannot silently accept the foreign set.
    await expect(openSaveDb()).rejects.toThrow();
  });
});

describe("reopen idempotence", () => {
  it("reopening preserves bytes and the nine-store set (no upgrade re-runs, no re-creation)", async () => {
    await writeRecord("profile", SAVE_LOCAL_KEY, "first-bytes");
    const db1 = await openSaveDb();
    db1.close();

    const db2 = await openSaveDb();
    try {
      expect(Array.from(db2.objectStoreNames).sort()).toEqual(DOC_TABLE_STORES);
      expect(db2.version).toBe(2);
    } finally {
      db2.close();
    }
    expect(await readRecord("profile", SAVE_LOCAL_KEY)).toBe("first-bytes");
  });

  it("two concurrent opens both resolve and both see the nine stores (upgrade runs at most once)", async () => {
    const [a, b] = await Promise.all([openSaveDb(), openSaveDb()]);
    try {
      for (const db of [a, b]) {
        expect(Array.from(db.objectStoreNames).sort()).toEqual(DOC_TABLE_STORES);
      }
    } finally {
      a.close();
      b.close();
    }
  });
});

describe("version 1 → 2 upgrade (12-save.md §17)", () => {
  it("adds the two history stores to a version 1 database and keeps its records", async () => {
    const factory = freshIndexedDb();
    const v1 = await rawOpen(factory, 1, (db) => {
      for (const name of DOC_TABLE_STORES) {
        if (name.startsWith("history")) continue;
        db.createObjectStore(name, { autoIncrement: DOC_TABLE_AUTO_INCREMENT[name] === true });
      }
    });
    await new Promise<void>((resolve, reject) => {
      const tx = v1.transaction("profile", "readwrite");
      tx.objectStore("profile").put("v1-bytes", SAVE_LOCAL_KEY);
      tx.addEventListener("complete", () => resolve());
      tx.addEventListener("error", () => reject(tx.error));
    });
    v1.close();

    const db = await openSaveDb();
    try {
      expect(db.version).toBe(2);
      expect(Array.from(db.objectStoreNames).sort()).toEqual(DOC_TABLE_STORES);
    } finally {
      db.close();
    }
    expect(await readRecord("profile", SAVE_LOCAL_KEY)).toBe("v1-bytes");
  });
});
