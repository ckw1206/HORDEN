/**
 * `content/classes/reach` — the load-time check of `R-20.13`: no ability of a class's kit has a
 * base `range` above the class's `attackRangeMax`. The kit read here is the basic attack, the
 * class pool and the evolutions of pool abilities. The ultimate is named by the creature record,
 * which imports this module, so its reach is held by the class-reach unit test instead.
 * Pure: records in, issues out.
 */

import type { AbilityDef } from "@/content/abilities";
import { EVOLUTION_DEFS, type EvolutionDef } from "@/content/evolutions";
import type { ClassDef } from "./types";
import type { ClassIssue } from "./validate";

/** The ability ids of `cls`'s kit this check reads, basic attack first. */
function kitIds(
  cls: ClassDef,
  pool: readonly AbilityDef[],
  evolutions: readonly EvolutionDef[],
): readonly string[] {
  const ids: string[] = [cls.basicAttackId];
  for (const def of pool) ids.push(def.id);
  for (const evo of evolutions) {
    const fromPool = evo.recipe.ingredients.some((i) => pool.some((d) => d.id === i.abilityDefId));
    if (fromPool) ids.push(evo.recipe.outputAbilityDefId);
  }
  return ids;
}

/** `R-20.13` — every kit ability whose base `range` exceeds `cls.attackRangeMax`. */
export function reachIssues(
  cls: ClassDef,
  abilityById: ReadonlyMap<string, AbilityDef>,
  pool: readonly AbilityDef[],
  evolutions: readonly EvolutionDef[] = EVOLUTION_DEFS,
): readonly ClassIssue[] {
  const issues: ClassIssue[] = [];
  for (const id of kitIds(cls, pool, evolutions)) {
    const def = abilityById.get(id);
    if (def === undefined || def.range <= cls.attackRangeMax) continue;
    issues.push({
      file: `content/classes/${cls.id}.ts`,
      field: `${cls.id}.attackRangeMax`,
      ruleId: "R-20.13",
      message: `${id} has base range ${def.range} m, above attackRangeMax ${cls.attackRangeMax} m`,
    });
  }
  return issues;
}
