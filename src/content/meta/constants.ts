/**
 * `content/meta/constants` — the rulebook numbers the permanent-upgrade records and their
 * validator share. Each cites its rule ID; the values are `01-core-rules.md`'s.
 */

/** `R-15.5` — the level cap of every permanent upgrade. */
export const META_UPGRADE_LEVEL_MAX = 10;

/** `R-15.9` — a stat's meta contribution never exceeds `META_STAT_MULT_CAP − 1`. */
export const META_STAT_MULT_CAP = 1.25;
