/**
 * `tests/save/storage/transactions.test.ts` — `runTx`, the multi-store
 * transaction primitive. The load-bearing behaviour: ONE transaction spanning
 * arbitrary stores commits or aborts as a unit, so the settle path can write
 * the profile (carrying `lastSettledRunId` beside the Essence delta —
 * "never … in a separate transaction", `12-save.md:1098`) and the quarantine
 * copy in the same commit, and the §8.3 rotation order
 * (`12-save.md:934-941`) is one transaction too.
 *
 * Abort semantics, stated honestly: `fn` throws while the transaction is
 * still ACTIVE (the case here — every `await` inside `fn` is an IndexedDB
 * request, which keeps the transaction alive in its task); the primitive must
 * then abort, and per `12-save.md:945` "If the transaction is interrupted
 * anywhere in steps 1–3, it aborts and **neither** store is modified" —
 * asserted by `readRaw` re-reads, never by trusting the rejection alone.
 * fake-indexeddb implements the same spec task/microtask model as browsers
 * for this path and passes the WPT abort tests; the suite-wide WPT figure
 * (81.6%, README, checked via https://github.com/dumbmatter/fakeIndexedDB)
 * covers rare error edge cases, not this one — the residual caveat is
 * recorded in the task report rather than weakening an assertion.
 */

import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";

import {
  openSaveDb,
  quarantineAdd,
  quarantineCount,
  quarantineList,
  readRaw,
  runTx,
  SAVE_DB_VERSION,
  SAVE_LOCAL_KEY,
  SaveStorageError,
  type SaveTx,
  writeRecord,
  writeWithBackup,
} from "@/services/save/storage";
import { freshIndexedDb, rawOpen } from "./db-env";

beforeEach(() => {
  freshIndexedDb();
});

const PROFILE_BEFORE = '{"saveVersion":"1.1","payload":{"essenceBalance":100}}';
const QUARANTINE_KEEPER = "old-rejection";

/** Seed: profile holds PROFILE_BEFORE, quarantine holds exactly one entry. */
async function seed(): Promise<void> {
  await writeRecord("profile", SAVE_LOCAL_KEY, PROFILE_BEFORE);
  const key = await quarantineAdd(QUARANTINE_KEEPER, "seed");
  expect(Number.isInteger(key)).toBe(true);
}

describe("runTx — one transaction, arbitrary store lists, all-or-nothing", () => {
  it("commits profile + quarantine together in ONE transaction (the settle-path shape)", async () => {
    await seed();
    const after = '{"saveVersion":"1.1","payload":{"essenceBalance":1742}}';
    const key = await runTx(["profile", "quarantine"], "readwrite", async (tx) => {
      await tx.objectStore("profile").put(after, SAVE_LOCAL_KEY);
      const added = await tx.objectStore("quarantine").add({
        record: "rejected-bytes",
        reason: "in-tx",
        at: 1,
      });
      return typeof added === "number" ? added : -1;
    });

    // One commit produced BOTH effects, visible on fresh connections.
    expect(await readRaw("profile", SAVE_LOCAL_KEY)).toBe(after);
    expect(await quarantineCount()).toBe(2);
    const keys = (await quarantineList()).map((item) => item.key);
    expect(keys).toContain(key);
  });

  it("ABORTS across two stores: fn throws after writes to profile + quarantine — NEITHER store changed", async () => {
    await seed();
    const sentinel = new Error("forced abort from inside runTx's fn");

    await expect(
      runTx(["profile", "quarantine"], "readwrite", async (tx) => {
        await tx.objectStore("profile").put("SHOULD-NEVER-BE-COMMITTED", SAVE_LOCAL_KEY);
        await tx.objectStore("quarantine").add({ record: "never", reason: "never", at: 2 });
        throw sentinel;
      }),
    ).rejects.toBe(sentinel);

    // The load-bearing assertions — raw re-reads, not the rejection alone:
    expect(await readRaw("profile", SAVE_LOCAL_KEY)).toBe(PROFILE_BEFORE);
    expect(await quarantineCount()).toBe(1);
    const items = await quarantineList();
    expect(items).toHaveLength(1);
    expect(items[0]?.entry.record).toBe(QUARANTINE_KEEPER);
    expect(items[0]?.entry.reason).toBe("seed");
  });

  it("the §8.3 rotation is one transaction: get → promote → put → commit; an abort mid-way leaves BOTH stores unchanged", async () => {
    await writeRecord("profile", SAVE_LOCAL_KEY, "gen-A");
    // Successful rotation (steps 1–4 of 12-save.md:934-941, by hand):
    await runTx(["profile", "profile_backup"], "readwrite", async (tx) => {
      const old = await tx.objectStore("profile").get(SAVE_LOCAL_KEY);
      if (old !== undefined) await tx.objectStore("profile_backup").put(old, SAVE_LOCAL_KEY);
      await tx.objectStore("profile").put("gen-B", SAVE_LOCAL_KEY);
    });
    expect(await readRaw("profile", SAVE_LOCAL_KEY)).toBe("gen-B");
    expect(await readRaw("profile_backup", SAVE_LOCAL_KEY)).toBe("gen-A");

    // Abort inside the same store pair — "neither store is modified" (:945):
    const sentinel = new Error("forced abort in rotation");
    await expect(
      runTx(["profile", "profile_backup"], "readwrite", async (tx) => {
        const old = await tx.objectStore("profile").get(SAVE_LOCAL_KEY);
        if (old !== undefined) await tx.objectStore("profile_backup").put(old, SAVE_LOCAL_KEY);
        await tx.objectStore("profile").put("gen-C", SAVE_LOCAL_KEY);
        throw sentinel;
      }),
    ).rejects.toBe(sentinel);
    expect(await readRaw("profile", SAVE_LOCAL_KEY)).toBe("gen-B");
    expect(await readRaw("profile_backup", SAVE_LOCAL_KEY)).toBe("gen-A");
  });

  it("writeWithBackup is atomic too: a foreign abort at the same moment cannot half-rotate (F4 non-overwrite machinery)", async () => {
    await writeWithBackup("profile", SAVE_LOCAL_KEY, "gen-A");
    await writeWithBackup("profile", SAVE_LOCAL_KEY, "gen-B");
    expect(await readRaw("profile", SAVE_LOCAL_KEY)).toBe("gen-B");
    expect(await readRaw("profile_backup", SAVE_LOCAL_KEY)).toBe("gen-A");

    // Abort a rotation over the SAME pair through the primitive's door:
    const sentinel = new Error("abort the gen-C rotation");
    await expect(
      runTx(["profile", "profile_backup"], "readwrite", async (tx) => {
        const old = await tx.objectStore("profile").get(SAVE_LOCAL_KEY);
        if (old !== undefined) await tx.objectStore("profile_backup").put(old, SAVE_LOCAL_KEY);
        await tx.objectStore("profile").put("gen-C", SAVE_LOCAL_KEY);
        throw sentinel;
      }),
    ).rejects.toBe(sentinel);
    expect(await readRaw("profile", SAVE_LOCAL_KEY)).toBe("gen-B");
    expect(await readRaw("profile_backup", SAVE_LOCAL_KEY)).toBe("gen-A");
  });

  it("resolve means COMMITTED: after runTx resolves, a fresh connection sees the bytes", async () => {
    await runTx(["settings"], "readwrite", async (tx) => {
      await tx.objectStore("settings").put("settings-json", SAVE_LOCAL_KEY);
    });
    const db = await openSaveDb(); // a different handle = a different connection
    try {
      // idb's wrapped API: awaiting the request is the read.
      const seen = await db
        .transaction("settings", "readonly")
        .objectStore("settings")
        .get(SAVE_LOCAL_KEY);
      expect(seen).toBe("settings-json");
    } finally {
      db.close();
    }
  });

  it("resolve means tx.done was ALREADY resolved: runTx returns only after the COMMIT event", async () => {
    // The discriminating test for `await tx.done` in runTx (storage.ts —
    // §8.3 step 4, `12-save.md:941`; runTx's own contract: "Resolution means
    // the transaction committed: fn's result is returned only after tx.done
    // resolves"). No byte-read can catch a missing await: with the await
    // deleted, every microtask continuation still drains before the fake
    // scheduler's auto-commit task runs, so a fresh connection's read
    // returns the same bytes under BOTH hypotheses — the §6 control-variable
    // trap, measured here: deleting the await left the whole suite green,
    // including the "resolve means COMMITTED" read and the versionchange
    // probe below. What observably differs is exactly what the contract
    // states: `tx.done` must already be FULFILLED the instant runTx
    // resolves. The tx arrives through runTx's own callback, so this reads
    // the API's stated promise, not a private. And the observation is
    // microtask-only while commit arrives as a scheduler task, so it cannot
    // race: with the await, done fulfilled before runTx resolved, so its
    // handler lands within the two microtask drains below; with the await
    // deleted, done is still pending at resolve and no number of microtask
    // drains can settle it — the empty `seen` fails the equality.
    let captured: SaveTx<"readwrite"> | null = null;
    await runTx(["profile"], "readwrite", async (tx) => {
      captured = tx;
      await tx.objectStore("profile").put("settle-before-resolve", SAVE_LOCAL_KEY);
    });
    const seen: string[] = [];
    captured!.done.then(
      () => seen.push("committed"),
      () => seen.push("rejected"),
    );
    await Promise.resolve();
    await Promise.resolve();
    expect(seen).toEqual(["committed"]);
  });

  it("resolve also means the connection is RELEASED: a version+1 open after runTx is never blocked", async () => {
    // The discriminating test for the finally's `db.close()` (storage.ts
    // runTx — per-call connections; the long-lived handle is R-18.8's).
    // Delete that close and the connection stays open (never even
    // close-pending), so the version+1 open finds a live connection and the
    // spec fires `blocked` at the request — which rawOpen rejects on. With
    // the close in place, the connection is gone (or at worst close-pending,
    // which the blocked check excludes) and the versionchange runs freely.
    // Stated honestly, this probe does NOT catch `await tx.done` removal:
    // that break leaves the connection CLOSE-PENDING (close() ran behind a
    // live transaction), and fake-indexeddb's blocked check — like the
    // spec's — excludes close-pending connections
    // (FDBFactory.js runVersionchangeTransaction: `_closed || _closePending`
    // is not blocking); measured green under that break. The test above
    // owns that axis.
    const factory = freshIndexedDb();
    await runTx(["profile"], "readwrite", async (tx) => {
      await tx.objectStore("profile").put("commit-then-release", SAVE_LOCAL_KEY);
    });
    const probe = await rawOpen(factory, SAVE_DB_VERSION + 1);
    try {
      expect(probe.version).toBe(SAVE_DB_VERSION + 1); // the versionchange actually ran
    } finally {
      probe.close();
    }
  });

  it("readonly mode: reads work inside fn, writes are refused by IndexedDB (both directions)", async () => {
    await writeRecord("profile", SAVE_LOCAL_KEY, "read-only-view");
    const seen = await runTx(["profile"], "readonly", async (tx) =>
      tx.objectStore("profile").get(SAVE_LOCAL_KEY),
    );
    expect(seen).toBe("read-only-view");

    // idb's TYPES already reject a write under 'readonly' (`put` is typed
    // `Mode extends 'readonly' ? undefined : …`, idb entry.d.ts:376-394) —
    // TS2722 is the compile-time half. The cast is deliberate: it proves the
    // RUNTIME half, that IndexedDB refuses it even when the types are forced.
    await expect(
      runTx(["profile"], "readonly", async (tx) => {
        const store = tx.objectStore("profile") as unknown as {
          put(value: string, key: string): Promise<unknown>;
        };
        await store.put("nope", SAVE_LOCAL_KEY);
      }),
    ).rejects.toThrow();
    expect(await readRaw("profile", SAVE_LOCAL_KEY)).toBe("read-only-view");
  });

  it("a throw BEFORE any request aborts cleanly and changes nothing", async () => {
    await seed();
    const sentinel = new Error("throw before any request");
    await expect(
      runTx(["profile", "quarantine"], "readwrite", async () => {
        throw sentinel;
      }),
    ).rejects.toBe(sentinel);
    expect(await readRaw("profile", SAVE_LOCAL_KEY)).toBe(PROFILE_BEFORE);
    expect(await quarantineCount()).toBe(1);
  });

  it("fn's return value flows out of the committed transaction", async () => {
    const out = await runTx(["profile"], "readwrite", async (tx) => {
      await tx.objectStore("profile").put("v", SAVE_LOCAL_KEY);
      return { echoed: 42 } as const;
    });
    expect(out).toEqual({ echoed: 42 });
  });
});

describe("runTx — illegal transaction requests fail loudly", () => {
  it("rejects unknown store names, empty lists, duplicate lists and bad modes with typed errors", async () => {
    const cases: ReadonlyArray<readonly [Promise<unknown>, string]> = [
      [runTx(["bogus_store" as never], "readwrite", async () => undefined), "unknown-store"],
      [runTx([], "readwrite", async () => undefined), "invalid-store-list"],
      [runTx(["profile", "profile"], "readwrite", async () => undefined), "invalid-store-list"],
      [runTx(["profile"], "versionchange" as never, async () => undefined), "invalid-mode"],
    ];
    for (const [promise, kind] of cases) {
      let caught: unknown = null;
      try {
        await promise;
      } catch (error) {
        caught = error;
      }
      expect(caught, `expected kind "${kind}"`).toBeInstanceOf(SaveStorageError);
      expect((caught as SaveStorageError).kind).toBe(kind);
    }
  });
});
