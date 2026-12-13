/**
 * `content/enemies/elites` — the elite catalogue barrel (`06` §6, `R-11.20`,
 * L1). Owns the `EliteDef` type and the one `id → EliteDef` lookup, and exports
 * the MVP's two elite records.
 *
 * **The MVP elite set is exactly two types** (`R-11.20`,
 * `ELITE_TYPE_COUNT_MVP`): `elite_alpha` (promotion-derived) and
 * `elite_stormshell` (fixed-stat). A test measures that count over
 * {@link ELITE_DEFS} rather than this file asserting it in prose, so a future
 * third elite cannot quietly change the MVP's shape without the count check
 * disagreeing.
 *
 * **Path.** `10` §7.3's worked example puts elite records at
 * `content/enemies/elites/<id>.ts` with this `index.ts` beside them, and
 * `10` §8's R11 registry row names this `index.ts`.
 *
 * The list order is **declaration order** and is not a gameplay order: the
 * guaranteed-elite draw walks `R-11.20`'s selection weights in ascending id
 * (`R-16.4`), which is fixed in `content/balance/elite-constants.ts`.
 */

import type { EliteDef } from "./types";
import { eliteAlpha } from "./elite-alpha";
import { eliteStormshell } from "./elite-stormshell";

export type { EliteDef } from "./types";
export {
  ELITE_MODIFIER_DEFS,
  MODIFIER_PARAM_COMBINE,
  MODIFIER_PARAM_NAMES,
  eliteModifierIndexOf,
  modFrenzied,
  modVolatile,
  modWarded,
  modifierParam,
  validateModifierRegistry,
} from "./modifiers";
export type { EliteModifierDef, EliteModifierKind, ModifierParamCombine } from "./modifiers";

// The individual records, so a consumer (or a test) can name a def directly.
export { eliteAlpha } from "./elite-alpha";
export { eliteStormshell } from "./elite-stormshell";

/**
 * Every authored elite record, in declaration order — `R-11.20`'s two MVP elite
 * types.
 */
export {
  ELITE_SKILLS,
  ELITE_SKILL_ASSIGNMENTS,
  ELITE_SKILL_MIN_WINDUP_S,
  eliteSkillById,
  eliteSkillFor,
  variantSkillFor,
  VARIANT_SKILL_ASSIGNMENTS,
  validateEliteSkills,
} from "./skills";
export type { EliteSkillAssignment, EliteSkillDef, EliteSkillKind } from "./skills";

export const ELITE_DEFS: readonly EliteDef[] = [eliteAlpha, eliteStormshell];

/**
 * Build the `id → EliteDef` map the content registry stores. Keying by the
 * record's own `id` (not by array position) is what makes a lookup independent
 * of iteration order (`AGENTS.md` §4).
 */
export function eliteDefsById(defs: readonly EliteDef[] = ELITE_DEFS): Map<string, EliteDef> {
  const byId = new Map<string, EliteDef>();
  for (const def of defs) {
    byId.set(def.id, def);
  }
  return byId;
}
