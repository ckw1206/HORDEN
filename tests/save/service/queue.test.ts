/**
 * §8.4 `:952` serial mutex + §8.2 `:931-:933` merge window, observed at the
 * DATABASE: a transaction spy over `IDBDatabase.prototype.transaction`
 * records the maximum concurrent READWRITE overlap per store. Concurrent
 * settles never overlap (§8.4 "two writes never hold concurrent transactions
 * against the same store"), piggy-backed triggers coalesce into the still
 * queued write (ONE transaction carries every banked mutation — no lost
 * updates), and settings writes ride their own store chain (§8.1 T3's
 * deliberate exception: a profile write still waits behind the profile
 * write).
 */

import { beforeEach, describe, expect, it } from "vitest";
import { SaveService } from "@/services/save/save-service";
import { SAVE_LOCAL_KEY, readRecord } from "@/services/save/storage";
import type { ProfileDoc } from "@/services/save/types";
import { parseEnvelope } from "@/services/save/envelope";
import { defaultSettings } from "@/services/save/defaults";
import {
  V11_PAYLOAD,
  freshIndexedDb,
  goldenText,
  installTxSpy,
  installWriteSpy,
  makeResult,
  plant,
  type TxSpy,
} from "./env";

function quietService(): SaveService {
  return new SaveService({ log: () => undefined });
}

async function seeded(): Promise<SaveService> {
  await plant("profile", SAVE_LOCAL_KEY, goldenText());
  const service = quietService();
  await service.load();
  return service;
}

describe("§8.4 — concurrent settles serialize, coalesce, and lose nothing", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("three settles fired in one synchronous burst: ONE profile transaction (merge window), max concurrency 1, ALL THREE banked", async () => {
    const service = await seeded();
    const writeSpy = installWriteSpy();
    const txSpy: TxSpy = installTxSpy();
    try {
      const settles = Promise.all([
        service.settleRun(makeResult({ runSeed: 7001, essenceEarned: 10 })),
        service.settleRun(makeResult({ runSeed: 7002, essenceEarned: 20 })),
        service.settleRun(makeResult({ runSeed: 7003, essenceEarned: 30 })),
      ]);
      const results = await settles;

      expect(results.map((r) => r.alreadySettled)).toStrictEqual([false, false, false]);
      // Coalescing (§8.2 :931-:933): the 2nd and 3rd calls joined the queued
      // write of the 1st — and the write captures the cache when it RUNS, so
      // one transaction carries all three mutations.
      expect(writeSpy.putsTo("profile")).toBe(1);
      expect(txSpy.commits("profile")).toBe(1);
      expect(txSpy.maxConcurrent("profile")).toBe(1); // never two open profile txs (§8.4 :952)
      const stored = parseEnvelope<ProfileDoc>(
        (await readRecord("profile", SAVE_LOCAL_KEY)) as string,
      );
      if (stored.ok) {
        expect(stored.envelope.payload.currency.essenceBalance).toBe(742 + 60); // no lost update
        expect(stored.envelope.payload.lastSettledRunId).toBe(7003);
        expect(stored.envelope.payload.statistics.totalRuns).toBe(
          V11_PAYLOAD.statistics.totalRuns + 3,
        );
      }
    } finally {
      writeSpy.restore();
      txSpy.restore();
    }
  });

  it("a settle fired while a write is already RUNNING chains a SECOND transaction — still max concurrency 1, both land", async () => {
    const service = await seeded();
    const writeSpy = installWriteSpy();
    const txSpy = installTxSpy();
    try {
      const first = service.settleRun(makeResult({ runSeed: 8001, essenceEarned: 10 }));
      // Let the first job START (queue slot consumed) before firing the second:
      await new Promise((r) => setTimeout(r, 0));
      const second = service.settleRun(makeResult({ runSeed: 8002, essenceEarned: 20 }));
      await Promise.all([first, second]);
      expect(writeSpy.putsTo("profile")).toBe(2); // two transactions: one started, one chained
      expect(txSpy.commits("profile")).toBe(2);
      expect(txSpy.maxConcurrent("profile")).toBe(1);
      const stored = parseEnvelope<ProfileDoc>(
        (await readRecord("profile", SAVE_LOCAL_KEY)) as string,
      );
      if (stored.ok) expect(stored.envelope.payload.currency.essenceBalance).toBe(742 + 30);
    } finally {
      writeSpy.restore();
      txSpy.restore();
    }
  });

  it("settings ride their own chain: a settings flush and a settle each hold ≤1 transaction on THEIR store and both commit", async () => {
    const service = await seeded();
    await service.loadSettings();
    const txSpy = installTxSpy();
    try {
      await Promise.all([
        service.settleRun(makeResult({ runSeed: 9001, essenceEarned: 5 })),
        (async () => {
          service.saveSettings({ ...defaultSettings(), reduceMotion: true });
          await service.flushSettings();
        })(),
      ]);
      expect(txSpy.commits("profile")).toBe(1);
      expect(txSpy.commits("settings")).toBe(1);
      expect(txSpy.maxConcurrent("profile")).toBe(1);
      expect(txSpy.maxConcurrent("settings")).toBe(1);
    } finally {
      txSpy.restore();
    }
  });

  it("WriteSpy.reset() clears ARMED hooks and pending throws, not just counters (REV5-03 harness hygiene)", async () => {
    const service = await seeded();
    const spy = installWriteSpy();
    try {
      let hookFired = false;
      spy.onNextPutTo("profile", () => {
        hookFired = true;
      });
      spy.throwNextPutTo("profile");
      spy.reset();
      await service.settleRun(makeResult({ runSeed: 9501, essenceEarned: 1 }));
      // CONTROL (AGENTS §6 — the control variable must actually vary): this
      // settle DID make a put attempt on profile, so `hookFired === false`
      // below means RESET dropped the hook, not that the write never ran.
      // Before REV5-03 the surviving throw would have rejected this settle
      // outright and the hook would have fired on its put — both arms of
      // the leak are pinned by the two expectations below.
      expect(spy.putsTo("profile")).toBe(1);
      expect(hookFired).toBe(false);
    } finally {
      spy.restore();
    }
  });
});
