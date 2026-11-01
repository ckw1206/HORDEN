/**
 * `content/player/base-stats` — the player's base stat record (`R-7.11`, `R-7.1`).
 *
 * **Why a content record at all.** `10-PLAYER-HEALTH-AMENDMENT.md` §4 lists a
 * player content/base-stats record as in-scope, and `AGENTS.md` §1 gives the
 * distinction this file has to respect: *"a record in `content/` is the
 * definition site of that content's values, and a value that appears only there
 * is not a restatement."* `R-7.11` declares `PLAYER_BASE_HEALTH` in the rulebook,
 * and `sim/combat/health` is the code site that owns that constant — so this
 * record **imports** it rather than re-typing `100.0`. Re-typing it would create
 * a second literal that could drift from the rule, which is the exact defect
 * class this milestone keeps finding. There is one number and one code owner.
 *
 * **Layer direction (AGENTS.md §3).** `content` is L1 and `sim` is L2, so the
 * legal direction is `sim` → `content`. This file is L1 importing L2, which is
 * **upward and forbidden**. It is therefore *not* importing `sim` — see the note
 * below for what it does instead.
 *
 * **What this record declares, and what it deliberately does not.** `R-7.1`'s
 * other terms (`ΣmaxHealthPct`, `ΣmaxHealthFlat`) are *stat sums* resolved from
 * upgrades and meta progression at run start, not base values; a `maxHealthPct`
 * field here would be a second home for the percentages the upgrade records
 * already own (`content/upgrades/attributes.ts:43` = 0.08, `broodroot.ts:24` =
 * 0.05). A `moveSpeed` or `damage` field would likewise restate `R-3.1`'s
 * `PLAYER_MAX_SPEED_MPS` or the damage pipeline's own carries. So this record
 * declares the one thing that had no declaration site and nothing else
 * (`AGENTS.md` §5: no scope creep).
 */

/**
 * The player's base stat block (`R-7.11`). One field, because `R-7.11` declares
 * one base value; a later milestone adds a field only when a rule declares it.
 */
export interface PlayerBaseStats {
  /**
   * `R-7.11` — the player's `baseMaxHealth` in HP: the `baseMaxHealth` term of
   * `R-7.1`'s `maxHealth = baseMaxHealth × (1 + ΣmaxHealthPct) + ΣmaxHealthFlat`.
   *
   * **The literal lives here, at the L1 declaration site, and `sim` reads it.**
   * That is the direction `AGENTS.md` §3 permits (`sim` L2 imports `content` L1),
   * and it is the pattern `content/hazards/constants.ts`'s `ARENA_WALL_HEIGHT_M`
   * (`R-2.4`) already uses — the rulebook constant is declared in `content` and
   * `sim` re-exports it (`sim/combat/collision.ts:34`). `R-7.11` is the rule that
   * declares this number, so `R-7.11` is the citation on it.
   */
  readonly baseMaxHealth: number;
}

/**
 * `R-7.11` — the player's base stats with no upgrades applied. At run start
 * `maxHealth` is `computeMaxHealth(baseMaxHealth, 0, 0)`, i.e. exactly
 * `PLAYER_BASE_HEALTH` (`R-7.1`).
 *
 * `100.0` is the owner's directed value and is not this file's to change; it is
 * re-exported by `sim/combat/health` as `PLAYER_BASE_HEALTH` so sim code reads
 * the rule's own name rather than this record's field.
 */
export const PLAYER_BASE_STATS: PlayerBaseStats = {
  baseMaxHealth: 100.0,
};

/**
 * `R-7.11` — the player's base health in HP, named as the rulebook names it.
 *
 * This is the **declaration site** of the literal; `sim/combat/health`'s
 * `PLAYER_BASE_HEALTH` re-exports this binding, so sim code and content code
 * cannot disagree about the value and there is no second literal to drift.
 */
export const PLAYER_BASE_HEALTH = PLAYER_BASE_STATS.baseMaxHealth;
