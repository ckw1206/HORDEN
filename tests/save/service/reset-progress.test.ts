/**
 * R-15.14 — the player's progress reset through the service. Both directions: every progress
 * store is empty afterwards and the next load is a first launch, AND the settings records are
 * byte-identical. An aborted transaction changes nothing, and an unwritable profile is refused.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { defaultProfile, defaultSettings } from "@/services/save/defaults";
import { ProfileWriteRefusedError } from "@/services/save/save-service";
import {
  SAVE_LOCAL_KEY,
  quarantineAdd,
  quarantineCount,
  readRecord,
  readRaw,
} from "@/services/save/storage";
import { freshIndexedDb, goldenText, plant, quietService } from "./env";

const CHAR = "thornback";

/** A loaded service over a store holding progress in every progress store and two settings writes. */
async function seededWithProgress() {
  await plant("profile", SAVE_LOCAL_KEY, goldenText());
  const service = quietService();
  await service.load();
  await service.loadSettings();
  await service.purchase("vitality"); // rotates the golden record into profile_backup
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
});
