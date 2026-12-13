/**
 * `services/cloud/sync.ts` — the reconcile engine (`17-backend-and-services.md` §9).
 *
 * Local is authoritative while playing; the cloud is a replica. `reconcile` runs at safe points
 * (boot, camp), `uploadDirty` after local writes. The engine never writes IndexedDB: a downloaded
 * record goes through `CloudSaveStore.applyRemote` (the SaveService's validating, rotating writer).
 */

import {
  refId,
  type CloudClient,
  type CloudStore,
  type RecordRef,
  type RemoteRow,
} from "./backend";
import type { SyncStateStore } from "./sync-state";

/** The part of `SaveService` the engine uses (structurally satisfied by it). */
export interface CloudSaveStore {
  exportRecord(store: CloudStore, key: string): Promise<string | undefined>;
  listCharacterIds(): Promise<string[]>;
  applyRemote(
    store: CloudStore,
    key: string,
    envelope: string,
  ): Promise<{ applied: true } | { applied: false; reason: string }>;
}

export type ConflictChoice = "local" | "remote" | "later";

/** Both sides of a diverged record, for the prompt (`17` §9.4). */
export interface ConflictInfo {
  readonly ref: RecordRef;
  readonly local: ParsedEnvelope;
  readonly remote: ParsedEnvelope;
  readonly remoteDeviceId: string;
}

export interface ParsedEnvelope {
  readonly updatedAt: number;
  readonly hash: string;
  readonly payload: unknown;
}

export type SyncStatus = "idle" | "syncing" | "offline" | "error";

export interface ReconcileReport {
  uploaded: number;
  downloaded: number;
  conflictsResolved: number;
  conflictsDeferred: number;
  refused: number;
  /** The stores a download changed, so the app can refresh what it shows. */
  downloadedStores: CloudStore[];
}

export interface CloudSyncOptions {
  client: CloudClient;
  store: CloudSaveStore;
  state: SyncStateStore;
  deviceId: string;
  /** Asks the player which copy to keep. Absent or `"later"` leaves both sides as they are. */
  resolveConflict?: ((info: ConflictInfo) => Promise<ConflictChoice>) | undefined;
  /** `false` during a run or results settlement: nothing is applied or uploaded (`17` §9.2). */
  canSync?: (() => boolean) | undefined;
  log?: ((entry: Record<string, unknown>) => void) | undefined;
}

export function parseEnvelopeText(text: string): ParsedEnvelope | null {
  try {
    const v = JSON.parse(text) as Record<string, unknown> | null;
    if (typeof v !== "object" || v === null) return null;
    const integrity = v.integrity as { value?: unknown } | undefined;
    return {
      updatedAt: typeof v.updatedAt === "number" ? v.updatedAt : 0,
      hash: typeof integrity?.value === "string" ? integrity.value : "",
      payload: v.payload,
    };
  } catch {
    return null;
  }
}

export class CloudSync {
  private statusValue: SyncStatus = "idle";
  private readonly listeners = new Set<(s: SyncStatus) => void>();
  private running: Promise<unknown> = Promise.resolve();

  constructor(private readonly o: CloudSyncOptions) {}

  get status(): SyncStatus {
    return this.statusValue;
  }

  onStatus(listener: (s: SyncStatus) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Full pass over every record: upload, download or resolve (`17` §9.4). Serialised. */
  reconcile(): Promise<ReconcileReport> {
    return this.enqueue(() => this.doReconcile());
  }

  /** Uploads records changed locally since their last sync, and new ones the cloud may not hold yet. */
  uploadDirty(): Promise<number> {
    return this.enqueue(async () => {
      if (!this.allowed()) return 0;
      this.setStatus("syncing");
      let uploaded = 0;
      try {
        for (const ref of await this.localRefs()) {
          const base = this.o.state.get(ref);
          const local = await this.o.store.exportRecord(ref.store, ref.key);
          if (local === undefined) continue;
          const parsed = parseEnvelopeText(local);
          if (!parsed || (base && parsed.hash === base.hash)) continue;
          // A record never synced (it did not exist locally at the last reconcile) is offered with
          // base 0: the server accepts it only if it holds no row, otherwise the compare-and-set
          // refuses and the next reconcile resolves it.
          if (await this.upload(ref, local, parsed.hash, base?.rev ?? 0)) uploaded++;
        }
        this.setStatus("idle");
      } catch (error) {
        this.fail(error);
      }
      return uploaded;
    });
  }

  private enqueue<T>(job: () => Promise<T>): Promise<T> {
    const p = this.running.then(job, job);
    this.running = p.catch(() => undefined);
    return p;
  }

  private allowed(): boolean {
    return this.o.canSync ? this.o.canSync() : true;
  }

  private setStatus(s: SyncStatus): void {
    if (s === this.statusValue) return;
    this.statusValue = s;
    for (const l of this.listeners) l(s);
  }

  private fail(error: unknown): void {
    this.o.log?.({ where: "cloud-sync", failed: String(error) });
    this.setStatus(isOffline(error) ? "offline" : "error");
  }

  private async localRefs(): Promise<RecordRef[]> {
    const chars = await this.o.store.listCharacterIds();
    return [
      { store: "profile", key: "" },
      { store: "settings", key: "" },
      { store: "history", key: "" },
      ...chars.map((key): RecordRef => ({ store: "characters", key })),
    ];
  }

  private async doReconcile(): Promise<ReconcileReport> {
    const report: ReconcileReport = {
      uploaded: 0,
      downloaded: 0,
      conflictsResolved: 0,
      conflictsDeferred: 0,
      refused: 0,
      downloadedStores: [],
    };
    if (!this.allowed()) return report;
    this.setStatus("syncing");
    try {
      const rows = new Map<string, RemoteRow>();
      for (const row of await this.o.client.getAll()) rows.set(refId(row), row);
      const refs = new Map<string, RecordRef>();
      for (const r of await this.localRefs()) refs.set(refId(r), r);
      for (const row of rows.values()) refs.set(refId(row), { store: row.store, key: row.key });
      for (const ref of refs.values()) {
        if (!this.allowed()) break;
        await this.reconcileOne(ref, rows.get(refId(ref)), report);
      }
      this.setStatus("idle");
    } catch (error) {
      this.fail(error);
    }
    return report;
  }

  private async reconcileOne(
    ref: RecordRef,
    remote: RemoteRow | undefined,
    report: ReconcileReport,
  ): Promise<void> {
    const localText = await this.o.store.exportRecord(ref.store, ref.key);
    const local = localText === undefined ? null : parseEnvelopeText(localText);
    const base = this.o.state.get(ref);
    const remoteParsed = remote ? parseEnvelopeText(remote.envelope) : null;

    if (remote && !remoteParsed) {
      report.refused++;
      return;
    }
    if (!local && !remoteParsed) return;

    if (local && localText !== undefined && !remote) {
      // never-synced or server-empty: upload with base 0
      if (await this.upload(ref, localText, local.hash, 0)) report.uploaded++;
      return;
    }
    if (!local && remote && remoteParsed) {
      await this.download(ref, remote, report);
      return;
    }
    if (!local || localText === undefined || !remote || !remoteParsed) return;

    const localChanged = !base || local.hash !== base.hash;
    const remoteChanged = !base || remote.rev !== base.rev;
    if (local.hash === remoteParsed.hash) {
      this.o.state.set(ref, { rev: remote.rev, hash: local.hash });
      return;
    }
    if (localChanged && !remoteChanged) {
      if (await this.upload(ref, localText, local.hash, remote.rev)) report.uploaded++;
      return;
    }
    if (!localChanged && remoteChanged) {
      await this.download(ref, remote, report);
      return;
    }

    // diverged (or a first link where both sides hold progress)
    if (ref.store === "history") {
      // `12-save.md` §17: a history is merged, never chosen between, so it never prompts. The
      // download writes the union locally; the union then replaces the cloud copy.
      if (!(await this.download(ref, remote, report))) return;
      const merged = await this.o.store.exportRecord(ref.store, ref.key);
      const parsed = merged === undefined ? null : parseEnvelopeText(merged);
      if (merged !== undefined && parsed && parsed.hash !== remoteParsed.hash) {
        if (await this.upload(ref, merged, parsed.hash, remote.rev)) report.uploaded++;
      }
      report.conflictsResolved++;
      return;
    }
    let choice: ConflictChoice;
    if (ref.store === "settings") {
      choice = remoteParsed.updatedAt > local.updatedAt ? "remote" : "local";
    } else if (this.o.resolveConflict) {
      choice = await this.o.resolveConflict({
        ref,
        local,
        remote: remoteParsed,
        remoteDeviceId: remote.deviceId,
      });
    } else {
      choice = "later";
    }
    if (choice === "later") {
      report.conflictsDeferred++;
      return;
    }
    report.conflictsResolved++;
    if (choice === "remote") await this.download(ref, remote, report);
    else if (await this.upload(ref, localText, local.hash, remote.rev)) report.uploaded++;
  }

  private async upload(
    ref: RecordRef,
    text: string,
    hash: string,
    baseRev: number,
  ): Promise<boolean> {
    const result = await this.o.client.put(ref, text, baseRev, this.o.deviceId);
    if (result.status === "ok") {
      this.o.state.set(ref, { rev: result.rev, hash });
      return true;
    }
    // conflict: someone wrote in between; the next reconcile resolves it. rejected: logged, retried later.
    this.o.log?.({ where: "cloud-sync", ref: refId(ref), upload: result.status });
    return false;
  }

  private async download(
    ref: RecordRef,
    remote: RemoteRow,
    report: ReconcileReport,
  ): Promise<boolean> {
    const result = await this.o.store.applyRemote(ref.store, ref.key, remote.envelope);
    if (!result.applied) {
      this.o.log?.({ where: "cloud-sync", ref: refId(ref), refused: result.reason });
      report.refused++;
      return false;
    }
    // The applied record may have been migrated or repaired, so take the hash from what is stored now.
    const stored = await this.o.store.exportRecord(ref.store, ref.key);
    const parsed = stored === undefined ? null : parseEnvelopeText(stored);
    this.o.state.set(ref, { rev: remote.rev, hash: parsed?.hash ?? "" });
    report.downloaded++;
    if (!report.downloadedStores.includes(ref.store)) report.downloadedStores.push(ref.store);
    return true;
  }
}

function isOffline(error: unknown): boolean {
  const msg = error instanceof Error ? `${error.name} ${error.message}` : String(error);
  return /fetch|network|offline|failed to load/i.test(msg);
}
