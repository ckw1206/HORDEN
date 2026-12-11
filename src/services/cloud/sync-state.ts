/**
 * `services/cloud/sync-state.ts` — what the client remembers about each record's last sync:
 * the server revision and the envelope's payload digest at that moment (`17` §9.3). Kept per
 * user, so switching accounts on a device never reuses another account's bases.
 */

import { refId, type RecordRef } from "./backend";

export interface SyncBase {
  readonly rev: number;
  /** The envelope's `integrity.value` (a digest of the canonical payload) at the last sync. */
  readonly hash: string;
}

export interface SyncStateStore {
  get(ref: RecordRef): SyncBase | undefined;
  set(ref: RecordRef, base: SyncBase): void;
  clear(): void;
}

export class MemorySyncState implements SyncStateStore {
  private readonly map = new Map<string, SyncBase>();
  get(ref: RecordRef): SyncBase | undefined {
    return this.map.get(refId(ref));
  }
  set(ref: RecordRef, base: SyncBase): void {
    this.map.set(refId(ref), base);
  }
  clear(): void {
    this.map.clear();
  }
}

/** The subset of `Storage` used here, so tests need no DOM. */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Persists bases in `localStorage` under one key per user. A corrupt value reads as empty. */
export class StoredSyncState implements SyncStateStore {
  private readonly key: string;
  private readonly map = new Map<string, SyncBase>();

  constructor(
    private readonly storage: KeyValueStorage,
    userId: string,
  ) {
    this.key = `horden-cloud-sync:${userId}`;
    try {
      const parsed: unknown = JSON.parse(storage.getItem(this.key) ?? "{}");
      if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
        for (const [id, value] of Object.entries(parsed)) {
          const v = value as Partial<SyncBase> | null;
          if (v && typeof v.rev === "number" && typeof v.hash === "string") {
            this.map.set(id, { rev: v.rev, hash: v.hash });
          }
        }
      }
    } catch {
      // unreadable: start with no bases; the next reconcile treats every record as a first link
    }
  }

  get(ref: RecordRef): SyncBase | undefined {
    return this.map.get(refId(ref));
  }
  set(ref: RecordRef, base: SyncBase): void {
    this.map.set(refId(ref), base);
    this.persist();
  }
  clear(): void {
    this.map.clear();
    this.storage.removeItem(this.key);
  }
  private persist(): void {
    try {
      this.storage.setItem(this.key, JSON.stringify(Object.fromEntries(this.map)));
    } catch {
      // quota or privacy mode: bases are an optimisation of the prompt, not of safety
    }
  }
}
