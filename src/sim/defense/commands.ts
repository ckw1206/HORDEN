/**
 * `sim/defense/commands` — the altar's commands (D-682). Every purchase and choice is a command, not
 * UI state, so a tape can carry it (`TapeCommand` `defense`) and a co-op peer can replay it.
 */

import {
  BRANCHES,
  BRANCH_LEAD_CAP,
  GODDESS,
  KINDLING,
  TIERS,
  TIER_COSTS,
  VOWS,
  type BranchId,
} from "@/content/defense";
import { deriveStats } from "./effects";
import type { DefenseState } from "./state";

export type DefenseCommand =
  | { readonly kind: "buy"; readonly branch: BranchId }
  | { readonly kind: "kindling" }
  | { readonly kind: "skipPrep" }
  /** `index` picks the offered vow at that position; `-1` declines the offer. */
  | { readonly kind: "vow"; readonly index: number }
  /** After round 20: bank the win, or stake it on the endless vigil. */
  | { readonly kind: "kindle"; readonly endless: boolean }
  /** D-706: bring one fallen hero back for the next round. */
  | { readonly kind: "revive" };

export type CommandRefusal =
  | "wrongPhase"
  | "poor"
  | "maxed"
  | "branchLead"
  | "kindlingLocked"
  | "kindlingFull"
  | "noOffer"
  | "full"
  | "noneDown";

/** Whether `branch`'s next tier may be bought; the reason when not. */
export function buyRefusal(s: DefenseState, branch: BranchId): CommandRefusal | null {
  if (s.phase !== "PREP") return "wrongPhase";
  const b = BRANCHES.indexOf(branch);
  const tier = s.tiers[b] ?? 0;
  if (tier >= TIERS) return "maxed";
  const lowest = Math.min(...s.tiers);
  if (tier + 1 - lowest > BRANCH_LEAD_CAP) return "branchLead";
  if (s.devotion < (TIER_COSTS[tier] ?? Infinity)) return "poor";
  return null;
}

export function kindlingCost(s: DefenseState): number {
  return KINDLING.costs[s.kindlingUses] ?? -1;
}

export function kindlingRefusal(s: DefenseState): CommandRefusal | null {
  if (s.phase === "OVER" || s.phase === "KINDLE") return "wrongPhase";
  const vow = s.vowActive >= 0 ? VOWS[s.vowActive] : undefined;
  if (vow?.kindlingLocked === true) return "kindlingLocked";
  const cost = kindlingCost(s);
  if (cost < 0) return "kindlingFull";
  if (s.devotion < cost) return "poor";
  if (s.goddessHp >= s.goddessMaxHp) return "full";
  return null;
}

/** Devotion the next revive costs: it doubles with every revive bought; Grace tier 2 discounts it. */
export function reviveCost(s: DefenseState): number {
  const costs = GODDESS.reviveCosts;
  const base = costs[Math.min(s.revivesBought, costs.length - 1)] ?? 0;
  return Math.round(base * deriveStats(s).reviveMult);
}

export function reviveRefusal(s: DefenseState): CommandRefusal | null {
  if (s.phase !== "PREP") return "wrongPhase";
  if (s.down - s.revivePending <= 0) return "noneDown";
  if (s.devotion < reviveCost(s)) return "poor";
  return null;
}

type Handlers = {
  readonly [K in DefenseCommand["kind"]]: (
    s: DefenseState,
    cmd: Extract<DefenseCommand, { kind: K }>,
  ) => CommandRefusal | null;
};

/** One handler per command kind: the registry the dispatcher looks up (`10-modules.md` §9). */
const HANDLERS: Handlers = {
  buy(s, cmd) {
    const refusal = buyRefusal(s, cmd.branch);
    if (refusal !== null) return refusal;
    const b = BRANCHES.indexOf(cmd.branch);
    const tier = s.tiers[b] ?? 0;
    const cost = TIER_COSTS[tier] ?? 0;
    s.devotion -= cost;
    s.devotionSpent += cost;
    s.tiers[b] = tier + 1;
    // A bigger vessel starts fuller: new max health and ward are granted whole.
    const d = deriveStats(s);
    s.goddessHp += d.maxHp - s.goddessMaxHp;
    s.goddessMaxHp = d.maxHp;
    s.ward += d.wardMax - s.wardMax;
    s.wardMax = d.wardMax;
    return null;
  },
  kindling(s) {
    const refusal = kindlingRefusal(s);
    if (refusal !== null) return refusal;
    const cost = kindlingCost(s);
    s.devotion -= cost;
    s.devotionSpent += cost;
    s.kindlingUses += 1;
    s.goddessHp = Math.min(s.goddessMaxHp, s.goddessHp + s.goddessMaxHp * KINDLING.healFraction);
    return null;
  },
  skipPrep(s) {
    if (s.phase !== "PREP") return "wrongPhase";
    s.phaseTicks = Number.MAX_SAFE_INTEGER;
    return null;
  },
  vow(s, cmd) {
    if (s.phase !== "PREP" || s.vowOffer.length === 0) return "noOffer";
    if (cmd.index >= 0) {
      const picked = s.vowOffer[cmd.index];
      if (picked === undefined) return "noOffer";
      s.vowActive = picked;
      const vow = VOWS[picked];
      if (vow !== undefined) {
        s.devotion += vow.upfront;
        s.devotionEarned += vow.upfront;
        const d = deriveStats(s);
        const delta = d.maxHp - s.goddessMaxHp;
        s.goddessMaxHp = d.maxHp;
        s.goddessHp = Math.min(s.goddessMaxHp, Math.max(1, s.goddessHp + (delta > 0 ? delta : 0)));
      }
    }
    s.vowOffer = [];
    return null;
  },
  revive(s) {
    const refusal = reviveRefusal(s);
    if (refusal !== null) return refusal;
    const cost = reviveCost(s);
    s.devotion -= cost;
    s.devotionSpent += cost;
    s.revivesBought += 1;
    // The defense system raises the hero on its next tick (it owns the world).
    s.revivePending += 1;
    return null;
  },
  kindle(s, cmd) {
    if (s.phase !== "KINDLE") return "wrongPhase";
    if (cmd.endless) {
      s.round += 1;
      s.phase = "PREP";
      s.phaseTicks = 0;
    } else {
      s.pendingEnd = "won";
      s.phase = "OVER";
    }
    return null;
  },
};

/**
 * Apply `cmd`. Returns `null` when it took effect, or the reason it was refused (the state is
 * untouched on a refusal).
 */
export function applyDefenseCommand(s: DefenseState, cmd: DefenseCommand): CommandRefusal | null {
  const handler = HANDLERS[cmd.kind] as (
    s: DefenseState,
    c: DefenseCommand,
  ) => CommandRefusal | null;
  return handler(s, cmd);
}
