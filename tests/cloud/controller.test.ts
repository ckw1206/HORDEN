/** `app/cloud` controller: the UI port over the engine (`17` §9). */

import { describe, expect, it, vi } from "vitest";
import {
  conflictFacts,
  createCloudController,
  type SaveOwnerPort,
} from "@/app/cloud/cloud-controller";
import type { CloudClient, PutResult, RecordRef, RemoteRow } from "@/services/cloud/backend";
import { refId } from "@/services/cloud/backend";
import type { CloudSaveStore } from "@/services/cloud/sync";

const env = (hash: string, payload: unknown = { h: hash }) =>
  JSON.stringify({
    saveVersion: "1.7",
    updatedAt: 5,
    integrity: { algo: "fnv1a64", value: hash },
    payload,
  });

function harness(opts: { signedIn?: boolean; runLive?: boolean; saveOwner?: SaveOwnerPort } = {}) {
  const records = new Map<string, string>();
  const rows = new Map<string, RemoteRow>();
  const sessionListeners = new Set<(s: { userId: string } | null) => void>();
  let session = opts.signedIn === false ? null : { userId: "u1" };
  const client: CloudClient = {
    getSession: async () => session,
    signInWithGoogle: vi.fn(async () => undefined),
    signOut: vi.fn(async () => {
      session = null;
      sessionListeners.forEach((l) => l(null));
    }),
    onSessionChange(l) {
      sessionListeners.add(l);
      return () => sessionListeners.delete(l);
    },
    getAll: async () => [...rows.values()],
    put: async (ref: RecordRef, e: string, base: number): Promise<PutResult> => {
      const cur = rows.get(refId(ref));
      if ((cur?.rev ?? 0) !== base) return { status: "conflict", row: cur ?? null };
      rows.set(refId(ref), { ...ref, envelope: e, rev: base + 1, deviceId: "d", updatedAt: 0 });
      return { status: "ok", rev: base + 1 };
    },
    deleteAllData: vi.fn(async () => {
      rows.clear();
    }),
  };
  const save: CloudSaveStore = {
    exportRecord: async (s, k) => records.get(`${s}:${k}`),
    listCharacterIds: async () => [],
    applyRemote: async (s, k, e) => {
      records.set(`${s}:${k}`, e);
      return { applied: true };
    },
  };
  const refreshProfile = vi.fn(async () => undefined);
  const refreshSettings = vi.fn(async () => undefined);
  const storage = new Map<string, string>();
  const controller = createCloudController({
    client,
    save,
    storage: {
      getItem: (k) => storage.get(k) ?? null,
      setItem: (k, v) => void storage.set(k, v),
      removeItem: (k) => void storage.delete(k),
    },
    deviceId: "dev",
    isRunLive: () => opts.runLive === true,
    refreshProfile,
    refreshSettings,
    setTimer: () => 0,
    clearTimer: () => undefined,
    ...(opts.saveOwner === undefined ? {} : { saveOwner: opts.saveOwner }),
  });
  return { controller, client, records, rows, refreshProfile, refreshSettings, storage };
}

describe("cloud controller", () => {
  it("starts signed out and idle when there is no session", async () => {
    const h = harness({ signedIn: false });
    await h.controller.start();
    expect(h.controller.getState()).toMatchObject({ signedIn: false, conflict: null, busy: false });
  });

  it("restores a session, uploads local progress and reports idle", async () => {
    const h = harness();
    h.records.set("profile:", env("a"));
    await h.controller.start();
    expect(h.controller.getState()).toMatchObject({ signedIn: true, status: "idle", busy: false });
    expect(h.rows.get("profile:")?.rev).toBe(1);
  });

  it("refreshes the hub after a download", async () => {
    const h = harness();
    h.rows.set("profile:", {
      store: "profile",
      key: "",
      envelope: env("r"),
      rev: 1,
      deviceId: "x",
      updatedAt: 0,
    });
    h.rows.set("settings:", {
      store: "settings",
      key: "",
      envelope: env("s"),
      rev: 1,
      deviceId: "x",
      updatedAt: 0,
    });
    await h.controller.start();
    expect(h.refreshProfile).toHaveBeenCalledTimes(1);
    expect(h.refreshSettings).toHaveBeenCalledTimes(1);
  });

  it("raises the conflict prompt and applies the player's choice", async () => {
    const h = harness();
    h.records.set(
      "profile:",
      env("mine", { currency: { essenceBalance: 10 }, lastSettledRunId: 3 }),
    );
    h.rows.set("profile:", {
      store: "profile",
      key: "",
      envelope: env("theirs", { currency: { essenceBalance: 99 } }),
      rev: 2,
      deviceId: "x",
      updatedAt: 0,
    });
    const started = h.controller.start();
    await vi.waitFor(() => expect(h.controller.getState().conflict).not.toBeNull());
    const c = h.controller.getState().conflict!;
    expect(c.heroRecord).toBe(false);
    expect(c.local.facts).toContainEqual({ key: "essence", value: 10 });
    expect(c.remote.facts).toContainEqual({ key: "essence", value: 99 });
    h.controller.resolveConflict("remote");
    await started;
    expect(h.controller.getState().conflict).toBeNull();
    expect(h.records.get("profile:")).toContain("theirs");
  });

  it("does not sync while a run is live", async () => {
    const h = harness({ runLive: true });
    h.records.set("profile:", env("a"));
    await h.controller.start();
    expect(h.rows.size).toBe(0);
  });

  it("delete removes cloud data, signs out, keeps local records, and says so", async () => {
    const h = harness();
    h.records.set("profile:", env("a"));
    await h.controller.start();
    h.controller.deleteData();
    await vi.waitFor(() => expect(h.controller.getState().message).toBe("deleted"));
    expect(h.client.deleteAllData).toHaveBeenCalled();
    expect(h.controller.getState().signedIn).toBe(false);
    expect(h.records.has("profile:")).toBe(true);
  });

  it("a failed delete reports it and stays signed in", async () => {
    const h = harness();
    await h.controller.start();
    (h.client.deleteAllData as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("x"));
    h.controller.deleteData();
    await vi.waitFor(() => expect(h.controller.getState().message).toBe("deleteFailed"));
    expect(h.controller.getState().signedIn).toBe(true);
  });

  it("a failed sign-in reports it", async () => {
    const h = harness({ signedIn: false });
    (h.client.signInWithGoogle as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("x"));
    h.controller.signIn();
    await vi.waitFor(() => expect(h.controller.getState().message).toBe("signInFailed"));
    expect(h.controller.getState().busy).toBe(false);
  });
});

describe("cloud controller, one save per account (D-707)", () => {
  function owner(current: string | null) {
    return {
      current,
      claim: vi.fn(async (_userId: string, hasProfile: () => Promise<boolean>) => {
        await hasProfile();
      }),
      settleSignedOut: vi.fn(),
      release: vi.fn(),
    };
  }

  it("syncs a session that owns the open save", async () => {
    const o = owner("u1");
    const h = harness({ saveOwner: o });
    h.records.set("profile:", env("a"));
    await h.controller.start();
    expect(o.claim).not.toHaveBeenCalled();
    expect(h.controller.getState().signedIn).toBe(true);
    expect(h.rows.get("profile:")?.rev).toBe(1);
  });

  it("switches saves for another account's session and uploads nothing of this one", async () => {
    for (const current of [null, "u2"]) {
      const o = owner(current);
      const h = harness({ saveOwner: o });
      h.records.set("profile:", env("a"));
      await h.controller.start();
      expect(o.claim).toHaveBeenCalledTimes(1);
      expect(o.claim.mock.calls[0]![0]).toBe("u1");
      expect(h.rows.size).toBe(0);
      expect(h.controller.getState().signedIn).toBe(false);
    }
  });

  it("asks the cloud whether the new account holds a profile", async () => {
    const o = owner(null);
    let answer: boolean | undefined;
    o.claim.mockImplementation(async (_userId, hasProfile) => {
      answer = await hasProfile();
    });
    const h = harness({ saveOwner: o });
    h.rows.set("profile:", {
      store: "profile",
      key: "",
      envelope: env("r"),
      rev: 1,
      deviceId: "x",
      updatedAt: 0,
    });
    await h.controller.start();
    expect(answer).toBe(true);
    h.rows.clear();
    const o2 = owner(null);
    o2.claim.mockImplementation(async (_userId, hasProfile) => {
      answer = await hasProfile();
    });
    await harness({ saveOwner: o2 }).controller.start();
    expect(answer).toBe(false);
  });

  it("a switch that cannot be stored says sign-in did not work and syncs nothing", async () => {
    const o = owner(null);
    o.claim.mockRejectedValueOnce(new Error("blocked"));
    const h = harness({ saveOwner: o });
    h.records.set("profile:", env("a"));
    await h.controller.start();
    expect(h.controller.getState()).toMatchObject({ signedIn: false, message: "signInFailed" });
    expect(h.rows.size).toBe(0);
  });

  it("settles the signed-out save at a boot with no session, and releases on sign-out", async () => {
    const signedOut = owner(null);
    await harness({ signedIn: false, saveOwner: signedOut }).controller.start();
    expect(signedOut.settleSignedOut).toHaveBeenCalledTimes(1);

    const o = owner("u1");
    const h = harness({ saveOwner: o });
    await h.controller.start();
    expect(o.settleSignedOut).not.toHaveBeenCalled();
    h.controller.signOut();
    await vi.waitFor(() => expect(o.release).toHaveBeenCalledTimes(1));
  });
});

describe("conflictFacts", () => {
  it("counts a profile's runs from its statistics, not its last run id", () => {
    expect(
      conflictFacts("profile", { statistics: { totalRuns: 12 }, lastSettledRunId: 1031183797 }),
    ).toEqual([{ key: "runs", value: 12 }]);
  });

  it("reads only figures that exist", () => {
    expect(conflictFacts("profile", { currency: { essenceBalance: 4 } })).toEqual([
      { key: "essence", value: 4 },
    ]);
    expect(conflictFacts("character", { bestRunScore: 9, tier: 2, runsCompleted: 3 })).toHaveLength(
      3,
    );
    expect(conflictFacts("profile", null)).toEqual([]);
  });
});
