/**
 * `tests/save/storage/db-env.ts` — per-test isolation helper for the storage
 * suite (not collected: vitest's include pattern takes `*.test.ts` only).
 *
 * Isolation model, per the fake-indexeddb README ("Wiping/resetting the
 * indexedDB for a fresh state"): a NEW `IDBFactory` per test replaces the
 * global one, so no data, no version state and no store set can bleed between
 * tests — strictly stronger than a fresh database NAME, because each test
 * owns a whole in-memory origin. `fake-indexeddb/auto` is still imported by
 * each test file (first import) so the global classes `idb` references at
 * call time (`IDBDatabase`, `IDBRequest`, …) exist; only the factory — the
 * data — rotates.
 *
 * This also exercises the reopen path every test: `openSaveDb()` is called
 * after the swap, so every test opens its own fresh database from scratch.
 */

import { IDBFactory } from "fake-indexeddb";

import { SAVE_DB_NAME } from "@/services/save/idb";

/** Install a pristine in-memory origin; returns the factory for raw probes. */
export function freshIndexedDb(): IDBFactory {
  const factory = new IDBFactory();
  globalThis.indexedDB = factory;
  return factory;
}

/**
 * Open `SAVE_DB_NAME` at an arbitrary version with the RAW factory (no
 * `idb`) — the negative-control door: it lets a test plant a foreign schema
 * (an eighth store, a bumped version) and assert the adapter's own
 * assertions and opens reject it. `onUpgradeNeeded` runs inside the
 * `upgradeneeded` handler, where stores may legally be created.
 */
export function rawOpen(
  factory: IDBFactory,
  version: number,
  onUpgradeNeeded?: (db: IDBDatabase) => void,
): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = factory.open(SAVE_DB_NAME, version);
    request.addEventListener("upgradeneeded", () => {
      onUpgradeNeeded?.(request.result);
    });
    request.addEventListener("success", () => resolve(request.result));
    request.addEventListener("error", () => reject(request.error));
    request.addEventListener("blocked", () => reject(new Error("blocked")));
  });
}
