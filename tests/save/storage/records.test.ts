/**
 * `tests/save/storage/records.test.ts` — the opaque record surface for the
 * six record stores (read/write/has/delete, `readRaw`), the JSON-string
 * representation ruling (opaque strings survive untouched — including `"`
 * quoting, emoji and a lone `\uD800`), and BOTH directions per AGENTS §6:
 * sanctioned inputs pass, illegal inputs fail loudly with typed errors
 * (`SaveStorageError` kinds), and character-store keys are arbitrary strings
 * (S3.3.3, `12-save.md:282`) with no prototype pollution on write or read.
 *
 * The non-overwrite half of the F4/F5 contract (`12-save.md:656`,
 * `12-save.md:852-853`) rests on this: reads never write, and what storage is
 * not told to touch stays byte-identical under a `readRaw` re-read.
 */

import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";

import {
  deleteRecord,
  hasRecord,
  openSaveDb,
  readRaw,
  readRecord,
  SaveStorageError,
  SAVE_LOCAL_KEY,
  writeRecord,
  writeWithBackup,
  type RecordStore,
  type SaveStorageErrorKind,
  type SaveStoreName,
} from "@/services/save/storage";
import { freshIndexedDb, rawOpen } from "./db-env";

beforeEach(() => {
  freshIndexedDb();
});

/** Assert a rejection is a SaveStorageError of the expected kind. */
async function expectStorageError(
  kind: SaveStorageErrorKind,
  operation: () => Promise<unknown>,
): Promise<void> {
  let caught: unknown = null;
  try {
    await operation();
  } catch (error) {
    caught = error;
  }
  expect(caught, `expected a rejection of kind "${kind}"`).toBeInstanceOf(SaveStorageError);
  expect((caught as SaveStorageError).kind).toBe(kind);
}

/* ------------------------------------------------------------------ *
 * round-trips: opaque values, all six record stores                    *
 * ------------------------------------------------------------------ */

describe("record round-trip — values are opaque strings in and out", () => {
  it("round-trips through every record store with its sanctioned key", async () => {
    const cases: ReadonlyArray<readonly [RecordStore, string]> = [
      ["profile", SAVE_LOCAL_KEY], // 12-save.md:237, :245
      ["profile_backup", SAVE_LOCAL_KEY], // :238
      ["settings", SAVE_LOCAL_KEY], // :239, :245
      ["settings_backup", SAVE_LOCAL_KEY], // :240
      ["characters", "emberling"], // :242 — content id (S3.3.3 :282)
      ["characters_backup", "emberling"], // :243
    ];
    for (const [store, key] of cases) {
      const value = `{"marker":"${store}"} — opaque`;
      await writeRecord(store, key, value);
      expect(await readRecord(store, key), store).toBe(value);
      expect(await readRaw(store, key), store).toBe(value);
    }
  });

  it("does not mangle quotes, emoji or a lone surrogate — the bytes survive verbatim", async () => {
    const hostile =
      'He said "envelope" — 龍の塔 😀 lone:\uD800 tail' +
      '\n\ttab, \u0000 NUL, and a JSON-looking fake: {"integrity":"0000000000000000"}';
    await writeRecord("profile", SAVE_LOCAL_KEY, hostile);
    // === on strings is a content comparison: this is the byte-identity.
    expect(await readRecord("profile", SAVE_LOCAL_KEY)).toBe(hostile);
    expect(await readRaw("profile", SAVE_LOCAL_KEY)).toBe(hostile);
  });

  it("stores and returns the empty string as a value, and undefined for an absent record", async () => {
    await writeRecord("settings", SAVE_LOCAL_KEY, "");
    expect(await readRecord("settings", SAVE_LOCAL_KEY)).toBe("");
    expect(await hasRecord("settings", SAVE_LOCAL_KEY)).toBe(true);
    expect(await readRecord("settings_backup", SAVE_LOCAL_KEY)).toBeUndefined();
    expect(await readRaw("profile", SAVE_LOCAL_KEY)).toBeUndefined();
    expect(await hasRecord("profile", SAVE_LOCAL_KEY)).toBe(false);
  });

  it("delete removes and has flips; deleting an absent record is a no-op", async () => {
    await writeRecord("characters", "aquafin", "v1");
    expect(await hasRecord("characters", "aquafin")).toBe(true);
    await deleteRecord("characters", "aquafin");
    expect(await hasRecord("characters", "aquafin")).toBe(false);
    expect(await readRecord("characters", "aquafin")).toBeUndefined();
    await deleteRecord("characters", "aquafin"); // absent — must not throw
    expect(await hasRecord("characters", "aquafin")).toBe(false);
  });

  it("reads never write: a readRaw re-read leaves the bytes identical (§6.4/§7.1 read side)", async () => {
    const bytes = '{"saveVersion":"2.0","payload":{"essenceBalance":742}}';
    await writeRecord("profile", SAVE_LOCAL_KEY, bytes);
    for (let i = 0; i < 3; i += 1) {
      expect(await readRaw("profile", SAVE_LOCAL_KEY)).toBe(bytes);
      expect(await readRecord("profile", SAVE_LOCAL_KEY)).toBe(bytes);
      expect(await hasRecord("profile", SAVE_LOCAL_KEY)).toBe(true);
    }
    // A missing record read stays missing — reads fabricate nothing (F1).
    expect(await readRaw("characters", "thornback")).toBeUndefined();
  });
});

/* ------------------------------------------------------------------ *
 * characters stores: arbitrary string keys, no prototype pollution     *
 * ------------------------------------------------------------------ */

describe("characters stores — content ids are plain strings (S3.3.3, 12-save.md:282)", () => {
  it("keys by arbitrary content-id strings incl. empty, deep path, unicode and long ids", async () => {
    const ids = ["", "a/b/c", "ключ_🐉_emberling", "x".repeat(512), "emberling"];
    for (const id of ids) {
      await writeRecord("characters", id, `payload-for:${id || "<empty>"}`);
    }
    for (const id of ids) {
      expect(await readRecord("characters", id)).toBe(`payload-for:${id || "<empty>"}`);
      expect(await hasRecord("characters", id)).toBe(true);
    }
  });

  it("__proto__ / constructor / toString keys store and read without touching Object.prototype", async () => {
    const prototypeBefore = Object.getPrototypeOf(Object.prototype);
    const ownBefore = Object.getOwnPropertyNames(Object.prototype).slice().sort();

    for (const poison of ["__proto__", "constructor", "toString", "__defineGetter__"]) {
      await writeRecord("characters", poison, `stored:${poison}`);
      expect(await readRecord("characters", poison)).toBe(`stored:${poison}`);
      expect(await hasRecord("characters", poison)).toBe(true);
      // readRaw too — the raw door must be equally immune.
      expect(await readRaw("characters", poison)).toBe(`stored:${poison}`);
    }
    // Rotation must be poison-proof as well (§3.3.2 per-key, 12-save.md:264-272).
    await writeWithBackup("characters", "__proto__", "rotated");
    expect(await readRecord("characters", "__proto__")).toBe("rotated");
    expect(await readRecord("characters_backup", "__proto__")).toBe("stored:__proto__");

    // No pollution on write OR read: Object.prototype is byte-for-byte itself.
    expect(Object.getPrototypeOf(Object.prototype)).toBe(prototypeBefore);
    expect(Object.getOwnPropertyNames(Object.prototype).slice().sort()).toEqual(ownBefore);
    const innocent: Record<string, unknown> = {};
    expect(Object.getPrototypeOf(innocent)).toBe(Object.prototype);
    expect(innocent["__proto__"] === undefined || typeof innocent["__proto__"] === "object").toBe(
      true,
    );
  });
});

/* ------------------------------------------------------------------ *
 * illegal inputs fail loudly — typed errors, both axes                 *
 * ------------------------------------------------------------------ */

describe("typed errors — illegal addressing and values are rejected loudly", () => {
  it("rejects unknown store names on every door (12-save.md:237-243 is closed)", async () => {
    const bogus = "not_a_store" as SaveStoreName;
    await expectStorageError("unknown-store", () => readRecord(bogus as RecordStore, "x"));
    await expectStorageError("unknown-store", () => writeRecord(bogus as RecordStore, "x", "v"));
    await expectStorageError("unknown-store", () => hasRecord(bogus as RecordStore, "x"));
    await expectStorageError("unknown-store", () => deleteRecord(bogus as RecordStore, "x"));
    await expectStorageError("unknown-store", () => readRaw(bogus, "x"));
    await expectStorageError("unknown-store", () => writeWithBackup(bogus as never, "x", "v"));
  });

  it("rejects quarantine through the record doors — it is not a record store (12-save.md:241)", async () => {
    await expectStorageError("unknown-store", () =>
      readRecord("quarantine" as unknown as RecordStore, 1),
    );
    await expectStorageError("unknown-store", () =>
      writeRecord("quarantine" as unknown as RecordStore, 1, "v"),
    );
  });

  it("rejects wrong key TYPES per store (strings for record stores, integers for quarantine)", async () => {
    await expectStorageError("invalid-key", () => readRecord("profile", 42));
    await expectStorageError("invalid-key", () => writeRecord("characters", 7, "v"));
    await expectStorageError("invalid-key", () => hasRecord("profile", new Date(0)));
    await expectStorageError("invalid-key", () => deleteRecord("characters", ["nested"]));
    // quarantine wants the auto-increment integer; "local" and 1.5 are both wrong.
    await expectStorageError("invalid-key", () => readRaw("quarantine", "local"));
    await expectStorageError("invalid-key", () => readRaw("quarantine", 1.5));
  });

  it('rejects wrong key VALUES: the four fixed stores take only "local" (12-save.md:245)', async () => {
    await expectStorageError("invalid-key", () => readRecord("profile", "profile"));
    await expectStorageError("invalid-key", () => writeRecord("settings_backup", "local ", "v"));
    // …while the character stores accept any string — see the round-trip suite.
    await writeRecord("characters", "local", "legal-content-id");
    expect(await readRecord("characters", "local")).toBe("legal-content-id");
  });

  it("rejects non-string record VALUES — storage never accepts a pre-parsed object", async () => {
    await expectStorageError("invalid-record", () =>
      writeRecord("profile", SAVE_LOCAL_KEY, 42 as unknown as string),
    );
    await expectStorageError("invalid-record", () =>
      writeRecord("profile", SAVE_LOCAL_KEY, { saveVersion: "1.1" } as unknown as string),
    );
    await expectStorageError("invalid-record", () =>
      writeWithBackup("profile", SAVE_LOCAL_KEY, undefined as unknown as string),
    );
    // And the store really was not written by the rejected attempts:
    expect(await hasRecord("profile", SAVE_LOCAL_KEY)).toBe(false);
  });

  it("flags a foreign stored value it never wrote (unexpected-stored-value on typed reads)", async () => {
    // Write a non-string value through the RAW factory (bypassing this
    // layer), then assert the typed read refuses to launder it, while
    // readRaw — zero interpretation by contract — still returns it verbatim.
    const factory = freshIndexedDb();
    const seed = await openSaveDb(); // create the legit v1 schema first
    seed.close();
    const raw = await rawOpen(factory, 1);
    const value = { foreign: true };
    await new Promise<void>((resolve, reject) => {
      const tx = raw.transaction("profile", "readwrite");
      tx.objectStore("profile").put(value, SAVE_LOCAL_KEY);
      tx.addEventListener("complete", () => resolve());
      tx.addEventListener("error", () => reject(tx.error));
      tx.addEventListener("abort", () => reject(tx.error));
    });
    raw.close();

    await expectStorageError("unexpected-stored-value", () =>
      readRecord("profile", SAVE_LOCAL_KEY),
    );
    // IndexedDB hands back a structured clone — identity is a value match.
    expect(await readRaw("profile", SAVE_LOCAL_KEY)).toEqual(value);
  });
});
