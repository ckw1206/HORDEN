/**
 * `SaveService.applyRemote` (`17-backend-and-services.md` §8): a downloaded envelope is untrusted,
 * runs the local load pipeline, and replaces the local record through the rotation writer.
 */

import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it } from "vitest";
import { SAVE_LOCAL_KEY, readRecord } from "@/services/save/storage";
import { V111_PAYLOAD, envelopeText, freshIndexedDb, goldenText, plant, quietService } from "./env";
import type { CloudSaveStore } from "@/services/cloud";
import type { ProfileDoc } from "@/services/save/types";

beforeEach(() => {
  freshIndexedDb();
});

function withEssence(n: number): string {
  const p = structuredClone(V111_PAYLOAD) as ProfileDoc;
  p.currency.essenceBalance = n;
  return envelopeText(p, { saveVersion: "1.8" });
}

describe("SaveService.applyRemote", () => {
  it("installs a valid remote profile, reloads the cache and keeps the replaced copy as backup", async () => {
    await plant("profile", SAVE_LOCAL_KEY, goldenText());
    const service = quietService();
    await service.load();
    const before = (await service.loadProfile())?.currency.essenceBalance;
    const result = await service.applyRemote("profile", "", withEssence(4242));
    expect(result).toEqual({ applied: true });
    expect((await service.loadProfile())?.currency.essenceBalance).toBe(4242);
    expect(before).not.toBe(4242);
    const backup = await readRecord("profile_backup", SAVE_LOCAL_KEY);
    expect(JSON.parse(backup ?? "{}").payload.currency.essenceBalance).toBe(before);
  });

  it("refuses a corrupt or newer envelope and leaves the local record byte-identical", async () => {
    await plant("profile", SAVE_LOCAL_KEY, goldenText());
    const service = quietService();
    await service.load();
    const bad = await service.applyRemote("profile", "", "{not json");
    expect(bad).toEqual({ applied: false, reason: "invalid" });
    const tampered = withEssence(1).replace(/"value":"[0-9a-f]{16}"/, '"value":"0000000000000000"');
    expect(await service.applyRemote("profile", "", tampered)).toEqual({
      applied: false,
      reason: "invalid",
    });
    const newer = envelopeText(V111_PAYLOAD, { saveVersion: "99.0" });
    expect(await service.applyRemote("profile", "", newer)).toEqual({
      applied: false,
      reason: "newer",
    });
    expect(await readRecord("profile", SAVE_LOCAL_KEY)).toBe(goldenText());
  });

  it("exportRecord returns the stored text and listCharacterIds the stored keys", async () => {
    await plant("profile", SAVE_LOCAL_KEY, goldenText());
    const service = quietService();
    expect(await service.exportRecord("profile", "")).toBe(goldenText());
    expect(await service.exportRecord("settings", "")).toBeUndefined();
    expect(await service.listCharacterIds()).toEqual([]);
  });
});

// Compile-time check: SaveService satisfies the engine's store interface.
export const _satisfiesCloudSaveStore: CloudSaveStore | null = null as unknown as ReturnType<
  typeof quietService
>;
