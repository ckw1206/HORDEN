/**
 * `content/enemies/elites/elite-stormshell` — the `elite_stormshell` fixed-stat
 * elite record (`R-11.20`, `06` §6.1/§6.3).
 *
 * **The one elite whose stats are authored here, and why that is legal.**
 * `R-11.2` has no `elite_stormshell` row — it fixes base stats for the five
 * basic archetypes, `elite_alpha` (as a multiplier of a base), and the two
 * bosses. `R-11.20`'s row for this elite says its stats are *"absolute values in
 * its record's `baseStatOverride`, then scaled by `D` (R-11.6)"* (`01`), and
 * `R-11.20` states both elites are *"elite records, not base archetypes"*
 * (`01`). So the absolute numbers below are **content-owned by the
 * rulebook's own words**: a value that appears only in a record *is* that value's
 * definition site, not a restatement of a rulebook number (`AGENTS.md` §1, which
 * binds design prose and not content data records). No rulebook number is
 * invented, and no `R-11.2` value is copied.
 *
 * **Design intent of the numbers.** `elite_alpha` is a *multiplier* of whatever
 * it promoted, so its strength varies with its base; `elite_stormshell` is the
 * fixed reference point the MVP's second elite type exists to provide
 * (`R-11.20`). Its stats are therefore authored as absolute base values at
 * region index 1 with no scaling, exactly like an `R-11.2` row, and `R-11.6`
 * scales them at spawn like any other non-boss enemy. Its health sits between a
 * `tank_bulwark`'s (`R-11.2`) and a promoted `elite_alpha`'s, and it is slower
 * but tankier — a durable anchor rather than a damage spike. Its `damage` is
 * close to `elite_alpha`'s base so the two elites are comparable threats without
 * being interchangeable.
 *
 * **What the rulebook does fix, and is read rather than restated:** `poise = 1`
 * (`R-11.11`/`R-11.20`), `freezeImmunityS = FREEZE_IMMUNITY_ELITE_S`
 * (`R-11.18`), `statMultiplier` (unused for a fixed elite but required by
 * `06` §6.1's shape, so it carries `R-11.18`'s `ELITE_STAT_MULT`), and
 * `tier = "elite"` (`R-9.1`).
 */

import { ELITE_STAT_MULT, FREEZE_IMMUNITY_ELITE_S } from "@/content/balance";
import type { EliteModifierId } from "@/content/keys";
import type { EnemyStats } from "../types";
import type { EliteDef } from "./types";

/**
 * The fixed-stat elite's absolute base stats, at region index 1 with no scaling
 * (`R-11.20`, `06` §6.3). Scaled by `D` per `R-11.6` at spawn, like any
 * non-boss enemy.
 *
 * `capsule` matches `elite_alpha`'s elite silhouette rather than a trash
 * archetype's: it is the same size class, so the elite read is consistent
 * (`06` §6.4's "visually distinct at a glance" requirement is met by the
 * presentation and modifier telegraph, not by an inconsistent hitbox).
 * `armorDR`, `resistances`, `poise` and `knockbackResist` are content decisions
 * — `R-11.2` does not fix them for this elite — so they are authored to the same
 * conventions the basic archetypes use, with `poise: 1` matching `R-11.11`'s
 * elite stagger immunity.
 */
const STORMSHELL_STATS: Partial<EnemyStats> = {
  /**
   * `R-11.20` absolute base HP. Authored between `tank_bulwark`'s and a promoted
   * `elite_alpha`'s, so the fixed elite is a durable anchor rather than a spike.
   */
  maxHealth: 110,
  /** `R-11.20` absolute base damage; comparable to `elite_alpha`'s. */
  damage: 13,
  /** `R-11.20` absolute base speed, m/s — slower than `elite_alpha`'s, as the tankier elite. */
  moveSpeed: 2.2,
  /** Elite size class, matching `elite_alpha`'s silhouette. */
  capsule: { radius: 0.6, height: 1.8 },
  /** Flat damage reduction (`R-6.4`); higher than trash, below a boss. */
  armorDR: 0.15,
  /** Per-element resistance (`R-6.5`), all zero at M4 — no elemental identity yet. */
  resistances: { Physical: 0, Fire: 0, Water: 0, Lightning: 0, Earth: 0, Shadow: 0 },
  /** `R-11.11`/`R-11.20`: elites are stagger-immune. */
  poise: 1,
  /** Knockback resistance in `[0, 0.9]`; elites resist heavily. */
  knockbackResist: 0.8,
};

/**
 * The fixed-stat elite (`R-11.20`).
 *
 * `promotionOnly: false` — this is the elite that a **guaranteed** elite-wave
 * spawn can select (`R-1.7`, `R-11.18`), drawn by `ELITE_STORMSHELL_WEIGHT`
 * (`R-11.20`); random promotion always yields `elite_alpha` and never this id.
 */
export const eliteStormshell: EliteDef = {
  id: "elite_stormshell" as EliteDef["id"],
  displayName: "Thunderhorn",
  nameZhHant: "雷霆之角",
  // `06` §2.3: the fixed elite reuses `pursue_melee`; the tank archetype is the
  // size class its absolute stats are authored against.
  baseArchetypeId: "tank_bulwark" as EliteDef["baseArchetypeId"],
  tier: "elite",
  promotionOnly: false,
  // A fixed elite's stats come from `baseStatOverride`, not from this factor;
  // `06` §6.1's shape requires the field, so it carries `R-11.18`'s value.
  statMultiplier: ELITE_STAT_MULT,
  baseStatOverride: STORMSHELL_STATS,
  poise: 1,
  // `R-11.18`: FREEZE_IMMUNITY_ELITE_S, from its single declaration site.
  freezeImmunityS: FREEZE_IMMUNITY_ELITE_S,
  modifierPool: [
    "mod_volatile" as EliteModifierId,
    "mod_warded" as EliteModifierId,
    "mod_frenzied" as EliteModifierId,
  ],
};
