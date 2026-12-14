/**
 * `app/cloud/cloud-controller` — wires the sync engine to the UI's {@link CloudPort}
 * (`17-backend-and-services.md` §8, §9). L6.
 *
 * It owns when things happen: reconcile at boot, on sign-in and on "Sync now"; upload shortly after
 * a local save changes and on a slow timer; nothing while a run is live (§9.2). It owns the
 * conflict prompt's lifecycle: the engine asks, the dialog answers.
 */

import {
  CloudSync,
  StoredSyncState,
  type CloudClient,
  type CloudSaveStore,
  type CloudSession,
  type ConflictInfo,
  type KeyValueStorage,
  type ReconcileReport,
} from "@/services/cloud";
import type { CoopController } from "../coop";
import type { ChatController } from "../chat";
import type { SocialController } from "../social";
import type { LeaderboardController } from "./leaderboard-controller";
import type { RecordedRun } from "../run/run-lifecycle";
import type { ResultsRank } from "@/ui/overlays";
import {
  CLOUD_IDLE_STATE,
  type CloudChoice,
  type CloudConflictSide,
  type CloudFact,
  type CloudPort,
  type CloudUiState,
} from "@/ui/settings";

export const UPLOAD_DEBOUNCE_MS = 15_000;
export const UPLOAD_INTERVAL_MS = 60_000;

/** Which local save the page plays, one per account (`17` §9.8, D-707). */
export interface SaveOwnerPort {
  /** The account whose save this page opened; `null` for the signed-out save. */
  readonly current: string | null;
  /** Makes `userId` the owner and reopens the page on its save. Rejects when it cannot. */
  claim(userId: string, cloudHasProfile: () => Promise<boolean>): Promise<void>;
  /** A boot with no session: the save of a build before D-707 stays the signed-out one. */
  settleSignedOut(): void;
  /** After a sign-out: reopens the page on the signed-out save if it played an account's. */
  release(): void;
}

export interface CloudControllerDeps {
  readonly client: CloudClient;
  readonly save: CloudSaveStore;
  readonly storage: KeyValueStorage;
  readonly deviceId: string;
  /** `true` while a run route exists: nothing syncs then (`17` §9.2). */
  readonly isRunLive: () => boolean;
  /** Called after a download changed profile or character records, so the hub re-reads them. */
  readonly refreshProfile: () => Promise<void>;
  /** Called after a download changed settings. */
  readonly refreshSettings: () => Promise<void>;
  /** Subscribe to local profile changes; returns the unsubscribe. */
  readonly onLocalChange?: (listener: () => void) => () => void;
  /** Absent: one local save for every account, as before D-707. */
  readonly saveOwner?: SaveOwnerPort;
  readonly log?: (entry: Record<string, unknown>) => void;
  /** The leaderboard controller; its port is exposed on the cloud port. */
  readonly leaderboard?: LeaderboardController;
  /** The co-op lobby controller; its port is exposed on the cloud port. */
  readonly coop?: CoopController;
  /** The friends controller; its port is exposed on the cloud port. */
  readonly social?: SocialController;
  /** The chat controller; its port is exposed on the cloud port. */
  readonly chat?: ChatController;
  readonly setTimer?: (fn: () => void, ms: number) => unknown;
  readonly clearTimer?: (handle: unknown) => void;
}

export interface CloudController extends CloudPort {
  /** Hand a finished, recorded run to the leaderboard (`17` §15.5); a no-op without one. */
  offerRun(run: RecordedRun, onRank?: (rank: ResultsRank) => void): void;
  /** Restore any session and reconcile once. Never rejects. */
  start(): Promise<void>;
  dispose(): void;
}

function num(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function rec(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
}

/** The few figures a player recognises their save by. Absent fields are skipped, never invented. */
export function conflictFacts(kind: "profile" | "character", payload: unknown): CloudFact[] {
  const p = rec(payload);
  const facts: CloudFact[] = [];
  const add = (key: CloudFact["key"], value: number | null) => {
    if (value !== null) facts.push({ key, value });
  };
  if (kind === "profile") {
    add("essence", num(rec(p.currency).essenceBalance));
    add("gold", num(rec(p.currency).goldBalance));
    const owned = rec(p.unlocks).ownedCreatureIds;
    add("heroes", Array.isArray(owned) ? owned.length : null);
    add("runs", num(rec(p.statistics).totalRuns));
  } else {
    add("bestScore", num(p.bestRunScore));
    add("runs", num(p.runsCompleted));
    add("tier", num(p.tier));
  }
  return facts;
}

function side(
  kind: "profile" | "character",
  e: { updatedAt: number; payload: unknown },
): CloudConflictSide {
  return { updatedAt: e.updatedAt, facts: conflictFacts(kind, e.payload) };
}

export function createCloudController(deps: CloudControllerDeps): CloudController {
  const setTimer = deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = deps.clearTimer ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>));
  let state: CloudUiState = CLOUD_IDLE_STATE;
  const listeners = new Set<() => void>();
  let sync: CloudSync | null = null;
  let syncState: StoredSyncState | null = null;
  let offStatus: (() => void) | null = null;
  let pendingConflict: ((choice: CloudChoice) => void) | null = null;
  let debounce: unknown = null;
  let interval: unknown = null;
  let disposed = false;
  let claiming = false;
  const unsubs: Array<() => void> = [];

  function set(patch: Partial<CloudUiState>): void {
    state = { ...state, ...patch };
    for (const l of listeners) l();
  }

  async function afterReport(report: ReconcileReport): Promise<void> {
    try {
      if (report.downloadedStores.includes("settings")) await deps.refreshSettings();
      if (
        report.downloadedStores.includes("profile") ||
        report.downloadedStores.includes("characters")
      ) {
        await deps.refreshProfile();
      }
    } catch (error) {
      deps.log?.({ where: "cloud-controller", refreshFailed: String(error) });
    }
  }

  function resolveConflict(info: ConflictInfo): Promise<CloudChoice> {
    return new Promise<CloudChoice>((resolve) => {
      pendingConflict = (choice) => {
        pendingConflict = null;
        set({ conflict: null });
        resolve(choice);
      };
      const kind = info.ref.store === "characters" ? "character" : "profile";
      set({
        conflict: {
          heroRecord: kind === "character",
          local: side(kind, info.local),
          remote: side(kind, info.remote),
        },
      });
    });
  }

  async function reconcile(): Promise<void> {
    if (sync === null) return;
    set({ busy: true });
    try {
      await afterReport(await sync.reconcile());
    } finally {
      set({ busy: false });
    }
  }

  function scheduleUpload(): void {
    if (sync === null || debounce !== null) return;
    debounce = setTimer(() => {
      debounce = null;
      void sync?.uploadDirty();
    }, UPLOAD_DEBOUNCE_MS);
  }

  function attach(userId: string): void {
    detach();
    syncState = new StoredSyncState(deps.storage, userId);
    sync = new CloudSync({
      client: deps.client,
      store: deps.save,
      state: syncState,
      deviceId: deps.deviceId,
      resolveConflict,
      canSync: () => !deps.isRunLive(),
      ...(deps.log === undefined ? {} : { log: deps.log }),
    });
    offStatus = sync.onStatus((status) => set({ status }));
    set({ signedIn: true, status: "idle", message: null });
    interval = setTimer(function tick() {
      void sync?.uploadDirty();
      interval = setTimer(tick, UPLOAD_INTERVAL_MS);
    }, UPLOAD_INTERVAL_MS);
  }

  function detach(): void {
    offStatus?.();
    offStatus = null;
    if (debounce !== null) clearTimer(debounce);
    if (interval !== null) clearTimer(interval);
    debounce = null;
    interval = null;
    pendingConflict?.("later");
    sync = null;
    syncState = null;
    set({ signedIn: false, status: "idle", conflict: null });
  }

  /**
   * A session syncs only the save it owns. Another account's session switches the page to that
   * account's save first, so nothing of this save is ever uploaded to it.
   */
  async function signedIn(session: CloudSession): Promise<void> {
    const owner = deps.saveOwner;
    if (owner !== undefined && session.userId !== owner.current) {
      if (claiming) return;
      claiming = true;
      set({ busy: true });
      try {
        await owner.claim(session.userId, async () =>
          (await deps.client.getAll()).some((row) => row.store === "profile"),
        );
      } catch (error) {
        claiming = false;
        deps.log?.({ where: "cloud-controller", claimFailed: String(error) });
        set({ busy: false, message: "signInFailed" });
      }
      return;
    }
    if (sync !== null) return;
    attach(session.userId);
    await reconcile();
  }

  unsubs.push(
    deps.client.onSessionChange((session) => {
      if (disposed) return;
      if (session) {
        void signedIn(session);
      } else if (sync !== null) {
        detach();
      }
    }),
  );
  const offLocal = deps.onLocalChange?.(scheduleUpload);
  if (offLocal) unsubs.push(offLocal);

  return {
    ...(deps.leaderboard === undefined ? {} : { leaderboard: deps.leaderboard }),
    ...(deps.coop === undefined ? {} : { coop: deps.coop }),
    ...(deps.social === undefined ? {} : { social: deps.social }),
    ...(deps.chat === undefined ? {} : { chat: deps.chat }),
    offerRun: (run, onRank) => deps.leaderboard?.offerRun(run, onRank),
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    async start() {
      try {
        const session = await deps.client.getSession();
        if (disposed) return;
        if (session) await signedIn(session);
        else deps.saveOwner?.settleSignedOut();
      } catch (error) {
        deps.log?.({ where: "cloud-controller", startFailed: String(error) });
      }
    },
    signIn() {
      set({ busy: true, message: null });
      deps.client.signInWithGoogle().catch((error: unknown) => {
        deps.log?.({ where: "cloud-controller", signInFailed: String(error) });
        set({ busy: false, message: "signInFailed" });
      });
    },
    signOut() {
      set({ busy: true });
      deps.client.signOut().then(
        () => {
          set({ busy: false });
          deps.saveOwner?.release();
        },
        () => set({ busy: false }),
      );
      // the session-change listener detaches; do it here too in case the provider is quiet
      if (sync !== null) detach();
    },
    syncNow() {
      void reconcile();
    },
    deleteData() {
      set({ busy: true, message: null });
      deps.client.deleteAllData().then(
        () => {
          syncState?.clear();
          detach();
          set({ busy: false, message: "deleted" });
        },
        (error: unknown) => {
          deps.log?.({ where: "cloud-controller", deleteFailed: String(error) });
          set({ busy: false, message: "deleteFailed" });
        },
      );
    },
    resolveConflict(choice) {
      pendingConflict?.(choice);
    },
    dispose() {
      disposed = true;
      deps.leaderboard?.dispose();
      deps.coop?.dispose();
      deps.social?.dispose();
      deps.chat?.dispose();
      detach();
      for (const u of unsubs) u();
      listeners.clear();
    },
  };
}
