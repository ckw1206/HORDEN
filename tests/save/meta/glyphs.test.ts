/**
 * Glyphs and ink (R-23.40, R-23.41, R-23.42): what a settled run pays, the overflow dissolve, the
 * three camp operations, the ink salvage returns, the stat lines a socketed weapon gives, and the
 * validator's repair of the 1.10 fields. Pure functions over a profile document.
 */
import { describe, expect, it } from "vitest";
import {
  BP_WEIGHT,
  GEAR_SALVAGE_INK,
  GLYPH_BP_PER_LEVEL,
  GLYPH_CAPACITY,
  GLYPH_DISSOLVE_INK,
  GLYPH_FUSE_INK,
  GLYPH_LEVEL_MAX,
  GLYPH_REROLL_INK,
  GLYPH_SOCKETS_BASE,
  GLYPH_SUB_BP,
  GLYPH_TRAIT_CAP_BP,
  GLYPH_TRAITS,
  GLYPHS_PER_BOSS,
  glyphSocketsOf,
  glyphStatEntries,
  itemStatEntries,
} from "@/content/gear";
import { EMPTY_LOOT_LEDGER } from "@/core/contracts";
import { defaultProfile } from "@/services/save/defaults";
import {
  creditGlyphs,
  fuseGlyph,
  glyphsForRun,
  rerollGlyph,
  rollGlyph,
  socketGlyph,
} from "@/services/save/glyphs";
import { salvageItem } from "@/services/save/inventory";
import { applySettle } from "@/services/save/settle";
import type { GlyphRecord, ItemRecord, ProfileDoc } from "@/services/save/types";
import { validateInventoryDoc } from "@/services/save/validate";
import { makeResult } from "./fixtures";
import { clone, deepFreeze } from "../service/env";

function weapon(over: Partial<ItemRecord> = {}): ItemRecord {
  return {
    uid: 3,
    baseId: "windthread_longbow",
    rarity: "rare",
    upgradeLevel: 2,
    affixes: [{ affixId: "honed", q: 0.9 }],
    spent: { ember_shard: 0, aether_core: 0, gold: 0 },
    rerolls: 0,
    attempts: 0,
    awakening: 0,
    broken: false,
    ...over,
  };
}

function glyph(uid: number, over: Partial<GlyphRecord> = {}): GlyphRecord {
  return {
    uid,
    trait: "damagePct",
    level: 1,
    sub: "critChance",
    rerolls: 0,
    socketedIn: null,
    ...over,
  };
}

function profileWith(items: ItemRecord[], glyphs: GlyphRecord[], ink = 0): ProfileDoc {
  const base = defaultProfile();
  return deepFreeze({
    ...base,
    inventory: {
      ...base.inventory,
      nextItemUid: 10,
      items,
      nextGlyphUid: glyphs.reduce((max, g) => Math.max(max, g.uid), 0) + 1,
      glyphs,
      ink,
    },
  });
}

describe("R-23.42 the glyph constants", () => {
  it("R-23.42: the table's values", () => {
    expect([GLYPH_LEVEL_MAX, GLYPH_BP_PER_LEVEL, GLYPH_SUB_BP, GLYPH_TRAIT_CAP_BP]).toEqual([
      5, 1.5, 1, 9,
    ]);
    expect([GLYPH_SOCKETS_BASE, GLYPHS_PER_BOSS, GLYPH_CAPACITY]).toEqual([1, 1, 40]);
    expect(GLYPH_FUSE_INK).toEqual([4, 8, 16, 32]);
    expect([GLYPH_REROLL_INK, GLYPH_DISSOLVE_INK]).toEqual([6, 2]);
    expect(GEAR_SALVAGE_INK).toEqual({ common: 1, rare: 2, epic: 4, ultimate: 8 });
  });
});

describe("R-23.40 glyph traits, sockets and stat lines", () => {
  it("R-23.40: the traits are every build stat key but elementPct, ascending", () => {
    expect(GLYPH_TRAITS).not.toContain("elementPct");
    expect([...GLYPH_TRAITS].sort()).toEqual([...GLYPH_TRAITS]);
    expect(GLYPH_TRAITS.length).toBe(Object.keys(BP_WEIGHT).length - 1);
  });

  it("R-23.40: a weapon has 1 + awakening sockets", () => {
    expect([0, 1, 2, 3].map((a) => glyphSocketsOf(a))).toEqual([1, 2, 3, 4]);
  });

  it("R-23.40: main 1.5 BP per level plus 1 BP sub, summed per trait and capped at 9 BP", () => {
    const lines = glyphStatEntries(
      [
        { trait: "damagePct", level: 5, sub: "critChance" },
        { trait: "damagePct", level: 5, sub: "moveSpeedPct" },
        { trait: "critChance", level: 1, sub: "damagePct" },
      ],
      "windthread_longbow",
    );
    expect(lines.map((line) => line.stat)).toEqual(["critChance", "damagePct", "moveSpeedPct"]);
    expect(lines[0]!.value).toBeCloseTo((1.5 + 1) * BP_WEIGHT.critChance, 10);
    expect(lines[1]!.value).toBeCloseTo(GLYPH_TRAIT_CAP_BP * BP_WEIGHT.damagePct, 10);
    expect(lines[2]!.value).toBeCloseTo(1 * BP_WEIGHT.moveSpeedPct, 10);
  });

  it("R-23.40: only a weapon that is not broken adds its glyph lines", () => {
    const glyphs = [{ trait: "damagePct", level: 2, sub: "critChance" }] as const;
    const plain = itemStatEntries({ ...weapon() });
    const socketed = itemStatEntries({ ...weapon(), glyphs });
    expect(socketed).toEqual([...plain, ...glyphStatEntries(glyphs, "windthread_longbow")]);
    expect(itemStatEntries({ ...weapon({ broken: true }), glyphs })).toEqual([]);
    const gloves = { ...weapon({ baseId: "wildgrip_gloves" }), glyphs };
    expect(itemStatEntries(gloves)).toEqual(itemStatEntries(weapon({ baseId: "wildgrip_gloves" })));
  });

  it("R-23.40: socketing, moving and taking a glyph out; a full weapon or a non-weapon refuses", () => {
    const gloves = weapon({ uid: 4, baseId: "wildgrip_gloves" });
    const bow2 = weapon({ uid: 5, awakening: 1 });
    const before = profileWith([weapon(), gloves, bow2], [glyph(1), glyph(2)]);
    const one = socketGlyph(before, 1, 3);
    expect(one.ok && one.doc.inventory.glyphs[0]!.socketedIn).toBe(3);
    if (!one.ok) return;
    expect(socketGlyph(one.doc, 2, 3)).toEqual({ ok: false, reason: "no-free-socket" });
    expect(socketGlyph(one.doc, 2, 4)).toEqual({ ok: false, reason: "not-a-weapon" });
    expect(socketGlyph(one.doc, 9, 3)).toEqual({ ok: false, reason: "no-such-glyph" });
    const moved = socketGlyph(one.doc, 1, 5);
    expect(moved.ok && moved.doc.inventory.glyphs[0]!.socketedIn).toBe(5);
    const out = socketGlyph(one.doc, 1, null);
    expect(out.ok && out.doc.inventory.glyphs[0]!.socketedIn).toBeNull();
    expect(before.inventory.glyphs[0]!.socketedIn).toBeNull();
  });

  it("R-23.40: taking a glyph out is refused while the loose glyphs are full", () => {
    const loose = Array.from({ length: GLYPH_CAPACITY }, (_, i) => glyph(i + 2));
    const before = profileWith([weapon()], [glyph(1, { socketedIn: 3 }), ...loose]);
    expect(socketGlyph(before, 1, null)).toEqual({ ok: false, reason: "glyphs-full" });
  });

  it("R-23.40, R-23.41: salvaging a weapon sets its glyphs loose and returns ink by rarity", () => {
    const before = profileWith([weapon({ rarity: "epic" })], [glyph(1, { socketedIn: 3 })], 1);
    const done = salvageItem(before, 3);
    expect(done.ok).toBe(true);
    if (!done.ok) return;
    expect(done.ink).toBe(GEAR_SALVAGE_INK.epic);
    expect(done.doc.inventory.ink).toBe(1 + GEAR_SALVAGE_INK.epic);
    expect(done.doc.inventory.glyphs[0]!.socketedIn).toBeNull();
  });
});

describe("R-23.41 glyph drops", () => {
  it("R-23.41: one glyph per boss on Normal or Hard, any outcome; none on Easy", () => {
    expect(glyphsForRun({ bossesDefeated: 3 }, { difficulty: "Normal" })).toBe(3);
    expect(glyphsForRun({ bossesDefeated: 2 }, { difficulty: "Hard" })).toBe(2);
    expect(glyphsForRun({ bossesDefeated: 3 }, { difficulty: "Easy" })).toBe(0);
    expect(glyphsForRun({ bossesDefeated: 0 }, { difficulty: "Hard" })).toBe(0);
  });

  it("R-23.41: a roll is a pure function of the uid, and its sub-trait is never its trait", () => {
    for (let uid = 1; uid <= 200; uid += 1) {
      const roll = rollGlyph(uid);
      expect(roll).toEqual(rollGlyph(uid));
      expect(roll.sub).not.toBe(roll.trait);
      expect(GLYPH_TRAITS).toContain(roll.trait);
    }
    const traits = new Set(Array.from({ length: 200 }, (_, i) => rollGlyph(i + 1).trait));
    expect(traits.size).toBe(GLYPH_TRAITS.length);
  });

  it("R-23.41: the settle credits level-1 glyphs with fresh uids and reports them", () => {
    const result = makeResult({
      runSeed: 91,
      mode: "classic",
      outcome: "failure",
      bossesDefeated: 2,
    });
    const before = deepFreeze(defaultProfile());
    const settled = applySettle(before, {
      ...result,
      loot: EMPTY_LOOT_LEDGER,
      setup: { difficulty: "Normal" },
    });
    expect(settled.doc.inventory.glyphs.map((g) => [g.uid, g.level, g.socketedIn])).toEqual([
      [1, 1, null],
      [2, 1, null],
    ]);
    expect(settled.doc.inventory.nextGlyphUid).toBe(3);
    expect(settled.loot?.glyphs).toEqual({ found: 2, dissolvedInk: 0 });
    expect(before.inventory.glyphs).toEqual([]);
    expect(applySettle(defaultProfile(), result).doc.inventory.glyphs).toEqual([]);
  });

  it("R-23.41: loose glyphs past the cap dissolve, lowest level then latest uid, into ink", () => {
    const inv = clone(defaultProfile().inventory);
    inv.glyphs = Array.from({ length: GLYPH_CAPACITY }, (_, i) =>
      glyph(i + 1, { level: i === 0 ? 1 : 2 }),
    );
    inv.glyphs.push(glyph(41, { level: 1, socketedIn: 3 }));
    inv.nextGlyphUid = 42;
    const report = creditGlyphs(inv, 2);
    expect(report).toEqual({ found: 2, dissolvedInk: 2 * GLYPH_DISSOLVE_INK });
    expect(inv.ink).toBe(2 * GLYPH_DISSOLVE_INK);
    expect(inv.glyphs.map((g) => g.uid)).not.toContain(43);
    expect(inv.glyphs.map((g) => g.uid)).not.toContain(42);
    expect(inv.glyphs.map((g) => g.uid)).toContain(1);
    expect(inv.glyphs.filter((g) => g.socketedIn === null)).toHaveLength(GLYPH_CAPACITY);
    expect(inv.nextGlyphUid).toBe(44);
  });
});

describe("R-23.41 fusing and rerolls", () => {
  it("R-23.41: fusing consumes the lowest-uid loose partner and keeps the glyph's sub and socket", () => {
    const before = profileWith(
      [weapon()],
      [
        glyph(1, { socketedIn: 3, sub: "evadeChance" }),
        glyph(2),
        glyph(3),
        glyph(4, { trait: "moveSpeedPct" }),
      ],
      GLYPH_FUSE_INK[0]!,
    );
    const done = fuseGlyph(before, 1);
    expect(done.ok).toBe(true);
    if (!done.ok) return;
    expect(done.doc.inventory.glyphs.map((g) => g.uid)).toEqual([1, 3, 4]);
    expect(done.doc.inventory.glyphs[0]).toMatchObject({
      level: 2,
      sub: "evadeChance",
      socketedIn: 3,
    });
    expect(done.doc.inventory.ink).toBe(0);
    expect(fuseGlyph(done.doc, 4)).toEqual({ ok: false, reason: "no-fuse-partner" });
  });

  it("R-23.41: fusing refuses a shortfall and a glyph at the top level", () => {
    const short = profileWith([], [glyph(1), glyph(2)], GLYPH_FUSE_INK[0]! - 1);
    expect(fuseGlyph(short, 1)).toEqual({ ok: false, reason: "no-ink" });
    const top = profileWith([], [glyph(1, { level: 5 }), glyph(2, { level: 5 })], 999);
    expect(fuseGlyph(top, 1)).toEqual({ ok: false, reason: "max-glyph-level" });
  });

  it("R-23.41: a reroll picks a new sub-trait, not the main or the current one, from a pure seed", () => {
    const before = profileWith([], [glyph(7)], GLYPH_REROLL_INK * 2);
    const one = rerollGlyph(before, 7);
    expect(one.ok).toBe(true);
    if (!one.ok) return;
    expect(one).toEqual(rerollGlyph(before, 7));
    const after = one.doc.inventory.glyphs[0]!;
    expect([after.sub === "damagePct", after.sub === "critChance"]).toEqual([false, false]);
    expect(after.rerolls).toBe(1);
    expect(one.doc.inventory.ink).toBe(GLYPH_REROLL_INK);
    const two = rerollGlyph(one.doc, 7);
    expect(two.ok && two.doc.inventory.ink).toBe(0);
    if (!two.ok) return;
    expect(rerollGlyph(two.doc, 7)).toEqual({ ok: false, reason: "no-ink" });
  });
});

describe("R-23.40, R-23.41 the validator repairs the 1.10 fields", () => {
  it("R-23.40: drops bad glyphs, clamps levels, unsockets past the sockets, and lifts nextGlyphUid", () => {
    const raw = {
      ...clone(defaultProfile().inventory),
      items: [weapon()],
      nextGlyphUid: 1,
      ink: -4,
      glyphs: [
        glyph(5, { socketedIn: 3 }),
        glyph(2, { socketedIn: 3, level: 9 }),
        glyph(2),
        glyph(6, { trait: "elementPct" }),
        glyph(7, { sub: "damagePct" }),
        glyph(8, { socketedIn: 77 }),
        "junk",
      ],
    };
    const out = validateInventoryDoc(raw);
    if (out.status !== "repaired") throw new Error(`expected a repair, got ${out.status}`);
    const inv = out.value;
    expect(inv.glyphs.map((g) => [g.uid, g.level, g.socketedIn])).toEqual([
      [2, GLYPH_LEVEL_MAX, 3],
      [5, 1, null],
      [8, 1, null],
    ]);
    expect(inv.nextGlyphUid).toBe(9);
    expect(inv.ink).toBe(0);
  });

  it("R-23.41: a missing glyph list and ink default without loss", () => {
    const raw = clone(defaultProfile().inventory) as unknown as Record<string, unknown>;
    delete raw["glyphs"];
    delete raw["ink"];
    delete raw["nextGlyphUid"];
    const out = validateInventoryDoc(raw);
    if (out.status === "reject") throw new Error(out.reason);
    expect([out.value.glyphs, out.value.ink, out.value.nextGlyphUid]).toEqual([[], 0, 1]);
  });
});
