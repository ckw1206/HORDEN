/**
 * `content/upgrades/arrow-attributes` — the offer card of each arrow attribute (`R-21.14`),
 * built from the attribute registry, so adding an attribute adds its card. A card is a
 * `Special` of one level, offered once per run and only to the attribute's class (`R-21.12`);
 * its rarity sets its `R-10.3` weight.
 */

import { ARROW_ATTRIBUTE_DEFS, type ArrowAttributeDef } from "@/content/arrow-attributes";
import type { Rarity } from "@/core/content-enums";
import type { UpgradeDef } from "./types";

/** `R-21.14` — the rarity every attribute card is drawn at (the replaced skills' rarity). */
export const ARROW_ATTRIBUTE_RARITY: Rarity = "Rare";

function card(def: ArrowAttributeDef): UpgradeDef {
  return {
    id: `up_arrow_${def.id}` as UpgradeDef["id"],
    name: def.name,
    description: def.description,
    nameZhHant: def.nameZhHant,
    descriptionZhHant: def.descriptionZhHant,
    iconId: def.iconId,
    category: "Special",
    rarity: ARROW_ATTRIBUTE_RARITY,
    maxLevel: 1,
    compatibleTags: ["any"],
    synergyTags: def.synergyTags,
    prerequisites: [],
    excludes: [],
    uniquePerRun: true,
    effects: [{ kind: "setArrowAttribute", attributeId: def.id }],
    classIds: [def.classId],
    fallback: false,
  };
}

/** One card per attribute, in the registry's order. */
export const ARROW_ATTRIBUTE_UPGRADES: readonly UpgradeDef[] = ARROW_ATTRIBUTE_DEFS.map(card);
