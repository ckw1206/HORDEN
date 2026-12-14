/**
 * Shared harness for `tests/save/service/**` — NOT a test file. Seeds real
 * envelope text (integrity computed by the PRODUCTION canonical+digest
 * functions, so a digest regression reds these tests too), swaps in a fresh
 * `IDBFactory` per test via db-env's helper (imported, not duplicated), and
 * installs prototype-level spies that observe what actually hit the database
 * — the §6.8 "clean load writes nothing" family of assertions must count
 * store operations, not trust the service's own bookkeeping.
 */

import "fake-indexeddb/auto";
import { canonicalPayload } from "@/services/save/canonical";
import { fnv1a64Hex } from "@/services/save/integrity";
import { SAVE_VERSION } from "@/services/save/migrations";
import { SaveService } from "@/services/save/save-service";
import { writeRecord, type RecordStore } from "@/services/save/storage";
import type { ProfileDoc } from "@/services/save/types";
import v10Fixture from "@/services/save/__fixtures__/profile_v1_0.json";
import v11Fixture from "@/services/save/__fixtures__/profile_v1_1.json";
import v12Fixture from "@/services/save/__fixtures__/profile_v1_2.json";
import v13Fixture from "@/services/save/__fixtures__/profile_v1_3.json";
import v14Fixture from "@/services/save/__fixtures__/profile_v1_4.json";
import v15Fixture from "@/services/save/__fixtures__/profile_v1_5.json";
import v16Fixture from "@/services/save/__fixtures__/profile_v1_6.json";
import v17Fixture from "@/services/save/__fixtures__/profile_v1_7.json";
import v18Fixture from "@/services/save/__fixtures__/profile_v1_8.json";
import v19Fixture from "@/services/save/__fixtures__/profile_v1_9.json";
import v110Fixture from "@/services/save/__fixtures__/profile_v1_10.json";
import v111Fixture from "@/services/save/__fixtures__/profile_v1_11.json";

export { freshIndexedDb } from "../storage/db-env";
export { clone, deepFreeze, makeProfile, makeResult } from "../meta/fixtures";

/** The v1.0 fixture envelope (legacy `…Unlocked` booleans — the chain's honest input). */
export const V10_ENVELOPE = v10Fixture as unknown as Record<string, unknown>;
/** The v1.1 envelope, parsed (its digest is `53ad3e1f8885690b`, pinned by the schema suite): the chain's input for the 1.1 → 1.2 step. */
export const V11_ENVELOPE = v11Fixture as unknown as Record<string, unknown>;
/** The 1.2 envelope, parsed (its digest is `557490fa0eab54eb`, pinned by the schema suite): the chain's input for the 1.2 → 1.3 step. */
export const V12_ENVELOPE = v12Fixture as unknown as Record<string, unknown>;
/** The golden current-version (1.3) envelope, parsed (its digest is `aaeeb2d3a860244a`, pinned by the schema suite). */
export const V13_ENVELOPE = v13Fixture as unknown as Record<string, unknown>;

/** The 1.4 profile payload: the chain's input for the 1.4 → 1.5 step. */
export const V14_PAYLOAD = (v14Fixture as unknown as { payload: ProfileDoc }).payload;

/** The 1.4 profile fixture: the chain's input for the 1.4 → 1.5 step. */
export const V14_ENVELOPE = v14Fixture as unknown as Record<string, unknown>;

/** The `1.5` profile fixture: the chain's input for the 1.5 → 1.6 step; its payload holds D2. */
export const V15_ENVELOPE = v15Fixture as unknown as Record<string, unknown>;

/** The `1.6` profile fixture: the 1.5 one with D2 and its `domainSchemas` entry dropped (R-15.15); the chain's input for the 1.6 → 1.7 step. */
export const V16_ENVELOPE = v16Fixture as unknown as Record<string, unknown>;

/** The `1.6` profile payload. */
export const V16_PAYLOAD = (v16Fixture as unknown as { payload: ProfileDoc }).payload;

/** The `1.7` profile fixture: the 1.6 one with the upgrade-risk fields (R-23.25–R-23.27); the chain's input for the 1.7 → 1.8 step. */
export const V17_ENVELOPE = v17Fixture as unknown as Record<string, unknown>;

/** The `1.7` profile payload. */
export const V17_PAYLOAD = (v17Fixture as unknown as { payload: ProfileDoc }).payload;

/** The `1.8` profile fixture: the 1.7 one with the awakening count (R-23.35); the chain's input for the 1.8 → 1.9 step. */
export const V18_ENVELOPE = v18Fixture as unknown as Record<string, unknown>;

/** The `1.8` profile payload. */
export const V18_PAYLOAD = (v18Fixture as unknown as { payload: ProfileDoc }).payload;

/** The `1.9` profile fixture: the 1.8 one with the two seal counts (R-23.37); the chain's input for the 1.9 → 1.10 step. */
export const V19_ENVELOPE = v19Fixture as unknown as Record<string, unknown>;

/** The `1.9` profile payload. */
export const V19_PAYLOAD = (v19Fixture as unknown as { payload: ProfileDoc }).payload;

/** The `1.10` profile fixture: the 1.9 one with the glyph list, its next uid and ink (R-23.40, R-23.41); the chain's input for the 1.10 → 1.11 step. */
export const V110_ENVELOPE = v110Fixture as unknown as Record<string, unknown>;

/** The `1.10` profile payload. */
export const V110_PAYLOAD = (v110Fixture as unknown as { payload: ProfileDoc }).payload;

/** The current build's profile fixture (`1.11`): the 1.10 one with the mastery map (R-23.43). */
export const V111_ENVELOPE = v111Fixture as unknown as Record<string, unknown>;

/** The current build's profile payload (`1.11`). */
export const V111_PAYLOAD = (v111Fixture as unknown as { payload: ProfileDoc }).payload;
export const V13_PAYLOAD = V13_ENVELOPE["payload"] as ProfileDoc;

/** The golden current-version envelope EXACTLY as the fixture holds it (byte-stable text for byte-identity asserts). */
export function goldenText(): string {
  return JSON.stringify(V111_ENVELOPE);
}

export interface PlantOptions {
  readonly saveVersion?: string;
  readonly contentVersion?: string;
  readonly createdAt?: number;
  readonly updatedAt?: number;
  /** Override the digest WITHOUT recomputing — for integrity-mismatch plants. */
  readonly integrityValue?: string;
  readonly algo?: string;
}

/** A complete envelope text whose integrity is the REAL digest of `payload` unless overridden. */
export function envelopeText(payload: unknown, over: PlantOptions = {}): string {
  return JSON.stringify({
    saveVersion: over.saveVersion ?? SAVE_VERSION,
    domainSchemas: {
      currency: "1.1",
      unlocks: "1.1",
      statistics: "1.0",
      progress: "1.0",
      achievements: "1.0",
      inventory: "1.5",
      skillTrees: "1.1",
    },
    contentVersion: over.contentVersion ?? "c7a1f0e2",
    createdAt: over.createdAt ?? 1793040000000,
    updatedAt: over.updatedAt ?? 1793040000000,
    integrity: {
      algo: over.algo ?? "fnv1a64",
      value: over.integrityValue ?? fnv1a64Hex(canonicalPayload(payload)),
    },
    payload,
  });
}

export function plant(store: RecordStore, key: string, text: string): Promise<void> {
  return writeRecord(store, key, text);
}

/**
 * Hand the service's write QUEUE its turns, so a job that was enqueued behind
 * an awaited call has actually reached the store door before the caller
 * measures it.
 *
 * WHY THIS EXISTS: `SaveService` chains its record writes on
 * promises (`requestWrite` → the per-store tail), and it exposes a flush only
 * for the debounced settings queue. So `await service.load()` proves the load
 * returned — not that nothing was queued behind it. A test that counts puts
 * immediately after an awaited call is therefore measuring "nothing had
 * reached the door YET", which is a weaker claim than the one the F4/F5
 * non-overwrite law makes. Three macrotask turns (each one drains the
 * microtask queue first) is more than the chain's depth: enqueue → issue →
 * request completion.
 *
 * It is a YIELD, not a promise of emptiness: it cannot prove a queue holds
 * nothing, only that anything already enqueued has had its turns. Tests use it
 * BEFORE the put-count assertions, never as the assertion itself.
 */
export async function drainWriteQueue(turns = 3): Promise<void> {
  for (let turn = 0; turn < turns; turn += 1) {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
}

/* ------------------------------------------------------------------ *
 * observation spies — what actually reaches the database               *
 * ------------------------------------------------------------------ */

interface Puttable {
  put(value: unknown, key?: IDBValidKey): IDBRequest;
}

type SpyStore = { name: string };

/**
 * Counts `put`/`add` calls per store and records their ORDER of arrival.
 * Install AFTER seeding. `throwNextPutTo(store)` forces the next put to that
 * store to raise — the forced-abort lever for §8.4's rollback tests (the
 * throw happens inside the transaction body, which is exactly where a real
 * mid-write failure aborts the commit).
 */
export interface WriteSpy {
  putsByStore(): ReadonlyMap<string, number>;
  putsTo(store: string): number;
  order(): readonly string[];
  reset(): void;
  throwNextPutTo(store: string): void;
  /**
   * Arm: the NEXT `put`/`add` attempt against `store` fires `cb`
   * SYNCHRONOUSLY at the attempt point — inside the transaction body,
   * before the request exists — so a test can fold a second trigger into a
   * write that is genuinely mid-flight (the interleaving, a case no
   * timer-tick test can hit deterministically). Fires BEFORE
   * `throwNextPutTo`'s raise, so arm both to fail the holding write.
   */
  onNextPutTo(store: string, cb: () => void): void;
  restore(): void;
}

export function installWriteSpy(): WriteSpy {
  const proto = (globalThis as unknown as { IDBObjectStore: { prototype: Puttable } })
    .IDBObjectStore.prototype;
  const originalPut = proto.put;
  const originalAdd = (proto as unknown as { add: Puttable["put"] }).add;
  const counts = new Map<string, number>();
  const seq: string[] = [];
  const throwStores = new Set<string>();
  const attemptHooks = new Map<string, () => void>();

  const wrap = (kind: "put" | "add", original: Puttable["put"]) =>
    function (this: SpyStore, value: unknown, key?: IDBValidKey): IDBRequest {
      const name = this.name;
      const tag = `${kind}:${name}`;
      seq.push(tag);
      counts.set(name, (counts.get(name) ?? 0) + 1);
      const hook = attemptHooks.get(name);
      if (hook !== undefined) {
        attemptHooks.delete(name);
        hook();
      }
      if (kind === "put" && throwStores.has(name)) {
        throwStores.delete(name);
        throw new Error("forced-write-failure(test)");
      }
      return key === undefined ? original.call(this, value) : original.call(this, value, key);
    };

  proto.put = wrap("put", originalPut);
  (proto as unknown as { add: Puttable["put"] }).add = wrap("add", originalAdd);

  return {
    putsByStore: () => counts,
    putsTo: (store) => counts.get(store) ?? 0,
    order: () => seq,
    reset: () => {
      counts.clear();
      seq.length = 0;
      // reset means behavior-clean, not just observation-clean:
      // an ARMED attempt hook or a pending forced-throw that never fired
      // must not leak into the next test's writes (a surviving hook would
      // fire on an unrelated store put mid-test; a surviving throw would
      // abort an unrelated write).
      attemptHooks.clear();
      throwStores.clear();
    },
    throwNextPutTo: (store) => {
      throwStores.add(store);
    },
    onNextPutTo: (store, cb) => {
      attemptHooks.set(store, cb);
    },
    restore: () => {
      proto.put = originalPut;
      (proto as unknown as { add: Puttable["put"] }).add = originalAdd;
    },
  };
}

/**
 * Tracks READWRITE transactions per store and the maximum OVERLAP observed —
 * the §8.4 serial-mutex assertion ("two writes never hold concurrent
 * transactions against the same store"). Install AFTER seeding.
 */
export interface TxSpy {
  commits(store: string): number;
  maxConcurrent(store: string): number;
  restore(): void;
}

export function installTxSpy(): TxSpy {
  type TxFn = (
    this: IDBDatabase,
    storeNames: string | string[],
    mode?: IDBTransactionMode,
  ) => IDBTransaction;
  const dbProto = (globalThis as unknown as { IDBDatabase: { prototype: Record<string, unknown> } })
    .IDBDatabase.prototype;
  const original = dbProto["transaction"] as TxFn;
  const active = new Map<string, number>();
  const max = new Map<string, number>();
  const commits = new Map<string, number>();

  dbProto["transaction"] = function (
    this: IDBDatabase,
    storeNames: string | string[],
    mode?: IDBTransactionMode,
  ): IDBTransaction {
    const tx = original.call(this, storeNames, mode);
    if (mode !== "readwrite") return tx;
    const names = typeof storeNames === "string" ? [storeNames] : [...storeNames];
    for (const name of names) active.set(name, (active.get(name) ?? 0) + 1);
    for (const name of names) max.set(name, Math.max(max.get(name) ?? 0, active.get(name) ?? 0));
    let done = false;
    const settle = (committed: boolean): void => {
      if (done) return;
      done = true;
      for (const name of names) active.set(name, (active.get(name) ?? 1) - 1);
      if (committed) for (const name of names) commits.set(name, (commits.get(name) ?? 0) + 1);
    };
    tx.addEventListener("complete", () => settle(true));
    tx.addEventListener("abort", () => settle(false));
    tx.addEventListener("error", () => settle(false));
    return tx;
  } satisfies TxFn;

  return {
    commits: (store) => commits.get(store) ?? 0,
    maxConcurrent: (store) => max.get(store) ?? 0,
    restore: () => {
      dbProto["transaction"] = original;
    },
  };
}

/* ------------------------------------------------------------------ *
 * shared fixtures for the save-service suites                          *
 * ------------------------------------------------------------------ */

/** A service whose diagnostics log is discarded. */
export function quietService(): SaveService {
  return new SaveService({ log: () => undefined });
}

interface Gettable {
  get(query: IDBValidKey | IDBKeyRange): IDBRequest;
}

/**
 * Every `get` against `store` raises inside the transaction body, which is where
 * a real read failure kills a readonly transaction, so `readRecord` rejects. It
 * touches ONE store and ONE method; `put`/`add` and the other stores keep working.
 */
export function installReadFault(store: string): { restore(): void } {
  const proto = (globalThis as unknown as { IDBObjectStore: { prototype: Gettable } })
    .IDBObjectStore.prototype;
  const original = proto.get;
  proto.get = function (this: { name: string }, query: IDBValidKey | IDBKeyRange): IDBRequest {
    if (this.name === store) throw new Error(`forced-read-failure(test):${store}`);
    return original.call(this, query);
  };
  return {
    restore: () => {
      proto.get = original;
    },
  };
}

/** The next `add` against `store` raises inside the transaction (`quarantineAdd` uses `add`, not `put`). */
export function installAddFaultOnce(store: string): { restore(): void } {
  const proto = (
    globalThis as unknown as {
      IDBObjectStore: { prototype: { add(v: unknown, k?: IDBValidKey): IDBRequest } };
    }
  ).IDBObjectStore.prototype;
  const original = proto.add;
  let armed = true;
  proto.add = function (this: { name: string }, value: unknown, key?: IDBValidKey): IDBRequest {
    if (armed && this.name === store) {
      armed = false;
      throw new Error(`forced-add-failure(test):${store}`);
    }
    return key === undefined ? original.call(this, value) : original.call(this, value, key);
  };
  return {
    restore: () => {
      proto.add = original;
    },
  };
}

/** Record the moment a promise settles, so a probe can prove it ran inside a window. */
export function track<T>(p: Promise<T>): { done: () => boolean } {
  let done = false;
  const settle = (): void => {
    done = true;
  };
  p.then(settle, settle);
  return { done: () => done };
}
