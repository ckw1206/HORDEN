/**
 * `app/hub/hub-port` — the profile's gold and inventory and the four camp operations
 * (`12` §16.4). Rules: R-23.17 (gold balance), R-23.8 (inventory, materials), R-23.1 (equip,
 * unequip), R-23.6 (upgrade), R-23.7 (salvage), R-23.20 (reroll), R-18.15 (hub-only).
 */

import { describe, expect, it, vi } from "vitest";
import { createHubPort, toProfileReadModel, type HubPortSave } from "@/app/hub";
import type { ProfileReadModel } from "@/core/contracts";
import type { ProfileDoc } from "@/services/save";
import { gearDoc, itemRecord, sampleItems } from "../../ui/gear-profile";
import { createCampSeam } from "./camp-seam";

function rig(doc: ProfileDoc, options: { live?: boolean; failWrite?: boolean } = {}) {
  const held = { doc };
  const seam = createCampSeam(
    () => held.doc,
    (next) => {
      held.doc = next;
    },
    { failWrite: () => options.failWrite === true },
  );
  const save: HubPortSave = {
    load: () => Promise.reject(new Error("unused")),
    peekProfile: () => held.doc,
    ...seam,
  };
  const changed = vi.fn<(profile: ProfileReadModel) => void>();
  const port = createHubPort({
    save,
    settings: { read: vi.fn(), write: vi.fn() },
    isRunLive: () => options.live === true,
    onProfileChanged: changed,
  });
  return { port, held, seam, changed };
}

const EQUIPPED = { archer: { weapon: 1 }, mage: {}, warrior: {} } as const;

describe("profile read model (R-23.17, R-23.8)", () => {
  it("R-23.17: carries the gold balance, and R-23.8 the materials", () => {
    const model = toProfileReadModel(gearDoc([], { gold: 4321, shards: 12, cores: 3 }));
    expect(model.goldBalance).toBe(4321);
    expect(model.inventory).toMatchObject({ emberShards: 12, aetherCores: 3, items: [] });
  });

  it("R-23.1: lists items by ascending uid with the equipped set per class", () => {
    const items = sampleItems().reverse();
    const model = toProfileReadModel(gearDoc(items, { equipped: EQUIPPED }));
    expect(model.inventory.items.map((item) => item.uid)).toEqual([1, 2, 3, 4]);
    expect(model.inventory.equipped["archer"]).toEqual({ weapon: 1 });
    expect(model.inventory.equipped["mage"]).toEqual({});
    expect(model.inventory.items[0]).toMatchObject({
      baseId: "windthread_longbow",
      rarity: "rare",
    });
  });

  it("R-23.8: never shows a quarantined item", () => {
    const doc = gearDoc([itemRecord(1)]);
    doc.inventory.quarantined.push(itemRecord(9, { baseId: "retired_base" }));
    expect(toProfileReadModel(doc).inventory.items.map((item) => item.uid)).toEqual([1]);
  });

  it("R-23.17: readProfile returns the cached document's gold and inventory", async () => {
    const r = rig(gearDoc(sampleItems(), { gold: 77 }));
    const model = await r.port.readProfile();
    expect(model.goldBalance).toBe(77);
    expect(model.inventory.items).toHaveLength(4);
  });
});

describe("camp operations commit and re-publish the profile", () => {
  it("R-23.1: equipItem equips, and a null uid unequips the slot", async () => {
    const r = rig(gearDoc(sampleItems(), { equipped: EQUIPPED }));
    expect(await r.port.equipItem("archer", "gloves", 3)).toEqual({ ok: true });
    expect(r.held.doc.inventory.equipped.archer.gloves).toBe(3);
    expect(r.changed).toHaveBeenLastCalledWith(
      expect.objectContaining({
        inventory: expect.objectContaining({
          equipped: expect.objectContaining({ archer: { weapon: 1, gloves: 3 } }),
        }),
      }),
    );
    expect(await r.port.equipItem("archer", "gloves", null)).toEqual({ ok: true });
    expect(r.held.doc.inventory.equipped.archer.gloves).toBeUndefined();
    expect(r.changed).toHaveBeenCalledTimes(2);
  });

  it("R-23.6: upgradeItem spends and publishes the new gold and level", async () => {
    const r = rig(gearDoc(sampleItems(), { gold: 1000, shards: 100 }));
    expect(await r.port.upgradeItem(3)).toEqual({ ok: true, upgrade: "success" });
    const published = r.changed.mock.calls[0]![0];
    expect(published.goldBalance).toBeLessThan(1000);
    expect(published.inventory.items.find((item) => item.uid === 3)?.upgradeLevel).toBe(1);
  });

  it("R-23.20: rerollAffix replaces the affix and counts the reroll", async () => {
    const r = rig(gearDoc(sampleItems(), { gold: 1000, shards: 100 }));
    expect(await r.port.rerollAffix(1, 0)).toEqual({ ok: true });
    expect(r.changed.mock.calls[0]![0].inventory.items.find((i) => i.uid === 1)?.rerolls).toBe(1);
  });

  it("R-23.7: salvageItem removes the item and credits the refund", async () => {
    const r = rig(gearDoc(sampleItems(), { shards: 1 }));
    expect(await r.port.salvageItem(3)).toEqual({ ok: true });
    const published = r.changed.mock.calls[0]![0];
    expect(published.inventory.items.map((i) => i.uid)).not.toContain(3);
    expect(published.inventory.emberShards).toBeGreaterThan(1);
  });
});

describe("awakening through the port (R-23.35)", () => {
  const rich = { gold: 99_999, shards: 999, cores: 99 };

  it("R-23.35: awakenItem spends and publishes the new star", async () => {
    const r = rig(gearDoc([itemRecord(3, { upgradeLevel: 10 })], rich));
    expect(await r.port.awakenItem(3)).toEqual({ ok: true });
    const published = r.changed.mock.calls[0]![0];
    expect(published.inventory.items[0]).toMatchObject({ uid: 3, upgradeLevel: 10, awakening: 1 });
    expect(published.goldBalance).toBeLessThan(99_999);
  });

  it("R-23.35: below the cap is NOT_ALLOWED, ★3 is MAX_LEVEL, a live run is RUN_LIVE; nothing is published", async () => {
    const below = rig(gearDoc([itemRecord(3, { upgradeLevel: 9 })], rich));
    expect(await below.port.awakenItem(3)).toEqual({ ok: false, reason: "NOT_ALLOWED" });
    const top = rig(gearDoc([itemRecord(3, { upgradeLevel: 22, awakening: 3 })], rich));
    expect(await top.port.awakenItem(3)).toEqual({ ok: false, reason: "MAX_LEVEL" });
    const live = rig(gearDoc([itemRecord(3, { upgradeLevel: 10 })], rich), { live: true });
    expect(await live.port.awakenItem(3)).toEqual({ ok: false, reason: "RUN_LIVE" });
    expect(live.seam.calls).toBe(0);
    for (const r of [below, top, live]) expect(r.changed).not.toHaveBeenCalled();
  });

  it("R-23.37: a ★2 awakening short of Warden Seals is INSUFFICIENT_MATERIALS; held, it spends them", async () => {
    const at14 = itemRecord(3, { upgradeLevel: 14, awakening: 1 });
    const short = rig(gearDoc([at14], { ...rich, wardenSeals: 7 }));
    expect(await short.port.awakenItem(3)).toEqual({ ok: false, reason: "INSUFFICIENT_MATERIALS" });
    expect(short.changed).not.toHaveBeenCalled();
    const held = rig(gearDoc([at14], { ...rich, wardenSeals: 8 }));
    expect(await held.port.awakenItem(3)).toEqual({ ok: true });
    const published = held.changed.mock.calls[0]![0];
    expect(published.inventory).toMatchObject({ wardenSeals: 0, hardenedSeals: 0 });
    expect(published.inventory.items[0]).toMatchObject({ uid: 3, awakening: 2 });
  });
});

describe("glyphs through the port (R-23.40, R-23.41)", () => {
  const bow = itemRecord(3, { baseId: "windthread_longbow" });
  const glyph = (uid: number, over = {}) => ({
    uid,
    trait: "damagePct" as const,
    level: 1,
    sub: "critChance" as const,
    rerolls: 0,
    socketedIn: null,
    ...over,
  });

  it("R-23.40: socketGlyph publishes the glyph in its weapon; a non-weapon is NOT_ALLOWED", async () => {
    const r = rig(gearDoc([bow, itemRecord(4)], { glyphs: [glyph(1)] }));
    expect(await r.port.socketGlyph(1, 3)).toEqual({ ok: true });
    const published = r.changed.mock.calls[0]![0];
    expect(published.inventory.glyphs).toEqual([
      { uid: 1, trait: "damagePct", level: 1, sub: "critChance", socketedIn: 3 },
    ]);
    const gloves = rig(gearDoc([bow, itemRecord(4)], { glyphs: [glyph(1)] }));
    expect(await gloves.port.socketGlyph(1, 4)).toEqual({ ok: false, reason: "NOT_ALLOWED" });
    expect(await gloves.port.socketGlyph(9, 3)).toEqual({ ok: false, reason: "NOT_FOUND" });
    expect(gloves.changed).not.toHaveBeenCalled();
  });

  it("R-23.41: fuse and reroll spend ink; short of it they are INSUFFICIENT_MATERIALS", async () => {
    const r = rig(gearDoc([bow], { glyphs: [glyph(1), glyph(2)], ink: 10 }));
    expect(await r.port.fuseGlyph(1)).toEqual({ ok: true });
    expect(r.changed.mock.calls[0]![0].inventory).toMatchObject({ ink: 6 });
    expect(await r.port.rerollGlyph(1)).toEqual({ ok: true });
    expect(r.changed.mock.calls[1]![0].inventory).toMatchObject({ ink: 0 });
    expect(await r.port.rerollGlyph(1)).toEqual({ ok: false, reason: "INSUFFICIENT_MATERIALS" });
    const top = rig(gearDoc([bow], { glyphs: [glyph(1, { level: 5 })], ink: 99 }));
    expect(await top.port.fuseGlyph(1)).toEqual({ ok: false, reason: "MAX_LEVEL" });
  });
});

describe("refusals change nothing (R-23.1, R-23.6, R-23.7)", () => {
  it("R-18.15: every operation is refused with RUN_LIVE before reaching the save", async () => {
    const r = rig(gearDoc(sampleItems(), { gold: 1000, shards: 100 }), { live: true });
    expect(await r.port.equipItem("archer", "gloves", 3)).toEqual({
      ok: false,
      reason: "RUN_LIVE",
    });
    expect(await r.port.equipItem("archer", "gloves", null)).toEqual({
      ok: false,
      reason: "RUN_LIVE",
    });
    expect(await r.port.upgradeItem(3)).toEqual({ ok: false, reason: "RUN_LIVE" });
    expect(await r.port.rerollAffix(1, 0)).toEqual({ ok: false, reason: "RUN_LIVE" });
    expect(await r.port.salvageItem(3)).toEqual({ ok: false, reason: "RUN_LIVE" });
    expect(r.seam.calls).toBe(0);
    expect(r.changed).not.toHaveBeenCalled();
  });

  it("R-23.6: a rejected write is WRITE_FAILED and publishes nothing", async () => {
    const r = rig(gearDoc(sampleItems(), { gold: 1000, shards: 100 }), { failWrite: true });
    expect(await r.port.upgradeItem(3)).toEqual({ ok: false, reason: "WRITE_FAILED" });
    expect(r.changed).not.toHaveBeenCalled();
    expect(r.held.doc.inventory.items.find((i) => i.uid === 3)?.upgradeLevel).toBe(0);
  });

  it("R-23.6: names gold, materials and the maximum level apart", async () => {
    const noGold = rig(gearDoc(sampleItems(), { gold: 0, shards: 100 }));
    expect(await noGold.port.upgradeItem(3)).toEqual({ ok: false, reason: "INSUFFICIENT_GOLD" });
    const noShards = rig(gearDoc(sampleItems(), { gold: 1000, shards: 0 }));
    expect(await noShards.port.upgradeItem(3)).toEqual({
      ok: false,
      reason: "INSUFFICIENT_MATERIALS",
    });
    const maxed = rig(gearDoc([itemRecord(3, { upgradeLevel: 10 })], { gold: 9999, shards: 999 }));
    expect(await maxed.port.upgradeItem(3)).toEqual({ ok: false, reason: "MAX_LEVEL" });
    expect(noGold.changed).not.toHaveBeenCalled();
  });

  it("R-23.7: an equipped item cannot be salvaged; an unknown uid is NOT_FOUND", async () => {
    const r = rig(gearDoc(sampleItems(), { equipped: EQUIPPED }));
    expect(await r.port.salvageItem(1)).toEqual({ ok: false, reason: "NOT_ALLOWED" });
    expect(await r.port.salvageItem(99)).toEqual({ ok: false, reason: "NOT_FOUND" });
    expect(await r.port.upgradeItem(99)).toEqual({ ok: false, reason: "NOT_FOUND" });
  });

  it("R-23.1: another class's item is NOT_ALLOWED, and an empty slot is NOT_FOUND", async () => {
    const r = rig(gearDoc(sampleItems(), { equipped: EQUIPPED }));
    expect(await r.port.equipItem("archer", "weapon", 2)).toEqual({
      ok: false,
      reason: "NOT_ALLOWED",
    });
    expect(await r.port.equipItem("archer", "hat", null)).toEqual({
      ok: false,
      reason: "NOT_FOUND",
    });
    expect(r.changed).not.toHaveBeenCalled();
  });
});
