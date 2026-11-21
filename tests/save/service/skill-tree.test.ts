/**
 * The skill tree through the real service (`12-save.md` §16.4): each camp operation is one
 * atomic profile write on the existing queue, so Essence (D1) and the tree (D10) change together.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { defaultProfile } from "@/services/save/defaults";
import { parseEnvelope } from "@/services/save/envelope";
import { SAVE_LOCAL_KEY, readRaw } from "@/services/save/storage";
import type { ProfileDoc } from "@/services/save/types";
import {
  V15_ENVELOPE,
  clone,
  drainWriteQueue,
  envelopeText,
  freshIndexedDb,
  installWriteSpy,
  plant,
  quietService,
} from "./env";

const B1 = "archer_quickdraw_t1";
const B2 = "archer_quickdraw_t2";

function funded(essence: number): ProfileDoc {
  const base = defaultProfile();
  return { ...base, currency: { ...base.currency, essenceBalance: essence } };
}

async function stored(): Promise<ProfileDoc> {
  const parsed = parseEnvelope<ProfileDoc>((await readRaw("profile", SAVE_LOCAL_KEY)) as string);
  if (!parsed.ok) throw new Error("stored profile must parse");
  return parsed.envelope.payload;
}

async function loaded(essence: number) {
  await plant("profile", SAVE_LOCAL_KEY, envelopeText(funded(essence)));
  const service = quietService();
  await service.load();
  return service;
}

describe("R-22.13, R-22.14 buying a point is one atomic profile write", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("allocating writes the node, the spend and the Essence deduction together in one put, and survives a reload", async () => {
    const service = await loaded(500);
    const spy = installWriteSpy();
    try {
      expect(await service.allocateTreeNode("archer", B1)).toMatchObject({ ok: true });
      expect(await service.allocateTreeNode("archer", B2)).toMatchObject({ ok: true });
      await drainWriteQueue();
      expect(spy.putsTo("profile")).toBe(2);
    } finally {
      spy.restore();
    }
    const onDisk = await stored();
    expect(onDisk.skillTrees.byClass.archer).toEqual({
      allocated: { [B1]: 1, [B2]: 1 },
      essenceSpent: 70,
    });
    expect(onDisk.currency.essenceBalance).toBe(430);

    const reloaded = await quietService().load();
    expect(reloaded.load.class).toBe("loaded");
    expect(reloaded.doc.skillTrees.byClass.archer).toEqual({
      allocated: { [B1]: 1, [B2]: 1 },
      essenceSpent: 70,
    });
    expect(reloaded.doc.currency.essenceBalance).toBe(430);
  });

  it("insufficient Essence is refused and changes nothing: no put, same bytes, same cache", async () => {
    const service = await loaded(29);
    const before = await readRaw("profile", SAVE_LOCAL_KEY);
    const spy = installWriteSpy();
    try {
      expect(await service.allocateTreeNode("archer", B1)).toEqual({
        ok: false,
        reason: "INSUFFICIENT_ESSENCE",
      });
      expect(await service.allocateTreeNode("archer", B2)).toEqual({
        ok: false,
        reason: "NOT_LINKED",
      });
      expect(await service.allocateTreeNode("druid", B1)).toEqual({
        ok: false,
        reason: "unknown-class",
      });
      await drainWriteQueue();
      expect(spy.putsTo("profile")).toBe(0);
      expect(await readRaw("profile", SAVE_LOCAL_KEY)).toBe(before);
      expect(service.peekProfile()).toEqual(funded(29));
    } finally {
      spy.restore();
    }
  });

  it("a burst of allocations in one tick chains: each sees the previous one's result, prices step 30 then 40", async () => {
    const service = await loaded(100);
    const [a, b] = await Promise.all([
      service.allocateTreeNode("archer", B1),
      service.allocateTreeNode("archer", B2),
    ]);
    expect(a.ok).toBe(true);
    expect(b.ok).toBe(true);
    const onDisk = await stored();
    expect(onDisk.currency.essenceBalance).toBe(30);
    expect(onDisk.skillTrees.byClass.archer.essenceSpent).toBe(70);
  });
});

describe("R-22.4 reset is one atomic profile write", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("reset refunds the spent Essence and clears the class in one put, and survives a reload", async () => {
    const service = await loaded(500);
    await service.allocateTreeNode("archer", B1);
    await service.allocateTreeNode("archer", B2);
    await drainWriteQueue();
    const spy = installWriteSpy();
    try {
      expect(await service.resetSkillTree("archer")).toMatchObject({ ok: true });
      await drainWriteQueue();
      expect(spy.putsTo("profile")).toBe(1);
    } finally {
      spy.restore();
    }
    const reloaded = await quietService().load();
    expect(reloaded.doc.skillTrees.byClass.archer).toEqual({ allocated: {}, essenceSpent: 0 });
    expect(reloaded.doc.currency.essenceBalance).toBe(500);
  });

  it("resetting an empty tree is refused nothing-to-reset and writes nothing", async () => {
    const service = await loaded(10);
    const spy = installWriteSpy();
    try {
      expect(await service.resetSkillTree("archer")).toEqual({
        ok: false,
        reason: "nothing-to-reset",
      });
      expect(await service.resetSkillTree("druid")).toEqual({ ok: false, reason: "unknown-class" });
      await drainWriteQueue();
      expect(spy.putsTo("profile")).toBe(0);
    } finally {
      spy.restore();
    }
  });
});

describe("R-22.21 a save written before rank 3 and 4 existed loads unchanged (12 §16.3)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("a 1.5 record holding rank-2 passives and a gated keystone loads as it was, with no refund", async () => {
    const payload = clone(V15_ENVELOPE["payload"] as ProfileDoc);
    // The densest holding the old rules allowed in one direction: its passives at rank 2,
    // the keystone bought at TREE_KEYSTONE_GATE, and rank-2 passives in a second direction.
    const archer = {
      allocated: {
        archer_quickdraw_a1: 2,
        archer_quickdraw_a2: 1,
        archer_quickdraw_a3: 2,
        archer_quickdraw_b1: 2,
        archer_quickdraw_sig: 1,
        archer_quickdraw_t1: 2,
        archer_quickdraw_t2: 2,
        archer_skysquall_t1: 2,
        archer_skysquall_t2: 2,
        hair_trigger: 1,
      },
      essenceSpent: 2310,
    };
    const mage = { allocated: { mage_ward_t1: 2, mage_ward_t2: 1 }, essenceSpent: 120 };
    payload.skillTrees = { byClass: { ...payload.skillTrees.byClass, archer, mage } };
    await plant("profile", SAVE_LOCAL_KEY, envelopeText(payload));
    const { doc, load } = await quietService().load();
    expect(load.class).toBe("loaded");
    expect(doc.skillTrees.byClass.archer).toEqual(archer);
    expect(doc.skillTrees.byClass.mage).toEqual(mage);
    expect(doc.currency.essenceBalance).toBe(payload.currency.essenceBalance);
    expect(doc).toEqual(payload);
  });
});
