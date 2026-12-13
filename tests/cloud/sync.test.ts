/**
 * `services/cloud` reconcile engine (`17-backend-and-services.md` §9.4): every row of the
 * outcome table, driven through an in-memory fake store and a fake server that implements the
 * same compare-and-set as `save_put`.
 */

import { describe, expect, it } from "vitest";
import type { CloudClient, PutResult, RecordRef, RemoteRow } from "@/services/cloud/backend";
import { refId } from "@/services/cloud/backend";
import { CloudSync, type CloudSaveStore, type ConflictInfo } from "@/services/cloud/sync";
import { MemorySyncState, StoredSyncState } from "@/services/cloud/sync-state";

const env = (hash: string, updatedAt = 1) =>
  JSON.stringify({
    saveVersion: "1.7",
    updatedAt,
    integrity: { algo: "fnv1a64", value: hash },
    payload: { h: hash },
  });

class FakeStore implements CloudSaveStore {
  records = new Map<string, string>();
  applied: string[] = [];
  refuse = false;
  /** Stands in for the save service's history merge (`12-save.md` §17): an applied history becomes `merged`. */
  mergeHistory = false;
  async exportRecord(store: string, key: string) {
    return this.records.get(`${store}:${key}`);
  }
  async listCharacterIds() {
    return [...this.records.keys()]
      .filter((k) => k.startsWith("characters:"))
      .map((k) => k.slice(11));
  }
  async applyRemote(store: string, key: string, envelope: string) {
    if (this.refuse) return { applied: false as const, reason: "invalid" };
    this.applied.push(`${store}:${key}`);
    const merged = store === "history" && this.mergeHistory;
    this.records.set(`${store}:${key}`, merged ? env("merged") : envelope);
    return { applied: true as const };
  }
}

class FakeServer implements CloudClient {
  rows = new Map<string, RemoteRow>();
  offline = false;
  puts = 0;
  async getSession() {
    return { userId: "u" };
  }
  async signInWithGoogle() {}
  async signOut() {}
  onSessionChange() {
    return () => undefined;
  }
  async deleteAllData() {
    this.rows.clear();
  }
  async getAll() {
    if (this.offline) throw new TypeError("Failed to fetch");
    return [...this.rows.values()];
  }
  async put(
    ref: RecordRef,
    envelope: string,
    baseRev: number,
    deviceId: string,
  ): Promise<PutResult> {
    if (this.offline) throw new TypeError("Failed to fetch");
    this.puts++;
    const cur = this.rows.get(refId(ref));
    if ((cur?.rev ?? 0) !== baseRev) return { status: "conflict", row: cur ?? null };
    const rev = baseRev + 1;
    this.rows.set(refId(ref), { ...ref, envelope, rev, deviceId, updatedAt: 0 });
    return { status: "ok", rev };
  }
  seed(store: RecordRef["store"], key: string, hash: string, rev = 1, updatedAt = 1) {
    this.rows.set(`${store}:${key}`, {
      store,
      key,
      envelope: env(hash, updatedAt),
      rev,
      deviceId: "other",
      updatedAt: 0,
    });
  }
}

function setup(choice?: "local" | "remote" | "later", canSync?: () => boolean) {
  const store = new FakeStore();
  const server = new FakeServer();
  const state = new MemorySyncState();
  const asked: ConflictInfo[] = [];
  const sync = new CloudSync({
    client: server,
    store,
    state,
    deviceId: "dev-a",
    canSync,
    resolveConflict: choice
      ? async (info) => {
          asked.push(info);
          return choice;
        }
      : undefined,
  });
  return { store, server, state, sync, asked };
}
const P = { store: "profile", key: "" } as const;

describe("CloudSync.reconcile", () => {
  it("uploads local progress when the cloud is empty (first link, no prompt)", async () => {
    const { store, server, sync, state } = setup();
    store.records.set("profile:", env("a"));
    const r = await sync.reconcile();
    expect(r.uploaded).toBe(1);
    expect(server.rows.get("profile:")?.rev).toBe(1);
    expect(state.get(P)).toEqual({ rev: 1, hash: "a" });
  });

  it("first sign-in after playing offline uploads every local store at once", async () => {
    const { store, server, sync, state } = setup();
    store.records.set("profile:", env("p"));
    store.records.set("settings:", env("s"));
    store.records.set("characters:mage", env("m"));
    store.records.set("characters:archer", env("a"));
    const r = await sync.reconcile();
    expect(r.uploaded).toBe(4);
    expect([...server.rows.keys()].sort()).toEqual([
      "characters:archer",
      "characters:mage",
      "profile:",
      "settings:",
    ]);
    expect(state.get({ store: "characters", key: "mage" })).toEqual({ rev: 1, hash: "m" });
  });

  it("downloads cloud progress onto a fresh install without a prompt", async () => {
    const { store, server, sync, state, asked } = setup("local");
    server.seed("profile", "", "r");
    const r = await sync.reconcile();
    expect(r.downloaded).toBe(1);
    expect(store.applied).toEqual(["profile:"]);
    expect(state.get(P)).toEqual({ rev: 1, hash: "r" });
    expect(asked).toHaveLength(0);
  });

  it("does nothing when both sides match, and records the base", async () => {
    const { store, server, sync, state } = setup();
    store.records.set("profile:", env("same"));
    server.seed("profile", "", "same", 4);
    const r = await sync.reconcile();
    expect(r).toMatchObject({ uploaded: 0, downloaded: 0 });
    expect(server.puts).toBe(0);
    expect(state.get(P)).toEqual({ rev: 4, hash: "same" });
  });

  it("uploads when only local changed since the base", async () => {
    const { store, server, sync, state } = setup();
    server.seed("profile", "", "old", 3);
    state.set(P, { rev: 3, hash: "old" });
    store.records.set("profile:", env("new"));
    await sync.reconcile();
    expect(server.rows.get("profile:")?.rev).toBe(4);
    expect(state.get(P)).toEqual({ rev: 4, hash: "new" });
  });

  it("downloads when only the cloud changed since the base", async () => {
    const { store, server, sync, state } = setup();
    state.set(P, { rev: 3, hash: "old" });
    store.records.set("profile:", env("old"));
    server.seed("profile", "", "newer", 4);
    await sync.reconcile();
    expect(store.applied).toEqual(["profile:"]);
    expect(state.get(P)?.rev).toBe(4);
  });

  it("prompts on a diverged profile and keeps the chosen side", async () => {
    for (const [choice, applied, puts] of [
      ["remote", 1, 0],
      ["local", 0, 1],
    ] as const) {
      const { store, server, sync, asked } = setup(choice);
      store.records.set("profile:", env("mine"));
      server.seed("profile", "", "theirs", 2);
      const r = await sync.reconcile();
      expect(asked).toHaveLength(1);
      expect(asked[0]?.remoteDeviceId).toBe("other");
      expect(store.applied).toHaveLength(applied);
      expect(server.puts).toBe(puts);
      expect(r.conflictsResolved).toBe(1);
    }
  });

  it("leaves both sides untouched when the player defers or no prompt exists", async () => {
    for (const choice of ["later", undefined] as const) {
      const { store, server, sync } = setup(choice);
      store.records.set("profile:", env("mine"));
      server.seed("profile", "", "theirs", 2);
      const r = await sync.reconcile();
      expect(r.conflictsDeferred).toBe(1);
      expect(store.applied).toEqual([]);
      expect(server.puts).toBe(0);
      expect(store.records.get("profile:")).toBe(env("mine"));
    }
  });

  it("settings conflicts resolve silently, newest wins", async () => {
    const a = setup("later");
    a.store.records.set("settings:", env("l", 10));
    a.server.seed("settings", "", "r", 2, 20);
    await a.sync.reconcile();
    expect(a.store.applied).toEqual(["settings:"]);
    expect(a.asked).toHaveLength(0);
    const b = setup("later");
    b.store.records.set("settings:", env("l", 30));
    b.server.seed("settings", "", "r", 2, 20);
    await b.sync.reconcile();
    expect(b.server.rows.get("settings:")?.rev).toBe(3);
  });

  it("12-save.md §17: a diverged history merges without a prompt and the union replaces the cloud copy", async () => {
    const { store, server, sync, state, asked } = setup("remote");
    store.mergeHistory = true;
    store.records.set("history:", env("mine"));
    server.seed("history", "", "theirs", 2);
    const r = await sync.reconcile();
    expect(asked).toHaveLength(0);
    expect(store.applied).toEqual(["history:"]);
    expect(server.rows.get("history:")?.rev).toBe(3);
    expect(server.rows.get("history:")?.envelope).toBe(env("merged"));
    expect(state.get({ store: "history", key: "" })).toEqual({ rev: 3, hash: "merged" });
    expect(r.conflictsResolved).toBe(1);
  });

  it("syncs characters per record", async () => {
    const { store, server, sync } = setup();
    store.records.set("characters:mage", env("m"));
    server.seed("characters", "archer", "a");
    await sync.reconcile();
    expect(server.rows.has("characters:mage")).toBe(true);
    expect(store.applied).toEqual(["characters:archer"]);
  });

  it("counts a refused download and does not record a base", async () => {
    const { store, server, sync, state } = setup();
    store.refuse = true;
    server.seed("profile", "", "r");
    const r = await sync.reconcile();
    expect(r.refused).toBe(1);
    expect(state.get(P)).toBeUndefined();
  });

  it("goes offline without throwing and changes nothing", async () => {
    const { store, server, sync } = setup();
    store.records.set("profile:", env("a"));
    server.offline = true;
    await sync.reconcile();
    expect(sync.status).toBe("offline");
    server.offline = false;
    await sync.reconcile();
    expect(sync.status).toBe("idle");
    expect(server.rows.size).toBe(1);
  });

  it("does nothing while syncing is not allowed (a run is active)", async () => {
    const { store, server, sync } = setup(undefined, () => false);
    store.records.set("profile:", env("a"));
    await sync.reconcile();
    expect(await sync.uploadDirty()).toBe(0);
    expect(server.puts).toBe(0);
  });
});

describe("CloudSync.uploadDirty", () => {
  it("uploads records changed since their base, and new ones with base 0", async () => {
    const { store, server, sync, state } = setup();
    server.seed("profile", "", "old", 1);
    state.set(P, { rev: 1, hash: "old" });
    store.records.set("profile:", env("new"));
    store.records.set("settings:", env("s")); // created after the last reconcile: no base
    expect(await sync.uploadDirty()).toBe(2);
    expect(server.rows.get("profile:")?.rev).toBe(2);
    expect(server.rows.get("settings:")?.rev).toBe(1);
  });

  it("a new local record never overwrites a cloud row it has not seen", async () => {
    const { store, server, sync, state } = setup();
    server.seed("profile", "", "theirs", 3);
    store.records.set("profile:", env("mine"));
    expect(await sync.uploadDirty()).toBe(0);
    expect(server.rows.get("profile:")?.rev).toBe(3);
    expect(state.get(P)).toBeUndefined();
  });

  it("a lost compare-and-set race uploads nothing and keeps the base for the next reconcile", async () => {
    const { store, server, sync, state } = setup();
    server.seed("profile", "", "theirs", 5);
    state.set(P, { rev: 4, hash: "old" });
    store.records.set("profile:", env("mine"));
    expect(await sync.uploadDirty()).toBe(0);
    expect(state.get(P)).toEqual({ rev: 4, hash: "old" });
  });
});

describe("StoredSyncState", () => {
  it("persists per user and ignores corrupt storage", () => {
    const data = new Map<string, string>();
    const storage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    };
    new StoredSyncState(storage, "u1").set(P, { rev: 2, hash: "h" });
    expect(new StoredSyncState(storage, "u1").get(P)).toEqual({ rev: 2, hash: "h" });
    expect(new StoredSyncState(storage, "u2").get(P)).toBeUndefined();
    data.set("horden-cloud-sync:u3", "{not json");
    expect(new StoredSyncState(storage, "u3").get(P)).toBeUndefined();
  });
});
