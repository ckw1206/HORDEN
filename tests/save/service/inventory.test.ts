/**
 * The inventory through the real service (`12-save.md` §16.4): the settle credits loot in its one
 * transaction, and each camp operation is one atomic profile write on the existing queue.
 */
import { beforeEach, describe, expect, it } from "vitest";
import type { RunLootLedger } from "@/core/contracts";
import { awakenCost, rerollGold, upgradeCost } from "@/content/gear";
import { defaultProfile } from "@/services/save/defaults";
import { SAVE_LOCAL_KEY, readRaw } from "@/services/save/storage";
import { parseEnvelope } from "@/services/save/envelope";
import type { ItemRecord, ProfileDoc } from "@/services/save/types";
import {
  drainWriteQueue,
  envelopeText,
  freshIndexedDb,
  installWriteSpy,
  makeResult,
  plant,
  quietService,
} from "./env";

const GLOVES: ItemRecord = {
  uid: 1,
  baseId: "wildgrip_gloves",
  rarity: "epic",
  upgradeLevel: 0,
  affixes: [
    { affixId: "honed", q: 0.9 },
    { affixId: "fierce", q: 0.95 },
    { affixId: "sweeping", q: 0.85 },
  ],
  spent: { ember_shard: 0, aether_core: 0, gold: 0 },
  rerolls: 0,
  attempts: 0,
  awakening: 0,
  broken: false,
};

function funded(): ProfileDoc {
  const base = defaultProfile();
  return {
    ...base,
    currency: { ...base.currency, goldBalance: 50_000 },
    inventory: {
      ...base.inventory,
      nextItemUid: 2,
      items: [GLOVES],
      materials: { ember_shard: 300, aether_core: 20 },
    },
  };
}

async function stored(): Promise<ProfileDoc> {
  const parsed = parseEnvelope<ProfileDoc>((await readRaw("profile", SAVE_LOCAL_KEY)) as string);
  if (!parsed.ok) throw new Error("stored profile must parse");
  return parsed.envelope.payload;
}

describe("settle credits the run's loot in its one transaction (R-23.14)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  const loot: RunLootLedger = {
    items: [
      { baseId: "windthread_longbow", rarity: "rare", affixes: [{ affixId: "honed", q: 0.9 }] },
    ],
    emberShards: 12,
    aetherCores: 1,
    gold: 80,
    mendingSigils: 2,
  };

  it("R-23.14 one profile put carries the Essence fold and the credit; the result reports the loot; a reload reads it back", async () => {
    await plant("profile", SAVE_LOCAL_KEY, envelopeText(defaultProfile()));
    const service = quietService();
    await service.load();
    const spy = installWriteSpy();
    try {
      const result = await service.settleRun({
        ...makeResult({ runSeed: 31, outcome: "failure" }),
        loot,
      });
      await drainWriteQueue();
      expect(spy.putsTo("profile")).toBe(1);
      expect(result.alreadySettled).toBe(false);
      if (result.alreadySettled) return;
      expect(result.loot?.added.map((i) => i.uid)).toEqual([1]);
      const onDisk = await stored();
      expect(onDisk.inventory.items).toHaveLength(1);
      expect(onDisk.inventory.materials).toEqual({ ember_shard: 12, aether_core: 1 });
      expect(onDisk.currency.goldBalance).toBe(80);
      expect(onDisk.inventory.mendingSigils).toBe(2); // R-23.31, on a failure outcome
      expect(onDisk.lastSettledRunId).toBe(31);
      const reloaded = await quietService().load();
      expect(reloaded.load.class).toBe("loaded");
      expect(reloaded.doc).toEqual(onDisk);
    } finally {
      spy.restore();
    }
  });

  it("R-23.14 re-delivering the same settle credits nothing and writes nothing (§11.1)", async () => {
    await plant("profile", SAVE_LOCAL_KEY, envelopeText(defaultProfile()));
    const service = quietService();
    await service.load();
    await service.settleRun({ ...makeResult({ runSeed: 32 }), loot });
    const spy = installWriteSpy();
    try {
      const again = await service.settleRun({ ...makeResult({ runSeed: 32 }), loot });
      await drainWriteQueue();
      expect(again).toEqual({ alreadySettled: true });
      expect(spy.putsTo("profile")).toBe(0);
      expect((await stored()).inventory.items).toHaveLength(1);
    } finally {
      spy.restore();
    }
  });

  it("R-23.14 a settle without loot keeps the SettleResult shape of before (no `loot` key) and leaves the inventory alone", async () => {
    await plant("profile", SAVE_LOCAL_KEY, envelopeText(defaultProfile()));
    const service = quietService();
    await service.load();
    const result = await service.settleRun(makeResult({ runSeed: 33 }));
    expect(result).not.toHaveProperty("loot");
    expect((await stored()).inventory).toEqual(defaultProfile().inventory);
  });

  it("R-23.14 a burst of settles in one tick chains its credits: uids stay unique and monotone, nothing is lost", async () => {
    await plant("profile", SAVE_LOCAL_KEY, envelopeText(defaultProfile()));
    const service = quietService();
    await service.load();
    await Promise.all([
      service.settleRun({ ...makeResult({ runSeed: 41 }), loot }),
      service.settleRun({ ...makeResult({ runSeed: 42 }), loot }),
      service.settleRun({ ...makeResult({ runSeed: 43 }), loot }),
    ]);
    const onDisk = await stored();
    expect(onDisk.inventory.items.map((i) => i.uid)).toEqual([1, 2, 3]);
    expect(onDisk.inventory.nextItemUid).toBe(4);
    expect(onDisk.inventory.materials.ember_shard).toBe(36);
  });
});

describe("camp operations are atomic profile writes (12 §16.4)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  async function loaded() {
    await plant("profile", SAVE_LOCAL_KEY, envelopeText(funded()));
    const service = quietService();
    await service.load();
    return service;
  }

  it("equip is one put and persists; unequip is one put and persists", async () => {
    const service = await loaded();
    const spy = installWriteSpy();
    try {
      expect((await service.equipItem("archer", 1)).ok).toBe(true);
      await drainWriteQueue();
      expect(spy.putsTo("profile")).toBe(1);
      expect((await stored()).inventory.equipped.archer).toEqual({ gloves: 1 });
      expect((await service.unequipSlot("archer", "gloves")).ok).toBe(true);
      expect((await stored()).inventory.equipped.archer).toEqual({});
    } finally {
      spy.restore();
    }
  });

  it("a refusal writes nothing and leaves the cache and the stored record as they were", async () => {
    const service = await loaded();
    const before = await readRaw("profile", SAVE_LOCAL_KEY);
    const spy = installWriteSpy();
    try {
      expect(await service.equipItem("mage", 99)).toEqual({ ok: false, reason: "no-such-item" });
      expect(await service.salvageItem(99)).toEqual({ ok: false, reason: "no-such-item" });
      await drainWriteQueue();
      expect(spy.putsTo("profile")).toBe(0);
      expect(await readRaw("profile", SAVE_LOCAL_KEY)).toBe(before);
      expect(service.peekProfile()).toEqual(funded());
    } finally {
      spy.restore();
    }
  });

  it("R-23.6 upgrade writes the level, the spend and the gold together in one put", async () => {
    const service = await loaded();
    const spy = installWriteSpy();
    try {
      const out = await service.upgradeItem(1);
      expect(out.ok).toBe(true);
      await drainWriteQueue();
      expect(spy.putsTo("profile")).toBe(1);
      const cost = upgradeCost("epic", 0)!;
      const onDisk = await stored();
      expect(onDisk.inventory.items[0]!.upgradeLevel).toBe(1);
      expect(onDisk.inventory.items[0]!.spent).toEqual(cost);
      expect(onDisk.inventory.materials.ember_shard).toBe(300 - cost.ember_shard);
      expect(onDisk.currency.goldBalance).toBe(50_000 - cost.gold);
    } finally {
      spy.restore();
    }
  });

  it("R-23.35 awakening writes the star, the spend and the gold together in one put", async () => {
    await plant(
      "profile",
      SAVE_LOCAL_KEY,
      envelopeText({
        ...funded(),
        inventory: { ...funded().inventory, items: [{ ...GLOVES, upgradeLevel: 10 }] },
      }),
    );
    const service = quietService();
    await service.load();
    const spy = installWriteSpy();
    try {
      expect((await service.awakenItem(1)).ok).toBe(true);
      await drainWriteQueue();
      expect(spy.putsTo("profile")).toBe(1);
      const cost = awakenCost("epic", 0)!;
      const onDisk = await stored();
      expect(onDisk.inventory.items[0]).toMatchObject({ upgradeLevel: 10, awakening: 1 });
      expect(onDisk.inventory.items[0]!.spent).toEqual(cost);
      expect(onDisk.currency.goldBalance).toBe(50_000 - cost.gold);
      expect((await service.awakenItem(1)).ok).toBe(false);
    } finally {
      spy.restore();
    }
  });

  it("R-23.7 salvage removes the item and banks the refund in one put", async () => {
    const service = await loaded();
    const out = await service.salvageItem(1);
    expect(out.ok).toBe(true);
    const onDisk = await stored();
    expect(onDisk.inventory.items).toEqual([]);
    expect(onDisk.inventory.materials.ember_shard).toBeGreaterThan(300);
  });

  it("a synchronous burst of operations folds through the cache: equip, then upgrade twice, none lost", async () => {
    const service = await loaded();
    await Promise.all([
      service.equipItem("archer", 1),
      service.upgradeItem(1),
      service.upgradeItem(1),
    ]);
    const onDisk = await stored();
    expect(onDisk.inventory.equipped.archer).toEqual({ gloves: 1 });
    expect(onDisk.inventory.items[0]!.upgradeLevel).toBe(2);
    expect(onDisk.currency.goldBalance).toBe(
      50_000 - Math.ceil(upgradeCost("epic", 0)!.gold) - Math.ceil(upgradeCost("epic", 1)!.gold),
    );
  });

  it("R-23.20 a reroll persists, and a reload cannot change it: a second service rerolling the same stored state draws the same affix", async () => {
    const first = await loaded();
    const a = await first.rerollAffix(1, 1);
    if (!a.ok) throw new Error("setup");
    const onDisk = await stored();
    expect(onDisk.inventory.items[0]!.affixes[1]).toEqual(a.rolled);
    expect(onDisk.inventory.items[0]!.rerolls).toBe(1);
    expect(onDisk.currency.goldBalance).toBe(50_000 - rerollGold("epic", 0));

    await plant("profile", SAVE_LOCAL_KEY, envelopeText(funded())); // the same pre-reroll state, a fresh page
    const second = quietService();
    await second.load();
    const b = await second.rerollAffix(1, 1);
    if (!b.ok) throw new Error("setup");
    expect(b.rolled).toEqual(a.rolled);
  });

  it("a failed write rejects the operation and rolls the cache back to the committed profile (§8.4)", async () => {
    const service = await loaded();
    const before = await readRaw("profile", SAVE_LOCAL_KEY);
    const spy = installWriteSpy();
    try {
      spy.throwNextPutTo("profile");
      await expect(service.upgradeItem(1)).rejects.toThrow();
      expect(service.peekProfile()).toEqual(funded());
      expect(await readRaw("profile", SAVE_LOCAL_KEY)).toBe(before);
      // control, the other direction: the next attempt on the same service succeeds
      expect((await service.upgradeItem(1)).ok).toBe(true);
      expect((await stored()).inventory.items[0]!.upgradeLevel).toBe(1);
    } finally {
      spy.restore();
    }
  });
});
