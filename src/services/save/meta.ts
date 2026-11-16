/**
 * `services/save/meta.ts` — the D2 permanent-upgrade purchase transform of
 * `12-save.md` §2.2 and `05-progression-meta.md` §9. Pure:
 * (ProfileDoc, MetaUpgradeId) → the next ProfileDoc plus the decision. Zero
 * I/O, zero clock. The save service wires the T2 write trigger and the
 * post-commit `MetaUpgradePurchased` emission around it (`05` §9.4); the
 * hub-only gate (R-18.15) belongs to callers.
 *
 * **Prices and the level cap come from the content defs.** R-15.5 is the
 * definition; its per-upgrade `costBase` lives in the `@/content/meta` records
 * and the cap in `META_UPGRADE_LEVEL_MAX`. This module holds no number of its
 * own: the price of `level → level + 1` is `costBase × (level + 1)`, looked up
 * by id (a keyed record, never a `switch`, AGENTS §3).
 *
 * **Purchase validation order is the doc's** (05 §9.4, first failure returns):
 * MAX_LEVEL before INSUFFICIENT (R-15.5) — a maxed upgrade refuses `maxed` even
 * at zero balance. No prerequisites in MVP (`05` §9.4, Q-5.E).
 *
 * **`event` is always `null` here.** `MetaUpgradePurchased` is constructed and
 * emitted by the SaveService after the transaction commits (05 §9.4). Refusal
 * paths return the input document unchanged so a double click cannot
 * double-charge (`12-save.md` §11.4).
 */

import { META_UPGRADE_DEFS, META_UPGRADE_LEVEL_MAX } from "@/content/meta";
import { cloneInventory } from "./inventory";
import { cloneSkillTrees } from "./skill-tree";
import type { MetaUpgradeId, ProfileDoc } from "./types";

/** `costBase` per upgrade id, read from the content records once at load. */
const COST_BASE: Readonly<Record<MetaUpgradeId, number>> = Object.fromEntries(
  META_UPGRADE_DEFS.map((def) => [def.id, def.costBase]),
) as Record<MetaUpgradeId, number>;

/**
 * The Essence price of the next level of `upgrade` from `currentLevel`
 * (R-15.5): `costBase × (level + 1)`. Total over the legal ladder
 * `0 … META_UPGRADE_LEVEL_MAX - 1`; monotone increasing.
 */
export function priceOf(upgrade: MetaUpgradeId, currentLevel: number): number {
  return COST_BASE[upgrade] * (currentLevel + 1);
}

/** The three decision outcomes, named after 05 §9.4's `PurchaseCheck` reasons
 * (`05-progression-meta.md` `'MAX_LEVEL'` `'INSUFFICIENT_ESSENCE'`,
 *  ok). */
export type PurchaseOutcome = "ok" | "maxed" | "insufficient";

/**
 * The purchase transform's result. `doc` is either a FRESH document (ok —
 * balance debited, level incremented per 05 §9.4 "deducts cost,
 * increments the level") or the INPUT reference (refusal — "first failure
 * returns", `05` §9.4, nothing mutated). On the ok arm FRESH means
 * deep-enough-to-write: the returned document shares NO mutable sub-object
 * with the input — `statistics`, `unlocks.ownedCreatureIds`, `progress.stages`
 * and `achievements` are carried as fresh shallow copies, the
 * `applySettle` pattern in `settle.ts` — so a caller may write through the result
 * without reaching the document it passed in (pinned by
 * `tests/save/meta/meta.test.ts`). `cost` is the price the check
 * evaluated: `null` exactly when the MAX_LEVEL guard returned before cost was
 * computed (05 §9.4 returns before), the consulted number
 * otherwise. `event` is always `null` — see the module header.
 */
export interface PurchaseResult {
  doc: ProfileDoc;
  event: null;
  outcome: PurchaseOutcome;
  cost: number | null;
}

/**
 * Apply a purchase attempt against `profile` for `upgradeId`.
 *
 * Order is 05 §9.4's `canPurchase` verbatim (`05-progression-meta.md`):
 *  1. `currentLevel >= META_UPGRADE_LEVEL_MAX` → `maxed`, input unchanged, no
 *     cost computed (R-15.5; cap from `@/content/meta`).
 *  2. `cost = priceOf(upgradeId, currentLevel)`.
 *  3. `balance < cost` → `insufficient`, input unchanged, cost reported
 *     (05 §9.4 `canPurchase`, price per R-15.5 — the check is STRICT `<`, so balance exactly
 *     equal to the price SUCCEEDS; asserted at that boundary in the tests).
 *  4. otherwise → `ok`: D1 debited by `cost` (`12-save.md` "decreases via a
 *     meta purchase (05 §9.4)"), D2 `levels[upgradeId]` incremented
 *     (`12-save.md` int `0…META_UPGRADE_LEVEL_MAX` — the guard above makes
 *     `+1` land at most on the cap), all other domains structurally carried.
 *
 * The five ids are the D2 keys of `12-save.md`; the level reads
 * `profile.metaUpgrades.levels[upgradeId]`, trusting the load pipeline's
 * validation ("validated at load, then trusted", AGENTS §4; a missing key
 * reads as 0 at the boundary — `12-save.md` — not here).
 */
export function applyPurchase(profile: ProfileDoc, upgradeId: MetaUpgradeId): PurchaseResult {
  const currentLevel = profile.metaUpgrades.levels[upgradeId];

  // Guard 1 — R-15.5 max level, checked FIRST (05 §9.4
  // "first failure returns"), before any cost is computed.
  if (currentLevel >= META_UPGRADE_LEVEL_MAX) {
    return { doc: profile, event: null, outcome: "maxed", cost: null };
  }

  const cost = priceOf(upgradeId, currentLevel);

  // Guard 2 — strict `<` per 05 §9.4: balance === cost PASSES.
  if (profile.currency.essenceBalance < cost) {
    return { doc: profile, event: null, outcome: "insufficient", cost };
  }

  // ok — 05 §9.4: "deducts cost, increments the level" (the persist +
  // emit halves of that sentence are the service's, `12` §8.1 T2).
  // Every UNCHANGED domain is carried as a FRESH shallow copy, the pattern
  // `applySettle` in `settle.ts` documents ("carried as fresh shallow copies so
  // no mutable object is ever aliased between input and output"). A
  // `...profile` spread alone would hand the caller the SAME
  // statistics/unlocks/progress/achievements objects the input holds: the
  // service composes purchase after settle and hands the result to the write
  // path, so a caller mutating the returned document would silently rewrite
  // the cached profile it holds — and `PurchaseResult.doc`'s own contract (its
  // doc block above) already promises a FRESH document on this arm.
  // Fields are listed
  // EXPLICITLY, never spread, so a future ProfileDoc field is a compile error
  // here rather than a silent aliasing regression.
  const doc: ProfileDoc = {
    currency: { ...profile.currency, essenceBalance: profile.currency.essenceBalance - cost },
    metaUpgrades: {
      levels: { ...profile.metaUpgrades.levels, [upgradeId]: currentLevel + 1 },
    },
    unlocks: { ownedCreatureIds: [...profile.unlocks.ownedCreatureIds] },
    statistics: { ...profile.statistics },
    progress: { stages: { ...profile.progress.stages } },
    achievements: { ...profile.achievements },
    inventory: cloneInventory(profile.inventory),
    skillTrees: cloneSkillTrees(profile.skillTrees),
    lastSettledRunId: profile.lastSettledRunId,
  };

  return { doc, event: null, outcome: "ok", cost };
}
