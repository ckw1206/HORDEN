/**
 * The 1.1 → 1.2, 1.2 → 1.3, 1.3 → 1.4, 1.4 → 1.5 1.5 → 1.6 1.6 → 1.7, 1.7 → 1.8, 1.8 → 1.9 and 1.9 → 1.10 bumps through the real service (`12-save.md` §16.2): old profile
 * saves load with gold 0, an empty inventory and empty skill trees, settings and character
 * records of version 1.1 and 1.2 load under the 1.11 build with every field equal, an older record of those two kinds stays F5, a newer
 * record is refused (F4), and a loaded record is a fixed point.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { parseEnvelope } from "@/services/save/envelope";
import { SAVE_VERSION } from "@/services/save/migrations";
import { SAVE_LOCAL_KEY, readRaw } from "@/services/save/storage";
import type { ItemRecord, ProfileDoc } from "@/services/save/types";
import settings11 from "@/services/save/__fixtures__/settings_v1_1.json";
import character11 from "@/services/save/__fixtures__/character_v1_1.json";
import {
  V10_ENVELOPE,
  V11_ENVELOPE,
  V12_ENVELOPE,
  V111_PAYLOAD,
  drainWriteQueue,
  envelopeText,
  freshIndexedDb,
  installWriteSpy,
  plant,
  quietService,
} from "./env";

// A record saved before the audio fields keeps its values and gains their R-31.3 defaults. The
// fixture holds `reduceMotion: true` and no `shakeIntensity`, which is the old shake-off, so shake
// loads as 0 (R-28.15).
const SETTINGS_PAYLOAD = {
  ...(settings11 as { payload: object }).payload,
  masterVolume: 0.8,
  musicVolume: 0.6,
  sfxVolume: 0.8,
  audioMuted: false,
  shakeIntensity: 0,
  bloom: true,
  damageNumbers: true,
  cameraDistance: 1,
};
const CHARACTER_PAYLOAD = (character11 as { payload: unknown }).payload;

async function storedVersion(store: "profile" | "settings" | "characters", key: string) {
  const parsed = parseEnvelope<unknown>((await readRaw(store, key)) as string);
  if (!parsed.ok) throw new Error("stored record must parse");
  return parsed.envelope.saveVersion;
}

describe("profile: 1.0, 1.1 and 1.2 saves load under the 1.6 build (12 §16.2)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("a 1.0 save loads with goldBalance 0, an empty inventory and empty trees, and is written back at 1.10", async () => {
    await plant("profile", SAVE_LOCAL_KEY, JSON.stringify(V10_ENVELOPE));
    const { doc, load } = await quietService().load();
    expect(load.class).toBe("migrated");
    expect(doc.currency.goldBalance).toBe(0);
    expect(doc.inventory).toEqual({
      nextItemUid: 1,
      items: [],
      equipped: { archer: {}, mage: {}, warrior: {} },
      materials: { ember_shard: 0, aether_core: 0 },
      mendingSigils: 0,
      wardenSeals: 0,
      hardenedSeals: 0,
      nextGlyphUid: 1,
      glyphs: [],
      ink: 0,
      mastery: {},
      quarantined: [],
    });
    expect(doc.skillTrees).toEqual({
      byClass: {
        archer: { allocated: {}, essenceSpent: 0 },
        mage: { allocated: {}, essenceSpent: 0 },
        warrior: { allocated: {}, essenceSpent: 0 },
      },
    });
    expect(doc.currency.essenceBalance).toBe(742); // carried
    expect(await storedVersion("profile", SAVE_LOCAL_KEY)).toBe(SAVE_VERSION);
  });

  it("a 1.2 save loads equal to the 1.6 golden, in one migrated load with one write", async () => {
    await plant("profile", SAVE_LOCAL_KEY, JSON.stringify(V12_ENVELOPE));
    const spy = installWriteSpy();
    try {
      const { doc, load } = await quietService().load();
      expect(load.class).toBe("migrated");
      if (load.class === "migrated") expect(load.from).toBe("1.2");
      expect(doc).toEqual(V111_PAYLOAD);
      await drainWriteQueue();
      expect(spy.putsTo("profile")).toBe(1);
    } finally {
      spy.restore();
    }
    expect(await storedVersion("profile", SAVE_LOCAL_KEY)).toBe(SAVE_VERSION);
  });

  it("a 1.1 save loads equal to the 1.6 golden, in one migrated load with one write", async () => {
    await plant("profile", SAVE_LOCAL_KEY, JSON.stringify(V11_ENVELOPE));
    const spy = installWriteSpy();
    try {
      const { doc, load } = await quietService().load();
      expect(load.class).toBe("migrated");
      if (load.class === "migrated") expect(load.from).toBe("1.1");
      expect(doc).toEqual(V111_PAYLOAD);
      await drainWriteQueue();
      expect(spy.putsTo("profile")).toBe(1);
    } finally {
      spy.restore();
    }
  });

  it("idempotent: loading the written-back record again changes nothing and writes nothing", async () => {
    await plant("profile", SAVE_LOCAL_KEY, JSON.stringify(V11_ENVELOPE));
    const first = await quietService().load();
    const bytes = await readRaw("profile", SAVE_LOCAL_KEY);
    const spy = installWriteSpy();
    try {
      const second = await quietService().load();
      await drainWriteQueue();
      expect(second.load.class).toBe("loaded");
      expect(second.doc).toEqual(first.doc);
      expect(spy.putsTo("profile")).toBe(0);
      expect(await readRaw("profile", SAVE_LOCAL_KEY)).toBe(bytes);
    } finally {
      spy.restore();
    }
  });

  it("a profile newer than the build (1.11) is refused F4 and its bytes are never overwritten", async () => {
    const future = envelopeText(V111_PAYLOAD, { saveVersion: "1.12" });
    await plant("profile", SAVE_LOCAL_KEY, future);
    const service = quietService();
    const { load } = await service.load();
    expect(load.class).toBe("F4-refused");
    await expect(service.saveProfile({ ...V111_PAYLOAD } as ProfileDoc)).rejects.toThrow();
    expect(await readRaw("profile", SAVE_LOCAL_KEY)).toBe(future);
  });
});

describe("settings and character: 1.1 and 1.2 records load under the 1.6 build with every field equal (12 §16.2)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("settings 1.1: the loaded doc equals the payload, the record is rewritten at 1.10, and the reload is a fixed point", async () => {
    await plant("settings", SAVE_LOCAL_KEY, JSON.stringify(settings11));
    const service = quietService();
    const { doc, load } = await service.loadSettings();
    expect(load.class).toBe("migrated");
    expect(doc).toEqual(SETTINGS_PAYLOAD); // every field equal, none reset to a default
    await drainWriteQueue();
    expect(await storedVersion("settings", SAVE_LOCAL_KEY)).toBe(SAVE_VERSION);
    const again = await quietService().loadSettings();
    expect(again.load.class).toBe("loaded");
    expect(again.doc).toEqual(SETTINGS_PAYLOAD);
  });

  it("character 1.1: the loaded doc equals the payload, the record is rewritten at 1.10, and the reload is a fixed point", async () => {
    await plant("characters", "emberling", JSON.stringify(character11));
    const { doc, load } = await quietService().getCharacter("emberling");
    expect(load.class).not.toBe("F5-refused");
    expect(load.class).not.toBe("F6-fresh");
    expect(doc).toEqual(CHARACTER_PAYLOAD);
    await drainWriteQueue();
    expect(await storedVersion("characters", "emberling")).toBe(SAVE_VERSION);
    const again = await quietService().getCharacter("emberling");
    expect(again.load.class).toBe("loaded");
    expect(again.doc).toEqual(CHARACTER_PAYLOAD);
  });

  it("settings 1.2 and character 1.2: loaded with every field equal and rewritten at 1.10", async () => {
    await plant("settings", SAVE_LOCAL_KEY, envelopeText(SETTINGS_PAYLOAD, { saveVersion: "1.2" }));
    const settings = await quietService().loadSettings();
    expect(settings.load.class).toBe("migrated");
    expect(settings.doc).toEqual(SETTINGS_PAYLOAD);
    await plant("characters", "aquafin", envelopeText(CHARACTER_PAYLOAD, { saveVersion: "1.2" }));
    const character = await quietService().getCharacter("aquafin");
    expect(character.doc).toEqual(CHARACTER_PAYLOAD);
    await drainWriteQueue();
    expect(await storedVersion("settings", SAVE_LOCAL_KEY)).toBe(SAVE_VERSION);
    expect(await storedVersion("characters", "aquafin")).toBe(SAVE_VERSION);
  });

  it("a 1.0 settings record stays F5 (no step bridges 1.0), as does a 1.0 character record", async () => {
    await plant("settings", SAVE_LOCAL_KEY, envelopeText(SETTINGS_PAYLOAD, { saveVersion: "1.0" }));
    const settings = await quietService().loadSettings();
    expect(settings.load.class).toBe("F5-refused");
    await plant("characters", "aquafin", envelopeText(CHARACTER_PAYLOAD, { saveVersion: "1.0" }));
    const character = await quietService().getCharacter("aquafin");
    expect(character.load.class).toBe("F5-refused");
  });

  it("a settings or character record newer than the build is refused F4", async () => {
    await plant(
      "settings",
      SAVE_LOCAL_KEY,
      envelopeText(SETTINGS_PAYLOAD, { saveVersion: "1.12" }),
    );
    expect((await quietService().loadSettings()).load.class).toBe("F4-refused");
    await plant("characters", "aquafin", envelopeText(CHARACTER_PAYLOAD, { saveVersion: "1.12" }));
    expect((await quietService().getCharacter("aquafin")).load.class).toBe("F4-refused");
  });
});

describe("profile 1.10 round trip (12 §16.1)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  const item: ItemRecord = {
    uid: 3,
    baseId: "wildgrip_gloves",
    rarity: "rare",
    upgradeLevel: 2,
    affixes: [
      { affixId: "fierce", q: 0.8123456789 },
      { affixId: "honed", q: 1 },
    ],
    spent: { ember_shard: 8, aether_core: 0, gold: 69 },
    rerolls: 1,
    attempts: 3,
    awakening: 0,
    broken: true,
  };

  it("load → write → load is equal (a clean 1.10 record)", async () => {
    await plant("profile", SAVE_LOCAL_KEY, envelopeText(V111_PAYLOAD));
    const first = quietService();
    const loaded = await first.load();
    expect(loaded.load.class).toBe("loaded");
    await first.saveProfile(loaded.doc);
    const second = await quietService().load();
    expect(second.load.class).toBe("loaded");
    expect(second.doc).toEqual(loaded.doc);
  });

  it("write → read of a populated inventory returns the same document, floats included", async () => {
    const populated: ProfileDoc = {
      ...V111_PAYLOAD,
      currency: { essenceBalance: 10, goldBalance: 4321 },
      inventory: {
        nextItemUid: 9,
        items: [
          item,
          {
            ...item,
            uid: 8,
            baseId: "ashweave_robe",
            affixes: [{ affixId: "stout", q: 0.9 }],
            rarity: "common",
            upgradeLevel: 0,
            spent: { ember_shard: 0, aether_core: 0, gold: 0 },
            rerolls: 0,
            attempts: 0,
            awakening: 0,
            broken: false,
          },
        ],
        equipped: { archer: { gloves: 3 }, mage: { robe: 8 }, warrior: {} },
        materials: { ember_shard: 12, aether_core: 3 },
        mendingSigils: 2,
        wardenSeals: 0,
        hardenedSeals: 0,
        nextGlyphUid: 1,
        glyphs: [],
        ink: 0,
        mastery: {},
        quarantined: [{ ...item, uid: 5, baseId: "removed_base_item" }],
      },
    };
    const writer = quietService();
    await writer.load();
    await writer.saveProfile(populated);
    const { doc, load } = await quietService().load();
    expect(load.class).toBe("loaded"); // the write needed no repair on read
    expect(doc).toEqual(populated);
  });
});
