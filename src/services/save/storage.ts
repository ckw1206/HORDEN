/**
 * `services/save/storage.ts` — the storage-level API over the nine stores of
 * `12-save.md` §3.2 (`12-save.md`). L3; it imports only `./idb` (the
 * sanctioned `idb` edge, `12-save.md`) and its own declarations. No
 * validators, no envelope logic, no F-classes — those are `validate.ts` /
 * `envelope.ts` / `save-service.ts` (T2/T4), above this seam. §13.1's shape is
 * honoured: "The storage adapter is the seam… depends on a `StorageAdapter`
 * interface (open, get, put, `readwrite` transaction, delete), not on
 * `indexedDB` directly" (`12-save.md`); this module is that adapter.
 *
 * **Record value representation.** Every
 * record value crossing this seam is an opaque `string` — the envelope's JSON
 * text — in and out. The doc's text pins the read/decode split, not an
 * object store of structured records: §7.1 step 1 reads the raw record where
 * "**Nothing is parsed or trusted yet**" (`12-save.md`) and only step 2
 * "**Decode** the envelope" (`12-save.md`); §9.1's first detector is the
 * stored value "not **parseable** as an envelope" (`12-save.md`); §6.4's
 * non-overwrite contract speaks of the on-disk record "left **byte-for-byte**
 * untouched" (`12-save.md`). A structured-cloned object needs no parse
 * step and no byte vocabulary, so the text is followed as pinning a string.
 * This is the smallest reversible option (`AGENTS.md` §8): raw re-read is a byte
 * comparison (`readRaw` below), and the layering never JSON-parses — the
 * values are opaque here.
 *
 * **The non-overwrite contract (`12-save.md`, F4/F5 `12-save.md`,
 * §9.3 `12-save.md`).** Refusal is decided above this layer: F4/F5 mean
 * the caller *does not call a write*. What this layer guarantees is that a
 * record it is not told to write is never touched — reads interpret nothing
 * and write nothing, and an aborted transaction leaves "neither store
 * modified" (`12-save.md`), asserted by `readRaw` re-reads in
 * `tests/save/storage/transactions.test.ts`.
 *
 * **First-write rotation detail.** §8.3's illustrative order
 * is get → `put(old)` into the backup → `put(next)` (`12-save.md`).
 * The literal `put(old)` on the very first write (no previous record) would
 * store `undefined` into the backup slot — a record holding no value. §9.2
 * says the backup "always holds the **immediately previous committed**
 * profile" (`12-save.md`); with no previous value there is nothing to
 * hold, so `writeWithBackup` skips the promote when `old` is `undefined`.
 * `has()` on a backup store then means "a real previous value exists".
 */

import {
  openSaveDb,
  SAVE_DB_NAME,
  SAVE_DB_VERSION,
  SAVE_LOCAL_KEY,
  SAVE_QUARANTINE_MAX,
  SAVE_STORE_NAMES,
  type IDBPDatabase,
  type IDBPTransaction,
  type SaveStoreName,
} from "./idb";

/* ------------------------------------------------------------------ *
 * store categories (12-save.md)                               *
 * ------------------------------------------------------------------ */

export {
  openSaveDb,
  SAVE_DB_NAME,
  SAVE_DB_VERSION,
  SAVE_LOCAL_KEY,
  SAVE_QUARANTINE_MAX,
  SAVE_STORE_NAMES,
};
export type { IDBPTransaction, SaveStoreName };

/** The six stores whose single record key is `"local"` (`12-save.md` §3.2, §17). */
export const FIXED_KEY_STORES = [
  "profile",
  "profile_backup",
  "settings",
  "settings_backup",
  "history",
  "history_backup",
] as const;
export type FixedKeyStore = (typeof FIXED_KEY_STORES)[number];

/**
 * The two character stores, keyed by the character **content id as a plain
 * string** (S3.3.3, `12-save.md`: "consumes the id as a plain string";
 * no id-brand type exists — same precedent as `unlocksEarned: readonly
 * string[]`, `src/sim/progression/run-result.ts`).
 */
export const CHARACTER_STORES = ["characters", "characters_backup"] as const;
export type CharacterStore = (typeof CHARACTER_STORES)[number];

/** The eight record stores — everything except `quarantine`. */
export const RECORD_STORES: readonly SaveStoreName[] = [...FIXED_KEY_STORES, ...CHARACTER_STORES];
export type RecordStore = FixedKeyStore | CharacterStore;

/** The one auto-increment store (`12-save.md`). */
export const QUARANTINE_STORE = "quarantine" as const;

/** The stores a caller writes *through* a backup rotation (§9.2). */
export const PRIMARY_STORES = ["profile", "settings", "characters", "history"] as const;
export type PrimaryStore = (typeof PRIMARY_STORES)[number];

/** The one-deep backup slot paired with each primary store (§9.2, §9.6). */
export const BACKUP_OF = {
  profile: "profile_backup",
  settings: "settings_backup",
  characters: "characters_backup",
  history: "history_backup",
} as const satisfies Record<PrimaryStore, FixedKeyStore | CharacterStore>;

/* ------------------------------------------------------------------ *
 * typed errors — illegal inputs fail loudly (AGENTS §6, both axes)     *
 * ------------------------------------------------------------------ */

/** Discriminants for `SaveStorageError`; callers branch on `.kind`. */
export type SaveStorageErrorKind =
  | "unknown-store"
  | "invalid-store-list"
  | "invalid-mode"
  | "invalid-key"
  | "invalid-record"
  | "unexpected-stored-value";

/** Every contract violation this layer raises, with the design line cited. */
export class SaveStorageError extends Error {
  readonly kind: SaveStorageErrorKind;

  constructor(kind: SaveStorageErrorKind, message: string) {
    super(`[services/save/storage] ${message}`);
    this.name = "SaveStorageError";
    this.kind = kind;
  }
}

function assertStoreName(name: SaveStoreName): SaveStoreName {
  if (!(SAVE_STORE_NAMES as readonly string[]).includes(name)) {
    throw new SaveStorageError(
      "unknown-store",
      `"${String(name)}" is not one of the nine stores of 12-save.md §3.2 ` +
        `(${SAVE_STORE_NAMES.join(", ")})`,
    );
  }
  return name;
}

function assertRecordStore(store: RecordStore): RecordStore {
  if (!(RECORD_STORES as readonly string[]).includes(store)) {
    throw new SaveStorageError(
      "unknown-store",
      `"${String(store)}" is not one of the eight record stores ` +
        `(quarantine is not a record store; 12-save.md §3.2)`,
    );
  }
  return store;
}

function assertPrimaryStore(store: PrimaryStore): PrimaryStore {
  if (!(PRIMARY_STORES as readonly string[]).includes(store)) {
    throw new SaveStorageError(
      "unknown-store",
      `"${String(store)}" is not a primary store (profile | settings | characters | history; ` +
        `a backup store is written only by rotation, 12-save.md §8.5)`,
    );
  }
  return store;
}

/**
 * Per-store key validation, both directions: wrong TYPE (`12-save.md`
 * keys are strings; `12-save.md` keys are auto-increment integers) and
 * wrong VALUE (the six fixed stores take only `"local"`, `12-save.md`).
 * Character stores accept any string content id — including `"__proto__"`,
 * `""` and unicode ids — because the key is passed through to IndexedDB,
 * never used as an object property (§3.3.3's keying decision).
 */
function assertKeyFor(store: SaveStoreName, key: IDBValidKey): IDBValidKey {
  if (store === QUARANTINE_STORE) {
    if (typeof key !== "number" || !Number.isInteger(key)) {
      throw new SaveStorageError(
        "invalid-key",
        `the quarantine store is keyed by auto-increment integers (12-save.md §3.2); ` +
          `got ${typeof key} ${String(key)}`,
      );
    }
    return key;
  }
  if (typeof key !== "string") {
    throw new SaveStorageError(
      "invalid-key",
      `the ${store} store is keyed by string (12-save.md §3.2, S3.3.3 12-save.md §3.3.2); ` +
        `got ${typeof key}`,
    );
  }
  if ((FIXED_KEY_STORES as readonly string[]).includes(store) && key !== SAVE_LOCAL_KEY) {
    throw new SaveStorageError(
      "invalid-key",
      `the ${store} store has one fixed key "${SAVE_LOCAL_KEY}" (12-save.md §3.2); got "${key}"`,
    );
  }
  return key;
}

/** Record values are opaque strings in — the opaque-string representation's input side. */
function assertRecordValue(value: string): string {
  if (typeof value !== "string") {
    throw new SaveStorageError(
      "invalid-record",
      `record values are opaque strings (envelope JSON text; storage never receives ` +
        `parsed objects) — got ${typeof value}`,
    );
  }
  return value;
}

function assertStoreList(storeNames: readonly SaveStoreName[]): readonly SaveStoreName[] {
  if (storeNames.length === 0) {
    throw new SaveStorageError("invalid-store-list", "a transaction needs at least one store");
  }
  const unique = new Set<SaveStoreName>();
  for (const name of storeNames) {
    assertStoreName(name);
    if (unique.has(name)) {
      throw new SaveStorageError(
        "invalid-store-list",
        `duplicate store "${name}" — list each store once`,
      );
    }
    unique.add(name);
  }
  return storeNames;
}

/* ------------------------------------------------------------------ *
 * the one cached connection                                            *
 * ------------------------------------------------------------------ */

/**
 * The save layer's single cached connection (charter §6.2 puts the IndexedDB
 * lifecycle in this layer; `12-save.md` §3.2 is one database). Opened
 * on the layer's first operation, reused by every operation after it, and
 * dropped by the first of: `closeSaveDb()` (teardown), the `versionchange`
 * step-down wired in `idb.ts`, a forced `close` event, or a factory swap.
 * Every drop reopens on the next operation — transparently, lazily, and
 * through the current factory — so no operation ever needs the handle's age.
 * What is per-operation stays per-operation: transactions (§8.3's atomic
 * units), never connections.
 */
let cachedDb: Promise<IDBPDatabase> | null = null;

/**
 * The `indexedDB` global the cached connection was opened through. The cache
 * belongs to that origin: if the global has since moved (a new `IDBFactory`
 * installed), the handle reads bytes the current origin does not hold and
 * must be replaced. `IDBDatabase.factory` answers the same question per the
 * spec, but this suite's IndexedDB implementation (fake-indexeddb) does not
 * expose it, so the rule is enforced from the open side, where both
 * environments agree.
 */
let cachedFactory: IDBFactory | null = null;

/** The database the layer opens: `SAVE_DB_NAME` unless the app picked another (D-707). */
let selectedDbName = SAVE_DB_NAME;

/**
 * Picks the database every later operation uses: one per signed-in account and one for the
 * signed-out player (`17-backend-and-services.md` §9.8). A change drops the cached connection.
 */
export function selectSaveDatabase(name: string): void {
  if (name === selectedDbName) return;
  selectedDbName = name;
  void closeSaveDb();
}

/** The connection for the CURRENT `indexedDB`, opening it if none is cached. */
async function cachedOpenDb(): Promise<IDBPDatabase> {
  const current = cachedDb;
  if (current !== null) {
    let db: IDBPDatabase;
    try {
      db = await current;
    } catch {
      // A failed open left no handle; the next attempt starts fresh.
      if (cachedDb === current) {
        cachedDb = null;
        cachedFactory = null;
      }
      return cachedOpenDb();
    }
    if (cachedFactory === globalThis.indexedDB) return db;
    // `indexedDB` was replaced — the cached handle belongs to another origin.
    // It closes and the open below runs through the current factory.
    db.close();
    if (cachedDb === current) {
      cachedDb = null;
      cachedFactory = null;
    }
  }
  cachedFactory = globalThis.indexedDB;
  const opening = openSaveDb(selectedDbName);
  cachedDb = opening;
  try {
    const db = await opening;
    // Two retirements during use, each forgetting the cache in the same
    // event dispatch. `versionchange`: another connection asked for an
    // upgrade or a delete — `idb.ts` steps this handle down with `close()`,
    // and an explicit close fires no further event, so the cache cannot wait
    // for one and must drop the handle here. `close`: a forced termination
    // (a browser kill) retires the handle under us. Either way the next
    // operation reopens instead of touching a dead handle; closes
    // originating in this layer (`closeSaveDb`, the factory check) clear the
    // cache themselves.
    db.addEventListener("versionchange", () => {
      if (cachedDb === opening) {
        cachedDb = null;
        cachedFactory = null;
      }
    });
    db.addEventListener("close", () => {
      if (cachedDb === opening) {
        cachedDb = null;
        cachedFactory = null;
      }
    });
    return db;
  } catch (error) {
    if (cachedDb === opening) {
      cachedDb = null;
      cachedFactory = null;
    }
    throw error;
  }
}

/**
 * Close the layer's cached connection (teardown — charter §6.2; the app
 * reaches it through `SaveService.dispose`). Later operations open a fresh
 * connection on demand; a double close or a close before the first open is a
 * no-op. No write holds a handle of its own — every path runs through
 * `cachedOpenDb` — so closing here strands nothing in flight.
 */
export async function closeSaveDb(): Promise<void> {
  const opening = cachedDb;
  cachedDb = null;
  cachedFactory = null;
  if (opening === null) return;
  const db = await opening.catch(() => null);
  db?.close();
}

/* ------------------------------------------------------------------ *
 * the multi-store transaction primitive                                *
 * ------------------------------------------------------------------ */

/** Modes this layer exposes. `versionchange` belongs to `openSaveDb` alone. */
export type SaveTxMode = "readonly" | "readwrite";

/** The wrapped transaction a `runTx` callback receives. */
export type SaveTx<Mode extends SaveTxMode> = IDBPTransaction<unknown, string[], Mode>;

/**
 * Run `fn` inside ONE IndexedDB transaction spanning `storeNames`, so a
 * caller can write two stores atomically — the settle path needs
 * "`lastSettledRunId` … written **inside the same transaction** as the
 * balance/unlocks/stats it settles … never … in a separate transaction"
 * (`12-save.md`, §11.1) plus a quarantine copy in the same commit, and
 * the §8.3 rotation order needs primary+backup in one transaction
 * (`12-save.md`). The store list is a list — any subset of the
 * nine, so `["profile", "quarantine"]` is expressible.
 *
 * Contract:
 * - `fn` MUST await every request it starts (the usual IndexedDB rule: the
 *   transaction auto-commits when its request list drains).
 * - If `fn` throws while the transaction is still active, the transaction is
 *   **aborted** — "If the transaction is interrupted anywhere in steps 1–3,
 *   it aborts and **neither** store is modified" (`12-save.md`) — and the
 *   original error is re-thrown unchanged. (If the transaction already
 *   auto-committed — possible only when `fn` awaited something outside
 *   IndexedDB — there is nothing left to abort; the abort attempt is swallowed
 *   but the error is still re-thrown, never silenced.)
 * - Resolution means the transaction **committed**: `fn`'s result is returned
 *   only after `tx.done` resolves (§8.3 step 4, "commit — all or nothing").
 */
export async function runTx<Mode extends SaveTxMode, R>(
  storeNames: readonly SaveStoreName[],
  mode: Mode,
  fn: (tx: SaveTx<Mode>) => R | Promise<R>,
): Promise<R> {
  const names = assertStoreList(storeNames);
  if (mode !== "readonly" && mode !== "readwrite") {
    throw new SaveStorageError("invalid-mode", `"${String(mode)}" is not readonly|readwrite`);
  }
  const db = await cachedOpenDb();
  const tx = db.transaction(names as string[], mode);
  try {
    const result = await fn(tx);
    await tx.done; // commit — §8.3 step 4 (12-save.md §8.1.2)
    return result;
  } catch (error) {
    try {
      tx.abort();
    } catch {
      // Already committed or already aborted — nothing left to roll back.
    }
    // idb's tx.done rejects with the AbortError; the caller already holds
    // the real cause, so swallow the derivative rejection.
    tx.done.catch(() => undefined);
    throw error;
  }
}

/* ------------------------------------------------------------------ *
 * opaque record reads/writes for the six record stores                 *
 * ------------------------------------------------------------------ */

/** Stored values are opaque; anything other than string|undefined is foreign. */
function checkStored(raw: unknown, store: SaveStoreName, key: IDBValidKey): string | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw !== "string") {
    throw new SaveStorageError(
      "unexpected-stored-value",
      `the stored value for ${store} / ${String(key)} is ${typeof raw}, not the ` +
        `opaque string this adapter writes (a foreign writer?)`,
    );
  }
  return raw;
}

/** Read one record's opaque value; `undefined` = absent (F1's input, §7.3). */
export async function readRecord(
  store: RecordStore,
  key: IDBValidKey,
): Promise<string | undefined> {
  const target = assertRecordStore(store);
  const recordKey = assertKeyFor(target, key);
  const raw = await runTx([target], "readonly", async (tx) =>
    tx.objectStore(target).get(recordKey),
  );
  return checkStored(raw, target, recordKey);
}

/** True iff a record exists — never reads its value. */
export async function hasRecord(store: RecordStore, key: IDBValidKey): Promise<boolean> {
  const target = assertRecordStore(store);
  const recordKey = assertKeyFor(target, key);
  const count = await runTx([target], "readonly", async (tx) =>
    tx.objectStore(target).count(recordKey),
  );
  return count > 0;
}

/**
 * Overwrite one record's value WITHOUT touching any backup slot. Write
 * *policy* (when rotation happens, §8.1/§9.2) belongs to `save-service`
 * (T4); most callers want `writeWithBackup`. This is the bare store
 * primitive (e.g. a fresh default written after a quarantined F6).
 */
export async function writeRecord(
  store: RecordStore,
  key: IDBValidKey,
  value: string,
): Promise<void> {
  const target = assertRecordStore(store);
  const recordKey = assertKeyFor(target, key);
  const next = assertRecordValue(value);
  await runTx([target], "readwrite", async (tx) => {
    await tx.objectStore(target).put(next, recordKey);
  });
}

/** Delete one record. Deleting an absent record is a no-op (IDB semantics). */
export async function deleteRecord(store: RecordStore, key: IDBValidKey): Promise<void> {
  const target = assertRecordStore(store);
  const recordKey = assertKeyFor(target, key);
  await runTx([target], "readwrite", async (tx) => {
    await tx.objectStore(target).delete(recordKey);
  });
}

/**
 * Read a stored value with **zero** interpretation — no type check, no
 * parse, for all nine stores (including `quarantine`, integer-keyed). The
 * gate's "original record left byte-for-byte untouched" assertions
 * (`12-save.md`, F4/F5 non-overwrite) re-read through this function.
 * Validation is confined to the store/key (illegal addressing still fails
 * loudly); the returned value is whatever IndexedDB holds.
 */
export async function readRaw(store: SaveStoreName, key: IDBValidKey): Promise<unknown> {
  const target = assertStoreName(store);
  const recordKey = assertKeyFor(target, key);
  return runTx([target], "readonly", async (tx) => tx.objectStore(target).get(recordKey));
}

/* ------------------------------------------------------------------ *
 * one-deep backup rotation (§8.3, §9.2, §9.6)                          *
 * ------------------------------------------------------------------ */

/**
 * Write `value` into `store[key]` and promote the displaced record into the
 * paired `*_backup` slot — in ONE transaction, in §8.3's order:
 *
 * ```
 * old = await store.get(key)             // 1. current (pre-write) value
 * await backup.put(old, key)             // 2. promote it (skipped if no old — header)
 * await store.put(next, key)             // 3. write the new record
 * await tx.done                          // 4. commit — all or nothing
 * ```
 *
 * (`12-save.md`; per-key for characters, §3.3.2 `12-save.md`
 * and §9.6 `12-save.md`.) If the transaction is interrupted at any
 * point, NEITHER store is modified (`12-save.md`) — the abort test in
 * `tests/save/storage/transactions.test.ts` proves it by raw re-read.
 */
export async function writeWithBackup(
  store: PrimaryStore,
  key: IDBValidKey,
  value: string,
): Promise<void> {
  const target = assertPrimaryStore(store);
  const recordKey = assertKeyFor(target, key);
  const next = assertRecordValue(value);
  const backup = BACKUP_OF[target];
  await runTx([target, backup], "readwrite", async (tx) => {
    const previous = await tx.objectStore(target).get(recordKey); // 1
    if (previous !== undefined) {
      await tx.objectStore(backup).put(previous, recordKey); // 2 (header: undefined-skip)
    }
    await tx.objectStore(target).put(next, recordKey); // 3
  }); // 4 — runTx awaits the commit
}

/* ------------------------------------------------------------------ *
 * quarantine (§9.3, §3.2 quarantine cap, §9.6)                          *
 * ------------------------------------------------------------------ */

/**
 * What a quarantine record holds: "a rejected envelope plus `{ reason, at }`"
 * (`12-save.md`, §9.3 `12-save.md`). `record` is the rejected bytes
 * verbatim — an opaque string, never re-encoded; `at` is the copy time
 * (wall-clock at L3 is legal — `12-save.md` puts wall-clock stamps in
 * this layer's records; the sim never reads them, R-16.3).
 */
export interface QuarantineEntry {
  readonly record: string;
  readonly reason: string;
  readonly at: number;
}

/** One quarantined entry with its auto-increment key. */
export interface QuarantineItem {
  readonly key: number;
  readonly entry: QuarantineEntry;
}

function asAutoKey(value: unknown, what: string): number {
  if (typeof value !== "number") {
    throw new SaveStorageError(
      "unexpected-stored-value",
      `${what} should carry an auto-increment integer key (12-save.md §3.2); got ${typeof value}`,
    );
  }
  return value;
}

/**
 * Runtime shape check on the quarantine-LIST read path (`checkStored` is its
 * sibling on the record-read path — same refusal style). Every other typed
 * read refuses a foreign value; a bare `as QuarantineEntry` would launder
 * one. The shape is exactly what `quarantineAdd` itself writes (below):
 * an object with `record: string` (the rejected bytes verbatim,
 * `12-save.md`), `reason: string` and `at: number` finite
 * (`12-save.md`).
 *
 * **Why `reason` is typed-checked, not enum-checked.** The doc owns the
 * reason vocabulary, and what it owns is: one named legal value
 * (`reason: "migration_failed"`, `12-save.md`) inside the F-class set
 * (§9.3 step 3 quarantines F2-with-bad-backup/F4/F5/F6, `12-save.md`,
 * §9.6 `12-save.md`) — it pins **no closed string list**, and
 * `quarantineAdd` therefore accepts any string reason (the sanctioned
 * axis its tests assert). A narrower read check would refuse entries this
 * adapter legally wrote — the one-directional-test trap (AGENTS §6), and a
 * behavior change to the correct path. Unknown EXTRA fields are ignored,
 * never refused — the §7.4 read rule (`12-save.md`).
 */
function checkQuarantineEntry(value: unknown, key: IDBValidKey): QuarantineEntry {
  const shapeOk =
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    typeof (value as Partial<QuarantineEntry>).record === "string" &&
    typeof (value as Partial<QuarantineEntry>).reason === "string" &&
    typeof (value as Partial<QuarantineEntry>).at === "number" &&
    Number.isFinite((value as QuarantineEntry).at);
  if (!shapeOk) {
    const got =
      value === null
        ? "null"
        : Array.isArray(value)
          ? "an array"
          : typeof value === "object"
            ? "an object without the { record, reason, at } shape"
            : `a ${typeof value}`;
    throw new SaveStorageError(
      "unexpected-stored-value",
      `the stored value for ${QUARANTINE_STORE} / ${String(key)} is ${got}, not a ` +
        `{ record: string, reason: string, at: finite number } entry (12-save.md §3.2, ` +
        `:1022; a foreign writer?)`,
    );
  }
  return value as QuarantineEntry;
}

/**
 * Copy a rejected record into `quarantine` with `{ reason, at }` (§9.3 step
 * 3, `12-save.md`) and enforce the cap in the SAME transaction: at most
 * `SAVE_QUARANTINE_MAX = 3` entries are retained, oldest evicted
 * (`12-save.md`). Auto-increment keys ascend with insertion
 * (`12-save.md`), so key order IS insertion order IS FIFO — eviction
 * deletes the lowest keys first. Returns the new entry's key (its identity
 * in eviction assertions).
 */
export async function quarantineAdd(record: string, reason: string): Promise<number> {
  const rejected = assertRecordValue(record);
  if (typeof reason !== "string") {
    throw new SaveStorageError(
      "invalid-record",
      `quarantine reason must be a string, got ${typeof reason}`,
    );
  }
  return runTx([QUARANTINE_STORE], "readwrite", async (tx) => {
    const store = tx.objectStore(QUARANTINE_STORE);
    const entry: QuarantineEntry = { record: rejected, reason, at: Date.now() };
    const key = asAutoKey(await store.add(entry), "a quarantined record");
    const keys = await store.getAllKeys();
    if (keys.length > SAVE_QUARANTINE_MAX) {
      // keys are ascending (auto-increment); the excess is the OLDEST prefix.
      for (const stale of keys.slice(0, keys.length - SAVE_QUARANTINE_MAX)) {
        await store.delete(stale);
      }
    }
    return key;
  });
}

/** Every retained entry, oldest first (key order = insertion order, FIFO). */
export async function quarantineList(): Promise<QuarantineItem[]> {
  const { values, keys } = await runTx([QUARANTINE_STORE], "readonly", async (tx) => {
    const store = tx.objectStore(QUARANTINE_STORE);
    const [values, keys] = await Promise.all([store.getAll(), store.getAllKeys()]);
    return { values, keys };
  });
  return keys.map((key, i) => {
    const value = values[i];
    if (value === undefined) {
      throw new SaveStorageError(
        "unexpected-stored-value",
        `key ${String(key)} has no value — getAll/getAllKeys disagreed`,
      );
    }
    return { key: asAutoKey(key, "a quarantined record"), entry: checkQuarantineEntry(value, key) };
  });
}

/** How many entries are retained (never above `SAVE_QUARANTINE_MAX`, §3.2). */
export async function quarantineCount(): Promise<number> {
  return runTx([QUARANTINE_STORE], "readonly", async (tx) =>
    tx.objectStore(QUARANTINE_STORE).count(),
  );
}
