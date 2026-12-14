/**
 * Weapon mastery and signature traits (R-23.43, R-23.44): the count a settled victory adds, the
 * signature glyph each rank pays, the base a signature glyph fits, its stat lines, the overflow
 * that never dissolves it, and the validator's repair of the 1.11 field. Pure functions over a
 * profile document.
 */
import { describe, expect, it } from "vitest";
import {
  BASE_ITEMS,
  BP_WEIGHT,
  GLYPH_BP_PER_LEVEL,
  GLYPH_CAPACITY,
  GLYPH_TRAIT_CAP_BP,
  GLYPH_TRAITS,
  glyphStatEntries,
  isGlyphTrait,
  MASTERY_RANK_VICTORIES,
  masteryRankOf,
  SIGNATURE_TRAITS,
  signatureTraitOf,
} from "@/content/gear";
import { EMPTY_LOOT_LEDGER } from "@/core/contracts";
import { defaultProfile } from "@/services/save/defaults";
import { creditGlyphs, creditMastery, fuseGlyph, socketGlyph } from "@/services/save/glyphs";
import { applySettle } from "@/services/save/settle";
import type { GlyphRecord, ItemRecord, ProfileDoc } from "@/services/save/types";
import { validateInventoryDoc } from "@/services/save/validate";
import { makeResult } from "./fixtures";
import { clone, deepFreeze } from "../service/env";

const BOW = "windthread_longbow";
const STAFF = "emberwood_staff";

function weapon(uid: number, baseId: string): ItemRecord {
  return {
    uid,
    baseId,
    rarity: "rare",
    upgradeLevel: 0,
    affixes: [{ affixId: "honed", q: 0.9 }],
    spent: { ember_shard: 0, aether_core: 0, gold: 0 },
    rerolls: 0,
    attempts: 0,
    awakening: 0,
    broken: false,
  };
}

function gale(uid: number, over: Partial<GlyphRecord> = {}): GlyphRecord {
  return {
    uid,
    trait: "gale_volley",
    level: 1,
    sub: "moveSpeedPct",
    rerolls: 0,
    socketedIn: null,
    ...over,
  };
}

function profileWith(items: ItemRecord[], glyphs: GlyphRecord[], ink = 0): ProfileDoc {
  const base = defaultProfile();
  return deepFreeze({
    ...base,
    inventory: { ...base.inventory, nextItemUid: 10, items, nextGlyphUid: 50, glyphs, ink },
  });
}

describe("R-23.44 the mastery constants and signature traits", () => {
  it("R-23.44: the ranks' victories", () => {
    expect(MASTERY_RANK_VICTORIES).toEqual([5, 15, 30, 50, 80]);
    expect([0, 4, 5, 14, 15, 79, 80, 500].map(masteryRankOf)).toEqual([0, 0, 1, 1, 2, 4, 5, 5]);
  });

  it("R-23.44: one signature per weapon base, ascending base id, two different glyph traits each", () => {
    const weapons = BASE_ITEMS.filter((base) => base.slot === "weapon").map((base) => base.id);
    expect(SIGNATURE_TRAITS.map((def) => def.baseId)).toEqual([...weapons].sort());
    for (const def of SIGNATURE_TRAITS) {
      expect(def.stats.every(isGlyphTrait)).toBe(true);
      expect(def.stats[0]).not.toBe(def.stats[1]);
      expect(GLYPH_TRAITS).not.toContain(def.id);
    }
    expect(signatureTraitOf(BOW)?.stats).toEqual(["basicAttackSpeedPct", "critChance"]);
  });
});

describe("R-23.43 mastery from settled victories", () => {
  it("R-23.43: a Normal or Hard victory with a weapon counts; Easy, a failure or no weapon does not", () => {
    const inv = clone(defaultProfile().inventory);
    expect(
      creditMastery(inv, { outcome: "victory" }, { difficulty: "Normal", weaponBaseId: BOW }),
    ).toEqual({ baseId: BOW, victories: 1, rankReached: null });
    expect(
      creditMastery(inv, { outcome: "victory" }, { difficulty: "Easy", weaponBaseId: BOW }),
    ).toBeNull();
    expect(
      creditMastery(inv, { outcome: "failure" }, { difficulty: "Hard", weaponBaseId: BOW }),
    ).toBeNull();
    expect(creditMastery(inv, { outcome: "victory" }, { difficulty: "Hard" })).toBeNull();
    expect(
      creditMastery(
        inv,
        { outcome: "victory" },
        { difficulty: "Hard", weaponBaseId: "wildgrip_gloves" },
      ),
    ).toBeNull();
    expect(inv.mastery).toEqual({ [BOW]: 1 });
  });

  it("R-23.43: each rank reached pays one signature glyph at the rank's level, with a drop's sub roll", () => {
    const inv = clone(defaultProfile().inventory);
    inv.mastery[BOW] = 4;
    inv.nextGlyphUid = 7;
    const report = creditMastery(
      inv,
      { outcome: "victory" },
      { difficulty: "Hard", weaponBaseId: BOW },
    );
    expect(report).toEqual({ baseId: BOW, victories: 5, rankReached: 1 });
    expect(inv.glyphs).toHaveLength(1);
    expect(inv.glyphs[0]).toMatchObject({
      uid: 7,
      trait: "gale_volley",
      level: 1,
      socketedIn: null,
    });
    expect(GLYPH_TRAITS).toContain(inv.glyphs[0]!.sub);
    expect(inv.nextGlyphUid).toBe(8);
    inv.mastery[BOW] = 79;
    creditMastery(inv, { outcome: "victory" }, { difficulty: "Normal", weaponBaseId: BOW });
    expect(inv.glyphs[1]).toMatchObject({ trait: "gale_volley", level: 5 });
    creditMastery(inv, { outcome: "victory" }, { difficulty: "Normal", weaponBaseId: BOW });
    expect(inv.glyphs).toHaveLength(2);
    expect(inv.mastery[BOW]).toBe(81);
  });

  it("R-23.43: the settle counts mastery from the run's setup and reports it", () => {
    const before = deepFreeze({
      ...defaultProfile(),
      inventory: { ...defaultProfile().inventory, mastery: { [STAFF]: 14 } },
    });
    const settled = applySettle(before, {
      ...makeResult({ runSeed: 92, mode: "classic", outcome: "victory", bossesDefeated: 0 }),
      loot: EMPTY_LOOT_LEDGER,
      setup: { difficulty: "Hard", weaponBaseId: STAFF },
    });
    expect(settled.doc.inventory.mastery).toEqual({ [STAFF]: 15 });
    expect(settled.loot?.mastery).toEqual({ baseId: STAFF, victories: 15, rankReached: 2 });
    expect(settled.doc.inventory.glyphs.map((g) => [g.trait, g.level])).toEqual([
      ["ember_bloom", 2],
    ]);
    expect(before.inventory.mastery).toEqual({ [STAFF]: 14 });
  });
});

describe("R-23.43 signature glyphs", () => {
  it("R-23.43: a signature glyph sockets only into its own base", () => {
    const before = profileWith([weapon(3, BOW), weapon(4, STAFF)], [gale(1)]);
    expect(socketGlyph(before, 1, 4)).toEqual({ ok: false, reason: "wrong-base" });
    const done = socketGlyph(before, 1, 3);
    expect(done.ok && done.doc.inventory.glyphs[0]!.socketedIn).toBe(3);
  });

  it("R-23.43: its main points go to both stats on its own base, held to the trait cap, and nothing elsewhere", () => {
    const lines = glyphStatEntries(
      [
        { trait: "gale_volley", level: 3, sub: "moveSpeedPct" },
        { trait: "critChance", level: 5, sub: "damagePct" },
      ],
      BOW,
    );
    expect(lines.map((line) => line.stat)).toEqual([
      "basicAttackSpeedPct",
      "critChance",
      "damagePct",
      "moveSpeedPct",
    ]);
    expect(lines[0]!.value).toBeCloseTo(3 * GLYPH_BP_PER_LEVEL * BP_WEIGHT.basicAttackSpeedPct, 10);
    expect(lines[1]!.value).toBeCloseTo(GLYPH_TRAIT_CAP_BP * BP_WEIGHT.critChance, 10);
    const elsewhere = glyphStatEntries(
      [{ trait: "gale_volley", level: 3, sub: "moveSpeedPct" }],
      STAFF,
    );
    expect(elsewhere.map((line) => line.stat)).toEqual(["moveSpeedPct"]);
  });

  it("R-23.43: two signature glyphs of one level fuse like any other", () => {
    const before = profileWith([], [gale(1), gale(2)], 4);
    const done = fuseGlyph(before, 1);
    expect(done.ok && done.doc.inventory.glyphs).toEqual([gale(1, { level: 2 })]);
  });

  it("R-23.43: the overflow never dissolves a signature glyph", () => {
    const inv = clone(defaultProfile().inventory);
    inv.glyphs = [
      gale(1),
      ...Array.from({ length: GLYPH_CAPACITY - 1 }, (_, i) => gale(i + 2, { trait: "damagePct" })),
    ];
    inv.nextGlyphUid = GLYPH_CAPACITY + 1;
    creditGlyphs(inv, 1);
    expect(inv.glyphs.map((g) => g.uid)).toContain(1);
    expect(inv.glyphs.filter((g) => g.socketedIn === null)).toHaveLength(GLYPH_CAPACITY);
    const full = clone(defaultProfile().inventory);
    full.glyphs = Array.from({ length: GLYPH_CAPACITY + 2 }, (_, i) => gale(i + 1));
    expect(creditGlyphs(full, 0)).toEqual({ found: 0, dissolvedInk: 0 });
    expect(full.glyphs).toHaveLength(GLYPH_CAPACITY + 2);
  });
});

describe("R-23.43 the validator repairs the 1.11 field", () => {
  it("R-23.43: drops non-weapon keys, clamps counts, and sets a signature glyph on another base loose", () => {
    const raw = {
      ...clone(defaultProfile().inventory),
      items: [weapon(3, STAFF), weapon(4, BOW)],
      mastery: { [BOW]: 12, [STAFF]: -3, wildgrip_gloves: 4, nope: 1 },
      glyphs: [gale(1, { socketedIn: 3 }), gale(2, { socketedIn: 4 })],
      nextGlyphUid: 3,
    };
    const out = validateInventoryDoc(raw);
    if (out.status !== "repaired") throw new Error(`expected a repair, got ${out.status}`);
    expect(out.value.mastery).toEqual({ [BOW]: 12, [STAFF]: 0 });
    expect(out.value.glyphs.map((g) => g.socketedIn)).toEqual([null, 4]);
  });

  it("R-23.43: a missing mastery map defaults to empty", () => {
    const raw = clone(defaultProfile().inventory) as unknown as Record<string, unknown>;
    delete raw["mastery"];
    const out = validateInventoryDoc(raw);
    if (out.status === "reject") throw new Error(out.reason);
    expect(out.value.mastery).toEqual({});
  });
});
