/**
 * Seals (R-23.37) and the Proving Grounds (R-23.38): what a settled run pays, that the settle
 * banks it capped in the same document, that ★2 and ★3 awakenings spend seals, and the
 * validator's repair of the 1.9 counts. Pure functions over a profile document.
 */
import { describe, expect, it } from "vitest";
import {
  CHALLENGE_DEFS,
  GAUNTLET_HARDENED_SEALS,
  PROVING_GROUNDS_HARDENED_SEALS,
  PROVING_GROUNDS_REWARD_MULT,
  challengeById,
} from "@/content/challenges";
import {
  GEAR_AWAKEN_SEALS,
  HARDENED_SEALS_PER_HARD_VICTORY,
  MATERIAL_STACK_MAX,
  WARDEN_SEALS_PER_VICTORY,
  awakenSealCost,
  levelCapOf,
} from "@/content/gear";
import { defaultProfile } from "@/services/save/defaults";
import { awakenItem, lootReportHasNews, salvageItem } from "@/services/save/inventory";
import { sealsForRun } from "@/services/save/seals";
import { applySettle } from "@/services/save/settle";
import type { ItemRecord, ProfileDoc } from "@/services/save/types";
import { validateInventoryDoc } from "@/services/save/validate";
import { makeResult } from "./fixtures";
import { clone, deepFreeze } from "../service/env";

const victory = { outcome: "victory", bossesDefeated: 3 } as const;

function item(over: Partial<ItemRecord> = {}): ItemRecord {
  return {
    uid: 5,
    baseId: "wildgrip_gloves",
    rarity: "epic",
    upgradeLevel: levelCapOf(1),
    affixes: [{ affixId: "fierce", q: 0.9 }],
    spent: { ember_shard: 0, aether_core: 0, gold: 0 },
    rerolls: 0,
    attempts: 0,
    awakening: 1,
    broken: false,
    ...over,
  };
}

function profileWith(record: ItemRecord, warden: number, hardened: number): ProfileDoc {
  const base = defaultProfile();
  return {
    ...base,
    currency: { ...base.currency, goldBalance: 1_000_000 },
    inventory: {
      ...base.inventory,
      nextItemUid: record.uid + 1,
      items: [record],
      materials: { ember_shard: 9999, aether_core: 9999 },
      wardenSeals: warden,
      hardenedSeals: hardened,
    },
  };
}

describe("R-23.37 the seals a run pays", () => {
  it("R-23.37: a Normal victory pays one Warden Seal plus one per boss, and no Hardened Seal", () => {
    expect(sealsForRun(victory, { difficulty: "Normal" })).toEqual({
      warden: WARDEN_SEALS_PER_VICTORY + 3,
      hardened: 0,
    });
  });

  it("R-23.37: a Hard victory also pays a Hardened Seal; an Easy one pays no Warden Seal", () => {
    expect(sealsForRun(victory, { difficulty: "Hard" })).toEqual({
      warden: WARDEN_SEALS_PER_VICTORY + 3,
      hardened: HARDENED_SEALS_PER_HARD_VICTORY,
    });
    expect(sealsForRun(victory, { difficulty: "Easy" })).toEqual({ warden: 0, hardened: 0 });
  });

  it("R-23.37: a challenge's own Hardened Seals need only the victory (Gauntlet on Easy)", () => {
    expect(sealsForRun(victory, { difficulty: "Easy", challengeId: "gauntlet" })).toEqual({
      warden: 0,
      hardened: GAUNTLET_HARDENED_SEALS,
    });
  });

  it("R-23.37, R-23.38: a Proving Grounds victory on Hard pays the Hard seal and its own three", () => {
    expect(sealsForRun(victory, { difficulty: "Hard", challengeId: "proving_grounds" })).toEqual({
      warden: WARDEN_SEALS_PER_VICTORY + 3,
      hardened: HARDENED_SEALS_PER_HARD_VICTORY + PROVING_GROUNDS_HARDENED_SEALS,
    });
  });

  it("R-23.37: a failure or an abandoned run pays nothing, whatever its setup", () => {
    for (const outcome of ["failure", "abandoned"] as const) {
      expect(
        sealsForRun(
          { outcome, bossesDefeated: 4 },
          { difficulty: "Hard", challengeId: "gauntlet" },
        ),
      ).toEqual({ warden: 0, hardened: 0 });
    }
  });

  it("R-23.37: only Gauntlet and the Proving Grounds carry Hardened Seals of their own", () => {
    expect(
      CHALLENGE_DEFS.filter((def) => (def.hardenedSeals ?? 0) > 0).map((def) => def.id),
    ).toEqual(["gauntlet", "proving_grounds"]);
  });
});

describe("R-23.37 the settle banks seals", () => {
  it("R-23.37: a victory with a setup banks its seals in the settled document, capped at the stack", () => {
    const before = deepFreeze(defaultProfile());
    const result = makeResult({
      runSeed: 77,
      mode: "classic",
      outcome: "victory",
      bossesDefeated: 2,
    });
    const settled = applySettle(before, { ...result, setup: { difficulty: "Hard" } });
    expect([settled.doc.inventory.wardenSeals, settled.doc.inventory.hardenedSeals]).toEqual([
      WARDEN_SEALS_PER_VICTORY + 2,
      HARDENED_SEALS_PER_HARD_VICTORY,
    ]);
    expect([before.inventory.wardenSeals, before.inventory.hardenedSeals]).toEqual([0, 0]);

    const full = clone(defaultProfile());
    full.inventory.wardenSeals = MATERIAL_STACK_MAX - 1;
    const capped = applySettle(full, { ...result, setup: { difficulty: "Normal" } });
    expect(capped.doc.inventory.wardenSeals).toBe(MATERIAL_STACK_MAX);
  });

  it("R-23.37: a payload without a setup, or a re-delivered one, banks no seal", () => {
    const result = makeResult({
      runSeed: 78,
      mode: "classic",
      outcome: "victory",
      bossesDefeated: 2,
    });
    const bare = applySettle(defaultProfile(), result);
    expect([bare.doc.inventory.wardenSeals, bare.doc.inventory.hardenedSeals]).toEqual([0, 0]);
    const once = applySettle(defaultProfile(), { ...result, setup: { difficulty: "Hard" } }).doc;
    const again = applySettle(once, { ...result, setup: { difficulty: "Hard" } });
    expect(again.event).toBeNull();
    expect(again.doc).toBe(once);
  });

  it("R-23.37: the settle's loot report names the seals it paid, so the results screen can list them", () => {
    const result = makeResult({
      runSeed: 79,
      mode: "classic",
      outcome: "victory",
      bossesDefeated: 1,
    });
    const paid = applySettle(defaultProfile(), { ...result, setup: { difficulty: "Hard" } }).loot!;
    expect(paid.seals).toEqual({
      warden: WARDEN_SEALS_PER_VICTORY + 1,
      hardened: HARDENED_SEALS_PER_HARD_VICTORY,
    });
    expect(lootReportHasNews(paid)).toBe(true);
    const easy = applySettle(defaultProfile(), { ...result, setup: { difficulty: "Easy" } }).loot!;
    expect(easy.seals).toEqual({ warden: 0, hardened: 0 });
    expect(lootReportHasNews(easy)).toBe(false);
    expect(applySettle(defaultProfile(), result).loot!.seals).toBeUndefined();
  });
});

describe("R-23.37 awakening spends seals", () => {
  it("R-23.37: ★0 → ★1 takes no seal, ★1 → ★2 takes Warden Seals, ★2 → ★3 takes Hardened Seals", () => {
    expect(GEAR_AWAKEN_SEALS.map((row) => [row.warden, row.hardened])).toEqual([
      [0, 0],
      [8, 0],
      [0, 5],
    ]);
    expect(awakenSealCost(3)).toBeNull();
    expect(awakenSealCost(-1)).toBeNull();
  });

  it("R-23.37: ★1 → ★2 is refused with no change one Warden Seal short, and spends exactly its seals when held", () => {
    const short = deepFreeze(profileWith(item(), 7, 99));
    expect(awakenItem(short, 5)).toEqual({ ok: false, reason: "no-seal" });
    const funded = deepFreeze(profileWith(item(), 9, 99));
    const done = awakenItem(funded, 5);
    if (!done.ok) throw new Error(`expected ok, got ${done.reason}`);
    expect(done.awakening).toBe(2);
    expect([done.doc.inventory.wardenSeals, done.doc.inventory.hardenedSeals]).toEqual([1, 99]);
  });

  it("R-23.37: ★2 → ★3 needs Hardened Seals, and a salvage refunds no seal", () => {
    const at2 = item({ awakening: 2, upgradeLevel: levelCapOf(2) });
    expect(awakenItem(deepFreeze(profileWith(at2, 99, 4)), 5)).toEqual({
      ok: false,
      reason: "no-seal",
    });
    const done = awakenItem(deepFreeze(profileWith(at2, 99, 5)), 5);
    if (!done.ok) throw new Error(`expected ok, got ${done.reason}`);
    expect(done.doc.inventory.hardenedSeals).toBe(0);
    const salvaged = salvageItem(done.doc, 5);
    if (!salvaged.ok) throw new Error(`expected ok, got ${salvaged.reason}`);
    expect([salvaged.doc.inventory.wardenSeals, salvaged.doc.inventory.hardenedSeals]).toEqual([
      99, 0,
    ]);
  });
});

describe("R-23.37 the validator repairs the seal counts", () => {
  it("R-23.37: a missing, negative or fractional count is repaired to a legal count", () => {
    const inv = clone(defaultProfile().inventory) as unknown as Record<string, unknown>;
    delete inv["wardenSeals"];
    inv["hardenedSeals"] = -3;
    const out = validateInventoryDoc(inv);
    expect(out.status).toBe("repaired");
    if (out.status === "reject") return;
    expect([out.value.wardenSeals, out.value.hardenedSeals]).toEqual([0, 0]);
    expect(validateInventoryDoc({ ...inv, wardenSeals: 2.5, hardenedSeals: 1 }).status).toBe(
      "repaired",
    );
  });
});

describe("R-23.38 the Proving Grounds", () => {
  it("R-23.38: is registered last, forces Hard, and folds Brutal and Shy Gems", () => {
    const def = challengeById("proving_grounds");
    expect(CHALLENGE_DEFS[CHALLENGE_DEFS.length - 1]).toBe(def);
    expect(def?.forcedDifficulty).toBe("Hard");
    expect(def?.modifiers).toEqual(["brutal", "shy_gems"]);
    expect(challengeById("gauntlet")?.forcedDifficulty).toBeUndefined();
    expect(challengeById(undefined)).toBeUndefined();
  });
});

describe("R-23.39: the seal constants match the rulebook's table", () => {
  it("R-23.39: per-victory seals, awakening seal rows and the two challenges' values", () => {
    expect(WARDEN_SEALS_PER_VICTORY).toBe(1);
    expect(HARDENED_SEALS_PER_HARD_VICTORY).toBe(1);
    expect(GEAR_AWAKEN_SEALS).toEqual([
      { warden: 0, hardened: 0 },
      { warden: 8, hardened: 0 },
      { warden: 0, hardened: 5 },
    ]);
    expect(GAUNTLET_HARDENED_SEALS).toBe(1);
    expect(PROVING_GROUNDS_REWARD_MULT).toBe(1.5);
    expect(PROVING_GROUNDS_HARDENED_SEALS).toBe(3);
  });
});
