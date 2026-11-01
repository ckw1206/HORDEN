/**
 * `content/enemies/elites/elite-alpha` — the `elite_alpha` elite record
 * (`R-11.18`, `R-11.20`, `06` §6.1).
 *
 * **Provenance and path.** `10` §7.3's worked example (`10:1113-1114`) places
 * elite records at `src/content/enemies/elites/<modifier-id>.ts` with an
 * `index.ts` beside them; `10:116` and `10:314` agree, and `10:70`'s flat
 * `content/elites/` is the lone outlier. `M4-DECISION-ADJUDICATION.md` A-3
 * adjudicates the 4-to-1 split in favour of this path, so this file lives here.
 *
 * **What `elite_alpha` is.** It is the **promotion carrier**: every random
 * promotion (`R-11.18`) and every base archetype promotes to this one id
 * (`R-11.20`), and it carries no absolute stats of its own — it is *base
 * archetype stats ×* `ELITE_STAT_MULT`, for health and damage, with speed
 * unchanged (`R-11.18`). That is why this record has no `baseStatOverride`:
 * its stats are a function of the archetype it promoted, and authoring absolute
 * values here would contradict the rule and silently override the base it exists
 * to scale.
 */

import { ELITE_STAT_MULT, FREEZE_IMMUNITY_ELITE_S } from "@/content/balance";
import type { EliteModifierId } from "@/content/keys";
import type { EliteDef } from "./types";

/**
 * The promotion-carrier elite (`R-11.18`, `R-11.20`).
 *
 * `promotionOnly: true` is `06` §6.1's marker meaning "never in the spawn-weight
 * table": `R-11.16`'s columns address only the five basic archetypes, so an
 * elite is reached either by promotion (`R-11.18`) or by the elite wave's
 * guaranteed spawn (`R-1.7`), never by a weight draw.
 *
 * `modifierPool` is `06` §6.2's pool, of which **exactly one** is rolled per
 * spawn (`R-11.3`). The ids are `EliteModifierId` values — a branded string with
 * no union members (`content/keys`), deliberately, because `06` §6.2 owns the
 * pool — so they are carried as data and no union member is invented here.
 */
export const eliteAlpha: EliteDef = {
  id: "elite_alpha" as EliteDef["id"],
  displayName: "Alpha Groveller",
  tier: "elite",
  promotionOnly: true,
  // `R-11.18`: base archetype stats x ELITE_STAT_MULT (health and damage; speed
  // x1.0). Read from its single declaration site, never restated.
  statMultiplier: ELITE_STAT_MULT,
  poise: 1,
  // `R-11.18`: FREEZE_IMMUNITY_ELITE_S, from its single declaration site.
  freezeImmunityS: FREEZE_IMMUNITY_ELITE_S,
  modifierPool: [
    "mod_volatile" as EliteModifierId,
    "mod_warded" as EliteModifierId,
    "mod_frenzied" as EliteModifierId,
  ],
};
