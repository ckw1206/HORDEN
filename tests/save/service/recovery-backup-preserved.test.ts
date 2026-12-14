/**
 * A recovery never lets corrupt bytes replace a good backup (`12-save.md` §9.2
 * "`profile_backup` always holds the immediately previous committed profile",
 * §9.3 step 2, §8.3 step 2's promote).
 *
 * After an F2 load recovers from `profile_backup`, the primary slot still holds
 * the corrupt record (§9.3: left in place). The next write's promote step must
 * not copy that record over the good backup. Axes crossed: how the primary is
 * corrupt (undecodable text, digest mismatch) x the write path (`settleRun`,
 * `saveProfile`, `allocateTreeNode`). Controls: a clean primary still rotates into the
 * backup, and the write itself still lands in the primary.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { parseEnvelope } from "@/services/save/envelope";
import { SaveService } from "@/services/save/save-service";
import { SAVE_LOCAL_KEY, readRaw } from "@/services/save/storage";
import type { ProfileDoc } from "@/services/save/types";
import {
  V14_ENVELOPE,
  V110_PAYLOAD,
  envelopeText,
  freshIndexedDb,
  goldenText,
  makeProfile,
  makeResult,
  plant,
  quietService,
} from "./env";

const GOOD_BACKUP = goldenText();

const CORRUPT_PRIMARIES: ReadonlyArray<readonly [string, string]> = [
  ["undecodable text", "this is not JSON {{{"],
  [
    "digest mismatch",
    JSON.stringify({ ...V14_ENVELOPE, integrity: { algo: "fnv1a64", value: "0000000000000000" } }),
  ],
];

type WritePath = (service: SaveService) => Promise<unknown>;

const WRITE_PATHS: ReadonlyArray<readonly [string, WritePath]> = [
  ["settleRun", (service) => service.settleRun(makeResult({ runSeed: 901, essenceEarned: 40 }))],
  ["saveProfile", (service) => service.saveProfile(makeProfile({ balance: 5 }))],
  [
    "allocateTreeNode",
    (service) => {
      (service as unknown as { profile: ProfileDoc }).profile = makeProfile({ balance: 100000 });
      return service.allocateTreeNode("archer", "archer_quickdraw_t1");
    },
  ],
];

describe("F2 recovery then a write (§9.2, §9.3)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  for (const [corruption, primary] of CORRUPT_PRIMARIES) {
    for (const [pathName, write] of WRITE_PATHS) {
      it(`${corruption} x ${pathName}: the backup keeps the recovered record's exact bytes and the primary gets the new write`, async () => {
        await plant("profile", SAVE_LOCAL_KEY, primary);
        await plant("profile_backup", SAVE_LOCAL_KEY, GOOD_BACKUP);
        const service = quietService();
        expect((await service.load()).load.class).toBe("recovered");

        await write(service);

        expect(await readRaw("profile_backup", SAVE_LOCAL_KEY)).toBe(GOOD_BACKUP);
        const stored = await readRaw("profile", SAVE_LOCAL_KEY);
        expect(stored).not.toBe(primary);
        expect(parseEnvelope(stored).ok).toBe(true);
        // The next load reads the new primary directly, not the recovery path.
        expect((await quietService().load()).load.class).toBe("loaded");
      });
    }
  }

  it("a second write after recovery rotates the first write into the backup (the guard is not a permanent freeze)", async () => {
    await plant("profile", SAVE_LOCAL_KEY, "this is not JSON {{{");
    await plant("profile_backup", SAVE_LOCAL_KEY, GOOD_BACKUP);
    const service = quietService();
    await service.load();
    await service.settleRun(makeResult({ runSeed: 902, essenceEarned: 40 }));
    const afterFirst = await readRaw("profile", SAVE_LOCAL_KEY);
    await service.settleRun(makeResult({ runSeed: 903, essenceEarned: 40 }));
    expect(await readRaw("profile_backup", SAVE_LOCAL_KEY)).toBe(afterFirst);
  });

  it("control: a clean primary still rotates into the backup on write (§8.3 step 2)", async () => {
    const primary = envelopeText(V110_PAYLOAD, { updatedAt: 1793000000009 });
    await plant("profile", SAVE_LOCAL_KEY, primary);
    await plant("profile_backup", SAVE_LOCAL_KEY, GOOD_BACKUP);
    const service = quietService();
    expect((await service.load()).load.class).toBe("loaded");
    await service.settleRun(makeResult({ runSeed: 904, essenceEarned: 40 }));
    expect(await readRaw("profile_backup", SAVE_LOCAL_KEY)).toBe(primary);
  });
});

/**
 * The same guard on the settings store and the characters store (§9.2 "every
 * store that has a backup slot"): a digest-mismatch primary left in place by an
 * F2 recovery must not replace the good backup on the next write.
 */
const GOOD_SETTINGS = {
  camSensitivity: 1.5,
  difficulty: "normal",
  reduceMotion: false,
  locale: "en-US",
  highContrastHud: false,
  masterVolume: 0.8,
  musicVolume: 0.6,
  sfxVolume: 0.8,
  audioMuted: false,
  shakeIntensity: 1,
  bloom: true,
  damageNumbers: true,
  cameraDistance: 1,
};
const GOOD_CHARACTER = { bestRunScore: 10, bestSurvivalTimeS: 20, runsCompleted: 3, tier: 1 };

function mismatched(payload: unknown): string {
  return envelopeText(payload, { integrityValue: "0000000000000000" });
}

describe("settings store: corrupt primary then a write (§9.2)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("digest-mismatch primary: the backup keeps the good bytes and the primary gets the write", async () => {
    const goodBackup = envelopeText(GOOD_SETTINGS);
    const bad = mismatched({ ...GOOD_SETTINGS, camSensitivity: 4 });
    await plant("settings", SAVE_LOCAL_KEY, bad);
    await plant("settings_backup", SAVE_LOCAL_KEY, goodBackup);
    const service = quietService();
    expect((await service.loadSettings()).load.class).toBe("recovered");

    const written = service.saveSettings({ ...GOOD_SETTINGS, camSensitivity: 2.5 } as never);
    await service.flushSettings();
    await written;

    expect(await readRaw("settings_backup", SAVE_LOCAL_KEY)).toBe(goodBackup);
    const stored = await readRaw("settings", SAVE_LOCAL_KEY);
    expect(stored).not.toBe(bad);
    expect(parseEnvelope(stored).ok).toBe(true);
  });

  it("control: an intact primary is promoted into the backup", async () => {
    const primary = envelopeText(GOOD_SETTINGS);
    await plant("settings", SAVE_LOCAL_KEY, primary);
    await plant(
      "settings_backup",
      SAVE_LOCAL_KEY,
      envelopeText({ ...GOOD_SETTINGS, camSensitivity: 3 }),
    );
    const service = quietService();
    expect((await service.loadSettings()).load.class).toBe("loaded");
    const written = service.saveSettings({ ...GOOD_SETTINGS, camSensitivity: 2.5 } as never);
    await service.flushSettings();
    await written;
    expect(await readRaw("settings_backup", SAVE_LOCAL_KEY)).toBe(primary);
  });
});

describe("characters store: corrupt primary then a write (§9.2)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("settleCharacterRank after a digest-mismatch recovery: the backup keeps the good bytes", async () => {
    const goodBackup = envelopeText(GOOD_CHARACTER);
    const bad = mismatched({ ...GOOD_CHARACTER, tier: 0 });
    await plant("characters", "c1", bad);
    await plant("characters_backup", "c1", goodBackup);
    const service = quietService();
    expect((await service.getCharacter("c1")).load.class).toBe("recovered");

    const result = await service.settleCharacterRank("c1", { ...GOOD_CHARACTER, tier: 2 });

    expect(result.written).toBe(true);
    expect(await readRaw("characters_backup", "c1")).toBe(goodBackup);
    const stored = await readRaw("characters", "c1");
    expect(stored).not.toBe(bad);
    expect(parseEnvelope(stored).ok).toBe(true);
  });

  it("control: settleCharacterRank over an intact primary promotes it", async () => {
    const primary = envelopeText(GOOD_CHARACTER);
    await plant("characters", "c1", primary);
    await plant("characters_backup", "c1", envelopeText({ ...GOOD_CHARACTER, tier: 0 }));
    const service = quietService();
    expect((await service.getCharacter("c1")).load.class).toBe("loaded");
    await service.settleCharacterRank("c1", { ...GOOD_CHARACTER, tier: 2 });
    expect(await readRaw("characters_backup", "c1")).toBe(primary);
  });

  type Merger = { mergeCharacterRecords(from: string, to: string): Promise<void> };

  it("merge path: a digest-mismatch `to` record does not replace the good backup", async () => {
    const goodBackup = envelopeText(GOOD_CHARACTER);
    await plant("characters", "old", envelopeText({ ...GOOD_CHARACTER, tier: 4 }));
    await plant("characters", "new", mismatched({ ...GOOD_CHARACTER, tier: 0 }));
    await plant("characters_backup", "new", goodBackup);
    await (quietService() as unknown as Merger).mergeCharacterRecords("old", "new");

    expect(await readRaw("characters_backup", "new")).toBe(goodBackup);
    expect(await readRaw("characters", "old")).toBeUndefined();
    expect(parseEnvelope(await readRaw("characters", "new")).ok).toBe(true);
  });

  it("merge path control: an intact `to` record is promoted into the backup", async () => {
    const to = envelopeText(GOOD_CHARACTER);
    await plant("characters", "old", envelopeText({ ...GOOD_CHARACTER, tier: 4 }));
    await plant("characters", "new", to);
    await (quietService() as unknown as Merger).mergeCharacterRecords("old", "new");
    expect(await readRaw("characters_backup", "new")).toBe(to);
  });
});
