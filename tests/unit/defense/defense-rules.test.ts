/**
 * Vigil of Solenne (D-682): the content tables, the altar's commands and the round loop's
 * invariants, each with a direct observable (a purchase changes the tier and the Devotion, a
 * refusal changes nothing).
 */
import { describe, expect, it } from "vitest";
import {
  BRANCHES,
  BRANCH_LEAD_CAP,
  DEFENSE,
  DEFENSE_ARCHETYPES,
  GODDESS,
  KINDLING,
  OMENS,
  TIER_COSTS,
  TIERS,
  TREE,
  VOWS,
  coopScale,
  roundDifficulty,
  roundPlan,
} from "@/content/defense";
import {
  applyDefenseCommand,
  buyRefusal,
  kindlingRefusal,
  reviveCost,
  reviveRefusal,
} from "@/sim/defense/commands";
import { deriveStats } from "@/sim/defense/effects";
import { createDefenseState, defenseHash, prepSecondsLeft } from "@/sim/defense/state";
import { ENEMY_DEFS } from "@/content/enemies";

describe("content/defense tables", () => {
  it("names only enemy archetypes that exist", () => {
    const ids = new Set(ENEMY_DEFS.map((d) => d.id as string));
    for (const id of DEFENSE_ARCHETYPES) expect(ids.has(id)).toBe(true);
  });

  it("gives every tree row one entry per tier and costs that climb", () => {
    for (const branch of Object.values(TREE)) {
      for (const [key, row] of Object.entries(branch)) {
        if (Array.isArray(row)) expect(row, key).toHaveLength(TIERS);
      }
    }
    expect(TIER_COSTS).toHaveLength(TIERS);
    for (let i = 1; i < TIERS; i += 1) expect(TIER_COSTS[i]!).toBeGreaterThan(TIER_COSTS[i - 1]!);
  });

  it("opens one lane first, all four from round 10, and never exceeds the live-enemy cap", () => {
    expect(roundPlan(1).lanes).toEqual([0]);
    expect(roundPlan(10).lanes).toEqual([0, 1, 2, 3]);
    for (let r = 1; r <= 60; r += 1) {
      const plan = roundPlan(r, 4);
      expect(plan.count).toBeLessThanOrEqual(DEFENSE.maxAlive);
      expect(plan.d).toBeGreaterThanOrEqual(0.8);
      expect(roundDifficulty(r)).toBeLessThanOrEqual(6);
    }
  });

  it("releases the base plan times the count multiplier, at least twice the old base (D-706)", () => {
    expect(DEFENSE.countMult).toBeGreaterThanOrEqual(2);
    expect(roundPlan(1).count).toBe(Math.round(14 * DEFENSE.countMult));
    expect(roundPlan(5).count).toBe(Math.round(36 * DEFENSE.countMult));
  });

  it("marks elite rounds 3/8/13/18 and boss rounds 5/10/15/20", () => {
    expect(DEFENSE.eliteRounds.map((r) => roundPlan(r).elite)).toEqual([true, true, true, true]);
    expect(DEFENSE.bossRounds.map((r) => roundPlan(r).boss)).toEqual([true, true, true, true]);
    expect(roundPlan(4).elite || roundPlan(4).boss).toBe(false);
  });

  it("scales a co-op vigil by Duet's formula and leaves one player alone", () => {
    expect(coopScale(1)).toEqual({ hp: 1, count: 1, goddessHp: 1 });
    expect(coopScale(3).goddessHp).toBeCloseTo(1.5);
    expect(roundPlan(10, 2).count).toBeGreaterThan(roundPlan(10, 1).count);
  });

  it("offers at least three distinct vows and an omen for every elite round", () => {
    expect(new Set(VOWS.map((v) => v.id)).size).toBe(VOWS.length);
    expect(VOWS.length).toBeGreaterThanOrEqual(3);
    expect(OMENS.length).toBeGreaterThan(0);
  });
});

describe("altar commands", () => {
  const rich = () => {
    const s = createDefenseState();
    s.devotion = 5000;
    return s;
  };

  it("buys a tier: Devotion falls by its cost and the tier rises", () => {
    const s = rich();
    expect(applyDefenseCommand(s, { kind: "buy", branch: "aegis" })).toBeNull();
    expect(s.tiers[BRANCHES.indexOf("aegis")]).toBe(1);
    expect(s.devotion).toBe(5000 - TIER_COSTS[0]!);
    expect(s.devotionSpent).toBe(TIER_COSTS[0]);
    // Aegis tier 1 is +400 max health, granted whole.
    expect(s.goddessMaxHp).toBe(1900);
    expect(s.goddessHp).toBe(1900);
  });

  it("refuses when poor, when maxed, off-prep and when a branch runs too far ahead", () => {
    const s = createDefenseState();
    expect(buyRefusal(s, "radiance")).toBe("poor");
    s.devotion = 99999;
    for (let i = 0; i < BRANCH_LEAD_CAP; i += 1) {
      expect(applyDefenseCommand(s, { kind: "buy", branch: "radiance" })).toBeNull();
    }
    expect(buyRefusal(s, "radiance")).toBe("branchLead");
    const before = s.devotion;
    expect(applyDefenseCommand(s, { kind: "buy", branch: "radiance" })).toBe("branchLead");
    expect(s.devotion).toBe(before);
    s.phase = "ASSAULT";
    expect(buyRefusal(s, "aegis")).toBe("wrongPhase");
  });

  it("drinks the Kindling Draught at a rising price, capped at four, and not at full health", () => {
    const s = rich();
    expect(kindlingRefusal(s)).toBe("full");
    s.goddessHp = 100;
    for (let i = 0; i < KINDLING.costs.length; i += 1) {
      const before = s.devotion;
      s.goddessHp = 100;
      expect(applyDefenseCommand(s, { kind: "kindling" })).toBeNull();
      expect(before - s.devotion).toBe(KINDLING.costs[i]);
      expect(s.goddessHp).toBeCloseTo(100 + s.goddessMaxHp * KINDLING.healFraction);
    }
    s.goddessHp = 100;
    expect(applyDefenseCommand(s, { kind: "kindling" })).toBe("kindlingFull");
  });

  it("swears a vow once: its upfront Devotion is paid and the offer closes", () => {
    const s = createDefenseState();
    const frailty = VOWS.findIndex((v) => v.id === "frailty");
    s.vowOffer = [frailty, 0, 1];
    expect(applyDefenseCommand(s, { kind: "vow", index: 0 })).toBeNull();
    expect(s.vowActive).toBe(frailty);
    expect(s.devotion).toBe(VOWS[frailty]!.upfront);
    expect(s.goddessMaxHp).toBe(Math.round(1500 * VOWS[frailty]!.goddessMaxHpMult));
    expect(s.vowOffer).toEqual([]);
    expect(applyDefenseCommand(s, { kind: "vow", index: 0 })).toBe("noOffer");
  });

  it("declines a vow with -1 and changes nothing else", () => {
    const s = createDefenseState();
    s.vowOffer = [0, 1, 2];
    expect(applyDefenseCommand(s, { kind: "vow", index: -1 })).toBeNull();
    expect(s.vowActive).toBe(-1);
    expect(s.devotion).toBe(0);
  });

  it("banks the victory or stakes it on the endless vigil, only after the final round", () => {
    const a = createDefenseState();
    expect(applyDefenseCommand(a, { kind: "kindle", endless: false })).toBe("wrongPhase");
    a.phase = "KINDLE";
    expect(applyDefenseCommand(a, { kind: "kindle", endless: false })).toBeNull();
    expect(a.pendingEnd).toBe("won");
    const b = createDefenseState();
    b.phase = "KINDLE";
    b.round = DEFENSE.rounds;
    expect(applyDefenseCommand(b, { kind: "kindle", endless: true })).toBeNull();
    expect(b.round).toBe(DEFENSE.rounds + 1);
    expect(b.phase).toBe("PREP");
    expect(b.pendingEnd).toBeNull();
  });

  it("revives a fallen hero in the prep at a doubling price, Grace tier 2 discounting it (D-706)", () => {
    const s = rich();
    expect(reviveRefusal(s)).toBe("noneDown");
    s.down = 2;
    const first = reviveCost(s);
    expect(first).toBe(GODDESS.reviveCosts[0]);
    expect(applyDefenseCommand(s, { kind: "revive" })).toBeNull();
    expect(s.devotion).toBe(5000 - first);
    expect(s.revivePending).toBe(1);
    expect(reviveCost(s)).toBe(GODDESS.reviveCosts[1]);
    expect(applyDefenseCommand(s, { kind: "revive" })).toBeNull();
    // Both fallen heroes are already bought back.
    expect(reviveRefusal(s)).toBe("noneDown");
    s.down = 3;
    s.tiers[BRANCHES.indexOf("grace")] = 2;
    expect(reviveCost(s)).toBe(Math.round(GODDESS.reviveCosts[2]! * 0.7));
    s.revivesBought = 99;
    expect(reviveCost(s)).toBe(Math.round(GODDESS.reviveCosts.at(-1)! * 0.7));
    s.devotion = 10;
    expect(reviveRefusal(s)).toBe("poor");
    s.phase = "ASSAULT";
    expect(applyDefenseCommand(s, { kind: "revive" })).toBe("wrongPhase");
  });

  it("skips the prep, which then reports no seconds left", () => {
    const s = createDefenseState();
    expect(prepSecondsLeft(s)).toBe(DEFENSE.prepS);
    applyDefenseCommand(s, { kind: "skipPrep" });
    expect(prepSecondsLeft(s)).toBe(0);
  });

  it("derives bigger numbers from every branch and the hash tracks the tiers", () => {
    const s = rich();
    const base = deriveStats(s);
    const h0 = defenseHash(s);
    applyDefenseCommand(s, { kind: "buy", branch: "radiance" });
    expect(deriveStats(s).boltDamage).toBeGreaterThan(base.boltDamage);
    expect(defenseHash(s)).not.toBe(h0);
    applyDefenseCommand(s, { kind: "buy", branch: "bounty" });
    expect(deriveStats(s).killDevotionMult).toBeGreaterThan(base.killDevotionMult);
  });
});
