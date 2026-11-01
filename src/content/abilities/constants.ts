/**
 * `content/abilities/constants` — the rulebook's ability-model constants (L1).
 *
 * **Why here.** `01-core-rules.md` owns these values and gives each an ID; it
 * names no module path. `10` §3.2's L1 table places "balance … mirroring
 * `01-core-rules.md`" in `content/balance`, which is not this task's write scope
 * and does not exist yet. The slot and level caps are *ability-model* rules, so
 * they are declared once here, cited to their IDs, and imported downward by
 * `sim/abilities` — never restated as a literal at a use site (`AGENTS.md` §1:
 * every rule has one declaration site; a value with no ID would be a rulebook
 * gap, not an inline).
 */

/** `R-5.1` — the number of active ability slots a run grants. */
export const SLOTS_ACTIVE_MAX = 4;

/** `R-5.1` — the number of passive slots a run grants. */
export const SLOTS_PASSIVE_MAX = 6;

/** `R-5.1` — the number of ultimate slots (always the creature ultimate). */
export const SLOTS_ULTIMATE = 1;

/** `R-10.8` — the level cap of a non-evolved ability. */
export const ABILITY_LEVEL_MAX = 5;

/** `R-10.12` — the level cap an evolved ability may set. */
export const ABILITY_LEVEL_MAX_EVOLVED = 6;

/** `R-5.15` — the MVP reference ultimate cooldown, in seconds. */
export const ULTIMATE_COOLDOWN_S = 30.0;

/**
 * `R-5.15` — the default key that triggers the ultimate. The rule fixes the
 * default as `R`; the L3 input service (not yet built) binds a key to the
 * `INPUT_BUTTON.ULTIMATE` action (`core/input`) and this constant is the one
 * declaration of the default, so a rebind UI has a single site to read.
 */
export const ULTIMATE_KEY = "R";

/**
 * `R-5.16` — the global cap on simultaneous summons. Spawning beyond the cap
 * replaces the oldest summon (`R-5.16`); summons do not count toward the enemy
 * concurrency cap (`R-11.14`) and do not drop loot.
 */
export const SUMMON_MAX_ACTIVE = 6;
