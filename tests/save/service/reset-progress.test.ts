/**
 * R-15.14 — the player's progress reset through the service. Both directions: every progress
 * store is empty afterwards and the next load is a first launch, AND the settings records are
 * byte-identical. An aborted transaction changes nothing, and an unwritable profile is refused.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { defaultProfile, defaultSettings } from "@/services/save/defaults";
import { ProfileWriteRefusedError, SaveService } from "@/services/save/save-service";
import {
  SAVE_LOCAL_KEY,
  quarantineAdd,
  quarantineCount,
  readRecord,
  readRaw,
} from "@/services/save/storage";
import {
  V13_ENVELOPE,
  V14_PAYLOAD,
  envelopeText,
  freshIndexedDb,
  goldenText,
  installReadFault,
  plant,
  quietService,
} from "./env";
import { historyEntry } from "../history-entry";

const CHAR = "thornback";

/** A loaded service over a store holding progress in every progress store and two settings writes. */
async function seededWithProgress() {
  await plant("profile", SAVE_LOCAL_KEY, goldenText());
  const service = quietService();
  await service.load();
  await service.loadSettings();
  await service.allocateTreeNode("archer", "archer_quickdraw_t1"); // rotates the golden record into profile_backup
  await service.settleCharacterRank(CHAR, {
    bestRunScore: 10,
    bestSurvivalTimeS: 5,
    runsCompleted: 1,
    tier: 0,
  });
  await service.settleCharacterRank(CHAR, {
    bestRunScore: 20,
    bestSurvivalTimeS: 9,
    runsCompleted: 2,
    tier: 1,
  });
  await service.appendRunHistory(historyEntry(1000));
  await service.appendRunHistory(historyEntry(2000)); // rotates the first history into history_backup
  await quarantineAdd("not a profile", "envelope_decode_failed");
  await service.saveSettings({ ...defaultSettings(), locale: "zh-Hant-TW", masterVolume: 0.3 });
  await service.flushSettings();
  await service.saveSettings({ ...defaultSettings(), locale: "zh-Hant-TW", masterVolume: 0.4 });
  await service.flushSettings();
  return service;
}

async function progressStores() {
  return {
    profile: await readRecord("profile", SAVE_LOCAL_KEY),
    profileBackup: await readRecord("profile_backup", SAVE_LOCAL_KEY),
    character: await readRecord("characters", CHAR),
    characterBackup: await readRecord("characters_backup", CHAR),
    history: await readRecord("history", SAVE_LOCAL_KEY),
    historyBackup: await readRecord("history_backup", SAVE_LOCAL_KEY),
    quarantine: await quarantineCount(),
  };
}

async function settingsStores() {
  return {
    settings: await readRaw("settings", SAVE_LOCAL_KEY),
    settingsBackup: await readRaw("settings_backup", SAVE_LOCAL_KEY),
  };
}

describe("resetProgress (R-15.14)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("R-15.14: erases every progress store and leaves a first-launch profile", async () => {
    const service = await seededWithProgress();
    const before = await progressStores();
    // The seed must hold progress in every store, or the erasure below proves nothing.
    expect(before.profile).toBeDefined();
    expect(before.profileBackup).toBeDefined();
    expect(before.character).toBeDefined();
    expect(before.characterBackup).toBeDefined();
    expect(before.history).toBeDefined();
    expect(before.historyBackup).toBeDefined();
    expect(before.quarantine).toBe(1);
    expect(service.peekProfile()).not.toStrictEqual(defaultProfile());

    const changes: unknown[] = [];
    service.subscribeProfileChange((doc) => changes.push(doc));
    await service.resetProgress();

    expect(await progressStores()).toStrictEqual({
      profile: undefined,
      profileBackup: undefined,
      character: undefined,
      characterBackup: undefined,
      history: undefined,
      historyBackup: undefined,
      quarantine: 0,
    });
    expect(service.peekProfile()).toStrictEqual(defaultProfile());
    expect(changes).toStrictEqual([defaultProfile()]);

    const next = quietService();
    const loaded = await next.load();
    expect(loaded.load).toMatchObject({ class: "F1-fresh", storeError: false, notice: null });
    expect(loaded.doc).toStrictEqual(defaultProfile());
    expect((await next.getCharacter(CHAR)).doc).toStrictEqual({
      bestRunScore: 0,
      bestSurvivalTimeS: 0,
      runsCompleted: 0,
      tier: 0,
    });
  });

  it("R-15.14: keeps the settings records byte for byte", async () => {
    const service = await seededWithProgress();
    const before = await settingsStores();
    expect(before.settings).toBeDefined();
    expect(before.settingsBackup).toBeDefined();
    const cached = service.peekSettings();

    await service.resetProgress();

    expect(await settingsStores()).toStrictEqual(before);
    expect(service.peekSettings()).toStrictEqual(cached);
    const next = quietService();
    expect((await next.loadSettings()).doc).toMatchObject({
      locale: "zh-Hant-TW",
      masterVolume: 0.4,
    });
  });

  it("the profile is writable again after the reset", async () => {
    const service = await seededWithProgress();
    await service.resetProgress();
    await service.saveProfile({
      ...defaultProfile(),
      currency: { essenceBalance: 7, goldBalance: 0 },
    });
    const next = quietService();
    expect((await next.load()).doc.currency.essenceBalance).toBe(7);
  });

  it("R-15.14: an aborted transaction leaves every store as it was", async () => {
    const service = await seededWithProgress();
    const progress = await progressStores();
    const settings = await settingsStores();
    const cached = service.peekProfile();
    const proto = (
      globalThis as unknown as { IDBObjectStore: { prototype: { clear(): IDBRequest } } }
    ).IDBObjectStore.prototype;
    const original = proto.clear;
    // The fault hits the last store cleared, after the others were cleared in the same transaction.
    proto.clear = function (this: { name: string }): IDBRequest {
      if (this.name === "quarantine") throw new Error("forced-clear-failure(test)");
      return original.call(this);
    };
    try {
      await expect(service.resetProgress()).rejects.toThrow("forced-clear-failure");
    } finally {
      proto.clear = original;
    }
    expect(await progressStores()).toStrictEqual(progress);
    expect(await settingsStores()).toStrictEqual(settings);
    expect(service.peekProfile()).toBe(cached);
  });

  it("is refused before a load has read the profile, and writes nothing", async () => {
    await plant("profile", SAVE_LOCAL_KEY, goldenText());
    const service = quietService();
    await expect(service.resetProgress()).rejects.toBeInstanceOf(ProfileWriteRefusedError);
    expect(await readRecord("profile", SAVE_LOCAL_KEY)).toBe(goldenText());
  });

  it("is refused after an F4 newer-build load, and the newer record survives", async () => {
    const newer = envelopeText(V14_PAYLOAD, { saveVersion: "9.9" });
    await plant("profile", SAVE_LOCAL_KEY, newer);
    const service = quietService();
    expect((await service.load()).load.class).toBe("F4-refused");
    const refusal = service.resetProgress();
    await expect(refusal).rejects.toBeInstanceOf(ProfileWriteRefusedError);
    await expect(refusal).rejects.toMatchObject({ reason: "newer-than-build" });
    expect(await readRecord("profile", SAVE_LOCAL_KEY)).toBe(newer);
    expect(await quarantineCount()).toBe(1);
  });

  it("is refused after a load whose read failed, and the unread record survives", async () => {
    await plant("profile", SAVE_LOCAL_KEY, goldenText());
    const service = quietService();
    const fault = installReadFault("profile");
    try {
      const { load } = await service.load();
      expect(load.class === "F1-fresh" && load.storeError).toBe(true);
    } finally {
      fault.restore();
    }
    const refusal = service.resetProgress();
    await expect(refusal).rejects.toBeInstanceOf(ProfileWriteRefusedError);
    await expect(refusal).rejects.toMatchObject({ reason: "read-failed" });
    expect(await readRecord("profile", SAVE_LOCAL_KEY)).toBe(goldenText());
  });
});

describe("resetProgress wins over a read that began before it (R-15.14)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("a character repair read before the reset does not write the old record back", async () => {
    await plant("profile", SAVE_LOCAL_KEY, goldenText());
    // A string tier is repaired on read, which queues a write-back of the read record.
    const repairable = { bestRunScore: 50, bestSurvivalTimeS: 30, runsCompleted: 4, tier: "2" };
    await plant("characters", CHAR, envelopeText(repairable));
    const service = quietService();
    await service.load();

    const [read] = await Promise.all([service.getCharacter(CHAR), service.resetProgress()]);

    // The read saw the old bytes, so its write-back was really issued.
    expect(read.load.class).toBe("repaired");
    expect(read.doc.bestRunScore).toBe(50);
    expect(await readRecord("characters", CHAR)).toBeUndefined();
    expect(await readRecord("characters_backup", CHAR)).toBeUndefined();
  });

  it("a load that read a newer record before the reset quarantines nothing and installs nothing", async () => {
    await plant("profile", SAVE_LOCAL_KEY, goldenText());
    const logs: Record<string, unknown>[] = [];
    const service = new SaveService({ log: (entry) => logs.push(entry) });
    await service.load();
    await plant("profile", SAVE_LOCAL_KEY, envelopeText(V14_PAYLOAD, { saveVersion: "9.9" }));

    const [reload] = await Promise.all([service.load(), service.resetProgress()]);

    expect(await quarantineCount()).toBe(0);
    expect(reload.load).toStrictEqual({
      class: "F1-fresh",
      storeError: false,
      notice: null,
      writeBack: false,
    });
    // The reload read the newer record before the reset cleared it, so the case is real.
    expect(logs).toContainEqual({ where: "loadProfile", supersededByReset: true });
    expect(service.peekProfile()).toStrictEqual(defaultProfile());
    // The reset's first-launch profile stays writable: the F4 refusal was never installed.
    await service.saveProfile({
      ...defaultProfile(),
      currency: { essenceBalance: 3, goldBalance: 0 },
    });
    expect((await quietService().load()).doc.currency.essenceBalance).toBe(3);
  });

  // The primary arm migrates the primary; the backup arm migrates the backup behind a corrupt primary.
  // Microtasks reach the primary arm's write-back. The backup arm installs only after its second
  // read, so its write-back is reached by yielding to the event loop; later turns let the load
  // finish before the reset, which is no race.
  const arms = [
    { arm: "primary", primary: JSON.stringify(V13_ENVELOPE), backup: undefined, turns: [1] },
    {
      arm: "backup",
      primary: "not a profile",
      backup: JSON.stringify(V13_ENVELOPE),
      turns: [2, 3],
    },
  ];
  for (const { arm, primary, backup, turns } of arms) {
    const delays = [
      ...[0, 1, 2, 3, 5, 8].map((n) => ({ n, unit: "microtasks" })),
      ...turns.map((n) => ({ n, unit: "event-loop turns" })),
    ];
    for (const { n, unit } of delays) {
      it(`a migrating ${arm} load still in flight when the reset commits reports the reset's profile (${n} ${unit})`, async () => {
        await plant("profile", SAVE_LOCAL_KEY, goldenText());
        const logs: Record<string, unknown>[] = [];
        const service = new SaveService({ log: (entry) => logs.push(entry) });
        await service.load();
        await plant("profile", SAVE_LOCAL_KEY, primary);
        if (backup !== undefined) await plant("profile_backup", SAVE_LOCAL_KEY, backup);

        const pending = service.load();
        for (let i = 0; i < n; i++) {
          await (unit === "microtasks"
            ? Promise.resolve()
            : new Promise((resolve) => setImmediate(resolve)));
        }
        let settled = false;
        void pending.then(() => {
          settled = true;
        });
        await service.resetProgress();
        // The load is still in flight when the reset commits, so the case is real.
        expect(settled).toBe(false);
        const reload = await pending;

        expect(reload.doc).toStrictEqual(defaultProfile());
        expect(reload.load).toStrictEqual({
          class: "F1-fresh",
          storeError: false,
          notice: null,
          writeBack: false,
        });
        expect(logs).toContainEqual({ where: "loadProfile", supersededByReset: true });
        expect(service.peekProfile()).toStrictEqual(defaultProfile());
        // A write-back queued before the reset may run after it; it writes the reset's cache.
        for (const store of ["profile", "profile_backup"] as const) {
          const raw = await readRecord(store, SAVE_LOCAL_KEY);
          if (raw !== undefined) {
            expect((JSON.parse(raw) as { payload: unknown }).payload).toStrictEqual(
              defaultProfile(),
            );
          }
        }
      });
    }
  }
});
