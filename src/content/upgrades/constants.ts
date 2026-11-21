/**
 * `content/upgrades/constants` — the rulebook's upgrade-model constants (L1).
 *
 * **Why here.** `01-core-rules.md` owns these values and gives each an ID; it
 * names no module path. `10` §2.1 places balance tables in L1 `content` (`content/balance`,
 * `10` §3.1), but the level caps are *upgrade-model* rules, so they are
 * declared once here, cited to their IDs, and imported by the validator and by
 * `sim` — never restated as a literal at a use site (`AGENTS.md` §1).
 */

/** `R-10.8` — the level cap of an `Attribute` upgrade. */
export const ATTRIBUTE_LEVEL_MAX = 10;

/** `R-10.8` — the level cap of a `Passive` upgrade. */
export const PASSIVE_LEVEL_MAX = 8;

/** `R-10.8` — `Special` upgrades are single-level unless a definition overrides. */
export const SPECIAL_LEVEL_MAX = 1;

/** `R-10.15` — the MVP ships exactly this many **passive** upgrades. */
export const MVP_PASSIVE_UPGRADE_COUNT = 5;

/**
 * `R-9.11` — the named scope ceiling for **standard** abilities the MVP ships.
 * The count itself is asserted against the ability catalogue in
 * `content/abilities`; this constant is re-exported here so the upgrade/ability
 * MVP-count test reads both ceilings from one module.
 */
export const MVP_STANDARD_ABILITY_COUNT = 8;

/**
 * The `R-9.11` fallback pool's named ids. `fallback: true` is legal **only** on
 * a record whose id is one of these (`11` §5.4's validation rule); the validator
 * rejects every other record that claims to be a fallback.
 */
export const FALLBACK_UPGRADE_IDS: readonly string[] = ["fallback_heal", "fallback_essence"];

/** `04` §7.6, `R-3.16` — `swift_stride`'s dash-recharge bonus per level. */
export const SWIFT_STRIDE_DASH_RECHARGE_PCT_PER_LEVEL = 0.06;
/** `04` §7.6, `R-3.18` — `swift_stride`'s dash-distance bonus per level. */
export const SWIFT_STRIDE_DASH_DISTANCE_PCT_PER_LEVEL = 0.06;
