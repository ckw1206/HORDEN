/**
 * `content/skill-trees/spec-helpers` — short constructors the three class records share.
 */

import type { Element } from "@/core/content-enums";
import type { BuildStatKey } from "@/content/gear";
import type { PassiveSpec, SignatureSpec, SkillSpec } from "./build-tree";
import type { TreeTuning, TuningField } from "./types";

/** A passive of one stat. */
export function passive(
  name: string,
  zh: string,
  stat: BuildStatKey,
  element?: Element,
): PassiveSpec {
  return element === undefined ? { name, zh, stat } : { name, zh, stat, element };
}

/** One tuning of one or more abilities (`R-22.16`). */
export function tune(
  abilityIds: string | readonly string[],
  field: TuningField,
  value: number,
): TreeTuning {
  return { abilityIds: typeof abilityIds === "string" ? [abilityIds] : abilityIds, field, value };
}

/** One tuning of one or more arrow attributes, or of the active one (`R-22.23`). */
export function tuneAttribute(
  attributeIds: string | readonly string[],
  field: TuningField,
  value: number,
): TreeTuning {
  return {
    abilityIds: [],
    attributeIds: typeof attributeIds === "string" ? [attributeIds] : attributeIds,
    field,
    value,
  };
}

/** A tuning skill. */
export function skill(
  name: string,
  zh: string,
  maxRank: number,
  ...tunings: TreeTuning[]
): SkillSpec {
  return { name, zh, maxRank, tunings };
}

/** A 12 BP bundle skill (`R-22.15`): two stats of 6 BP. */
export function bundle(name: string, zh: string, a: PassiveSpec, b: PassiveSpec): SkillSpec {
  return {
    name,
    zh,
    maxRank: 1,
    bundle: [
      { ...ref(a), bp: 6 },
      { ...ref(b), bp: 6 },
    ],
  };
}

/** A signature skill: guarantees `upgradeId` (`R-22.17`) and tunes its ability. */
export function signature(
  name: string,
  zh: string,
  upgradeId: string,
  ...tunings: TreeTuning[]
): SignatureSpec {
  return { name, zh, maxRank: 1, tunings, upgradeId };
}

function ref(p: PassiveSpec): { stat: BuildStatKey; element?: Element } {
  return p.element === undefined ? { stat: p.stat } : { stat: p.stat, element: p.element };
}

/** A stat pair for a bundle or crossing: `[stat, element?]`. */
export function stat(stat: BuildStatKey, element?: Element): PassiveSpec {
  return passive("", "", stat, element);
}
