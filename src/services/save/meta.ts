/**
 * `services/save/meta.ts` — the D2 permanent-upgrade purchase transform of
 * `12-save.md` §2.2 (`12-save.md:83-91`) and `05-progression-meta.md` §9. Pure:
 * (ProfileDoc, MetaUpgradeId) → the next ProfileDoc plus the decision. Zero
 * I/O, zero clock (R-16.3 spirit). The save service (task-4) wires the T2 write
 * trigger (`12-save.md:902`) and the post-commit `MetaUpgradePurchased`
 * emission around it (`05` §9.4 `:653`; `02` §8.1.1) — that wiring, and the
 * hub-only gate (R-18.15, `05` §9.4 `:639` "Purchases are hub-only"), belong
 * to callers, not to this module.
 *
 * **Where the five base costs are declared.** R-15.5 (`01-core-rules.md:800-808`)
 * is the definition; no content-side meta-upgrade module exists yet — the
 * INTAKE measured "`src/content/meta/` does not exist at all"
 * (`docs/evidence/M8/INTAKE.md:155`), and 05 trace-
 * ability `:877` names `services/save/meta.ts` as an owning file of R-15.5.
 * So the per-level formula `base × (level + 1)` and its five bases live here
 * as a keyed record — a lookup, never a `switch` (AGENTS §3) — with the rule
 * cited per base. The level cap is NOT restated: `META_UPGRADE_LEVEL_MAX`
 * imports from `validate.ts:158`, the single spelling of the number.
 *
 * **Recorded doc observation** (not acted on): R-15.5 `:808` derives "total
 * cost to max one upgrade = `Σ_{l=0..8} base × (l+1)` = `base × 45`", but the
 * levels run `0 … META_UPGRADE_LEVEL_MAX` (the imported cap,
 * `validate.ts:158`/`R-15.5` `01-core-rules.md:800` — cited by ID, not
 * restated; `12-save.md:87`; `defaults.ts:54` starts at 0) so maxing is
 * `META_UPGRADE_LEVEL_MAX` purchases (`l = 0 … MAX-1`), and `Σ (l+1)` over
 * THAT range is 55. The
 * per-level COST COLUMN (`:803-807`) is the definition site and is implemented
 * verbatim; the `× 45` sentence is doc arithmetic that disagrees with its own
 * table. Reported to the lead; nothing here changes.
 *
 * **Purchase validation order is the doc's** (05 §9.4 `:639` "validated in
 * this order (first failure returns)"): MAX_LEVEL before INSUFFICIENT
 * (`:643` R-15.5, `:645` R-15.11) — a maxed upgrade refuses `maxed` even at
 * zero balance, asserted both directions in `meta.test.ts`. Prerequisites:
 * none in MVP (`05` §9.4 `:651`, Q-5.E). No prerequisite check appears here
 * because none exists to check.
 *
 * **`event` is always `null` here, by dispatch.** `MetaUpgradePurchased
 * { upgradeDefId, newLevel, cost, newBalance }` (`core/events/index.ts:171-176`)
 * is constructed and emitted by the SaveService after the transaction commits
 * (05 §9.4 `:653`), and its first field names a content-side `UpgradeDefId`
 * vocabulary this layer does not own. The settle's `RunResultCommitted` value,
 * by contrast, IS constructed in `settle.ts` per the same dispatch. The shape
 * keeps an `event` slot so both transforms present one uniform result surface
 * to task-4. Anti-double-commit does NOT extend to purchases in the settle
 * sense: "A purchase cannot double-charge because the second click sees the
 * already-debited cached balance" (`12-save.md` §11.4 `:1123`) — which is
 * exactly why the refusal paths below return the input document unchanged.
 */

import { META_UPGRADE_LEVEL_MAX } from "./validate";
import type { MetaUpgradeId, ProfileDoc } from "./types";

/**
 * The five per-level Essence bases of R-15.5 (`01-core-rules.md:803-807`):
 * cost to buy `level → level + 1` is `base × (level + 1)` (`:803` vitality 50,
 * `:804` power 50, `:805` agility 50, `:806` precision 60, `:807` recovery 40;
 * cited by 05 §9.1 `:612` `cost: (level) => number` and §9.3 `:635`).
 * Keyed lookup — no `switch` on a content id (AGENTS §3).
 */
const META_BASE_COST: Readonly<Record<MetaUpgradeId, number>> = {
  vitality: 50,
  power: 50,
  agility: 50,
  precision: 60,
  recovery: 40,
};

/**
 * The Essence price of the next level of `upgrade` from `currentLevel`,
 * per R-15.5's cost column (`01-core-rules.md:803-807`): `base × (level + 1)`.
 * Total over the legal ladder `0 … META_UPGRADE_LEVEL_MAX - 1` (cap imported,
 * never restated); 05 §9.1 `:612` declares the formula's shape
 * (`cost: (level: number) => number`, "Essence cost to buy level (level ->
 * level+1)"). Monotone increasing by construction (R-15.5 `:800`).
 */
export function priceOf(upgrade: MetaUpgradeId, currentLevel: number): number {
  return META_BASE_COST[upgrade] * (currentLevel + 1);
}

/** The three decision outcomes, named after 05 §9.4's `PurchaseCheck` reasons
 * (`05-progression-meta.md:643` `'MAX_LEVEL'`, `:645` `'INSUFFICIENT_ESSENCE'`,
 * `:647` ok). */
export type PurchaseOutcome = "ok" | "maxed" | "insufficient";

/**
 * The purchase transform's result. `doc` is either a FRESH document (ok —
 * balance debited, level incremented per 05 §9.4 `:653` "deducts cost,
 * increments the level") or the INPUT reference (refusal — "first failure
 * returns", `05` §9.4 `:639`, nothing mutated). On the ok arm FRESH means
 * deep-enough-to-write: the returned document shares NO mutable sub-object
 * with the input — `statistics`, `unlocks.ownedCreatureIds`, `progress.stages`
 * and `achievements` are carried as fresh shallow copies, the
 * `settle.ts:132-137` pattern — so a caller may write through the result
 * without reaching the document it passed in (pinned by
 * `tests/save/meta/meta.test.ts`). `cost` is the price the check
 * evaluated: `null` exactly when the MAX_LEVEL guard returned before cost was
 * computed (05 §9.4 `:643` returns before `:644`), the consulted number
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
 * Order is 05 §9.4's `canPurchase` verbatim (`05-progression-meta.md:641-648`):
 *  1. `currentLevel >= META_UPGRADE_LEVEL_MAX` → `maxed`, input unchanged, no
 *     cost computed (R-15.5; cap imported from `validate.ts:158`).
 *  2. `cost = priceOf(upgradeId, currentLevel)`.
 *  3. `balance < cost` → `insufficient`, input unchanged, cost reported
 *     (R-15.11 via 05 `:645` — the check is STRICT `<`, so balance exactly
 *     equal to the price SUCCEEDS; asserted at that boundary in the tests).
 *  4. otherwise → `ok`: D1 debited by `cost` (`12-save.md:81` "decreases via a
 *     meta purchase (05 §9.4)"), D2 `levels[upgradeId]` incremented
 *     (`12-save.md:87` int `0…META_UPGRADE_LEVEL_MAX` — the guard above makes
 *     `+1` land at most on the cap), all other domains structurally carried.
 *
 * The five ids are the D2 keys of `12-save.md:87`; the level reads
 * `profile.metaUpgrades.levels[upgradeId]`, trusting the load pipeline's
 * validation ("validated at load, then trusted", AGENTS §4; a missing key
 * reads as 0 at the boundary — `12-save.md:89` — not here).
 */
export function applyPurchase(profile: ProfileDoc, upgradeId: MetaUpgradeId): PurchaseResult {
  const currentLevel = profile.metaUpgrades.levels[upgradeId];

  // Guard 1 — R-15.5 max level, checked FIRST (05 §9.4 :643, :639
  // "first failure returns"), before any cost is computed (:644).
  if (currentLevel >= META_UPGRADE_LEVEL_MAX) {
    return { doc: profile, event: null, outcome: "maxed", cost: null };
  }

  const cost = priceOf(upgradeId, currentLevel);

  // Guard 2 — strict `<` per 05 §9.4 :645: balance === cost PASSES.
  if (profile.currency.essenceBalance < cost) {
    return { doc: profile, event: null, outcome: "insufficient", cost };
  }

  // ok — 05 §9.4 :653: "deducts cost, increments the level" (the persist +
  // emit halves of that sentence are the service's, `12` §8.1 T2 :902).
  // Every UNCHANGED domain is carried as a FRESH shallow copy, the pattern
  // `settle.ts:132-137` already documents ("carried as fresh shallow copies so
  // no mutable object is ever aliased between input and output"). A
  // `...profile` spread alone would hand the caller the SAME
  // statistics/unlocks/progress/achievements objects the input holds: the
  // service composes purchase after settle and hands the result to the write
  // path, so a caller mutating the returned document would silently rewrite
  // the cached profile it holds — and `PurchaseResult.doc`'s own contract (its
  // doc block, `:88-98` above) already promises a FRESH document on this arm.
  // Fields are listed
  // EXPLICITLY, never spread, so a future ProfileDoc field is a compile error
  // here rather than a silent aliasing regression.
  const doc: ProfileDoc = {
    currency: { essenceBalance: profile.currency.essenceBalance - cost },
    metaUpgrades: {
      levels: { ...profile.metaUpgrades.levels, [upgradeId]: currentLevel + 1 },
    },
    unlocks: { ownedCreatureIds: [...profile.unlocks.ownedCreatureIds] },
    statistics: { ...profile.statistics },
    progress: { stages: { ...profile.progress.stages } },
    achievements: { ...profile.achievements },
    lastSettledRunId: profile.lastSettledRunId,
  };

  return { doc, event: null, outcome: "ok", cost };
}
