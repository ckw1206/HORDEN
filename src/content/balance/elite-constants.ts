/**
 * `content/balance/elite-constants` — the **single declaration site** for
 * `R-11.18`/`R-11.20`/`R-11.26`'s elite constants (L1).
 *
 * **Why this file exists.** `R-11.18` fixes `ELITE_RANDOM_CHANCE`,
 * `ELITE_STAT_MULT` and `FREEZE_IMMUNITY_ELITE_S`; `R-11.20` fixes
 * `ELITE_TYPE_COUNT_MVP`, `ELITE_ALPHA_WEIGHT` and `ELITE_STORMSHELL_WEIGHT`;
 * `R-11.26` fixes `DUAL_MODIFIER_REGION_MIN`.
 * These have four consumers — the elite records (which read their
 * multiplier and immunity), `sim/spawn/elite-promotion.ts` (which rolls the
 * promotion chance and draws the type), `sim/spawn/difficulty.ts` (which
 * applies `ELITE_STAT_MULT` before `R-11.6`), and the spawn drain (which reads
 * `DUAL_MODIFIER_REGION_MIN`). One home, read downward.
 *
 * **Why `content/balance`.** A balance number belongs to L1 `content`, not to
 * `sim`: `10` §2.1 puts balance tables in L1 `content` (`content/balance`,
 * `10` §3.1), and `content/enemies/constants.ts`
 * already routes the enemy-model constants of `R-11.10` the same way while
 * explicitly handing these elite values to this module. Declaring them in `sim`
 * would be the same layer violation the archived draft committed with the spawn
 * weights (`AGENTS.md` §3).
 *
 * **Names are the rulebook's own**, so a grep for `ELITE_STAT_MULT` finds the
 * site, and each doc comment names its `R-*` so a reader can diff the value
 * against `01-core-rules.md` in one step. **Values are the rulebook's and must
 * not be changed** (`AGENTS.md` §4); a rulebook-number change is the owner's
 * call, not a worker's.
 */

/**
 * `R-11.18` — the per-normal-spawn probability that a spawn is promoted to
 * `elite_alpha`. Rolled from `STREAM_SIM` exactly once per eligible normal
 * spawn.
 */
export const ELITE_RANDOM_CHANCE = 0.02;

/**
 * `R-11.18` — the multiplier applied to a promoted base archetype's **health and
 * damage**; speed is ×1.0 and does not scale. Elite HP is *additionally* scaled
 * by `D` per `R-11.6`.
 */
export const ELITE_STAT_MULT = 3.0;

/**
 * `R-11.18` — the freeze-immunity duration elites use, in seconds. Read by an
 * elite's `freezeImmunityS` and by the status application path.
 */
export const FREEZE_IMMUNITY_ELITE_S = 5.0;

/** `R-11.20` — the MVP's elite **type** count: `elite_alpha`, `elite_stormshell`. */
export const ELITE_TYPE_COUNT_MVP = 2;

/**
 * `R-11.20` — the guaranteed-elite spawn's selection weight for `elite_alpha`.
 * The draw walks ascending modifier/type id (`R-16.4`).
 */
export const ELITE_ALPHA_WEIGHT = 60;

/** `R-11.20` — the guaranteed-elite spawn's selection weight for `elite_stormshell`. */
export const ELITE_STORMSHELL_WEIGHT = 40;

/**
 * `R-11.26` — the lowest region index whose elites carry a second modifier. The
 * spawn drain compares the wave-clock's region index against it when it realises
 * an elite; Survival's region index (`0`, `06` §8.3) is below it.
 */
export const DUAL_MODIFIER_REGION_MIN = 2;

/**
 * `R-11.20` — the elite type ids, in **ascending id order** (`R-16.4`).
 *
 * This is the walk order the guaranteed-elite draw uses. It is an explicit,
 * hand-ordered array rather than a value derived by iteration, because
 * `R-16.4` forbids relying on `Map` or object-key order for a
 * gameplay-affecting result (`AGENTS.md` §4). A test asserts the order, so a
 * careless edit fails a test rather than a review.
 */
export const ELITE_TYPE_IDS = ["elite_alpha", "elite_stormshell"] as const;

/** The `R-11.20` elite type id union, derived from the walk-order array. */
export type EliteTypeId = (typeof ELITE_TYPE_IDS)[number];

/**
 * `R-9.3` — the HP a heal globe restores on pickup, before `healingEffectiveness`
 * (`R-7.10`). The Star Fall event's heal globe (`R-19.7`) is the same pickup.
 */
export const ELITE_HEAL_AMOUNT = 15;

/** `R-9.3` — the probability an elite's death drops a heal globe. */
export const ELITE_HEAL_GLOBE_CHANCE = 0.25;
