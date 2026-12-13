/**
 * `core/content-enums` — the shared closed sets that recur across L0/L1/L2
 * (`11-content-schemas.md` §11.4.5: "the sets that recur across types are
 * declared in `core/content-enums` (L0) and imported, never re-declared").
 *
 * Each union cites the rule ID that owns its membership; the member strings are
 * the rulebook's vocabulary, not new values. Two of them (`EntityKind`,
 * `EssenceReason`) are referenced by `02` §8.2's catalogue but defined nowhere in
 * the design set — they are declared here as opaque brands and raised as an open
 * question, never invented.
 */

/** Damage/status element set (R-6.5). */
export type Element = "Physical" | "Fire" | "Water" | "Lightning" | "Earth" | "Shadow";

/** Upgrade rarity tiers (R-10.2). */
export type Rarity = "Common" | "Rare" | "Epic" | "Legendary";

/** Enemy tiers (R-9.1; `11` §4 (11.4.5) member list). */
export type EnemyTier =
  | "basic"
  | "fast"
  | "tank"
  | "ranged"
  | "explosive"
  | "elite"
  | "miniboss"
  | "guardian"
  | "finalboss";

/** Upgrade categories (R-10.1). */
export type UpgradeCategory = "NewAbility" | "AbilityUpgrade" | "Attribute" | "Passive" | "Special";

/**
 * `R-10.9` — whether applying an upgrade of each category places an ability in an active slot,
 * so that while every active slot is full it must name a skill to replace. The one definition
 * the sim's refusal and the level-up overlay both read; a `Record` makes a new category a
 * compile error until it is classified here.
 */
export const CATEGORY_TAKES_ACTIVE_SLOT: Readonly<Record<UpgradeCategory, boolean>> = {
  NewAbility: true,
  AbilityUpgrade: false,
  Attribute: false,
  Passive: false,
  Special: false,
};

/** Status-effect roster (R-8.3). */
export type StatusKind = "Burn" | "Slow" | "Shock" | "Poison" | "Freeze" | "Vulnerability";

/** Run modes (R-1.3): `RUN_MODE_CLASSIC` ("classic") and `RUN_MODE_SURVIVAL` ("survival"). */
export type RunMode = "classic" | "survival" | "defense";

/** Run-session FSM states (R-1.14). */
export type SessionPhase =
  | "BOOTSTRAP"
  | "RUN_ACTIVE"
  | "LEVEL_UP"
  | "PAUSED"
  | "BOSS_INTRO"
  | "REGION_TRANSITION"
  | "RUN_RESULTS";

/**
 * Entity kind carried by `EntitySpawned` (`02` §8.2). The design set names the
 * field but never defines its members; declared as an opaque brand so consumers
 * compile without inventing a roster. See the task report's open question.
 */
export type EntityKind = string & { readonly __brand: "EntityKind" };

/**
 * Reason carried by `EssenceBanked` (`02` §8.2). The design set names the field
 * but never defines its members; declared as an opaque brand. See the task
 * report's open question.
 */
export type EssenceReason = string & { readonly __brand: "EssenceReason" };
