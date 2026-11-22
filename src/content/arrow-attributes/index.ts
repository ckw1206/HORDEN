/**
 * `content/arrow-attributes` — the arrow attribute registry (`R-21.14`, `R-21.15`, `R-22.23`;
 * L1). It owns the attribute records and their lookup. Adding an attribute is one record file
 * plus one element in {@link ARROW_ATTRIBUTE_DEFS}; its offer card is built from the record
 * (`content/upgrades/arrow-attributes`), and nothing branches on an attribute id.
 */

import type { ClassId } from "@/content/keys";
import { fireArrow } from "./fire";
import { iceArrow } from "./ice";
import { lightningArrow } from "./lightning";
import { poisonArrow } from "./poison";
import type { ArrowAttributeDef } from "./types";

export type { ArrowAttributeDef } from "./types";
export { ARROW_ATTRIBUTE_BOUNCE_DAMAGE_MULT } from "./lightning";
export { ARROW_ATTRIBUTE_POISON_TICK_MULT } from "./poison";

/** Every attribute, in declaration order (not a gameplay order). */
export const ARROW_ATTRIBUTE_DEFS: readonly ArrowAttributeDef[] = [
  fireArrow,
  iceArrow,
  lightningArrow,
  poisonArrow,
];

/** `R-22.23` — the tuning target that means "whichever attribute is active". */
export const ARROW_ATTRIBUTE_ACTIVE = "active";

const BY_ID = new Map<string, ArrowAttributeDef>(ARROW_ATTRIBUTE_DEFS.map((d) => [d.id, d]));

/** The attribute with `id`, or `undefined`. */
export function arrowAttributeById(id: string): ArrowAttributeDef | undefined {
  return BY_ID.get(id);
}

/** `R-21.1` amendment — the attribute records of `classId`. */
export function arrowAttributesOf(classId: ClassId): readonly ArrowAttributeDef[] {
  return ARROW_ATTRIBUTE_DEFS.filter((d) => d.classId === classId);
}

/**
 * `R-21.15` — the chance the basic attack rolls for `def.statusApplications[index]`: the
 * replaced skill's level-1 chance times `basicIntervalS / def.skillIntervalS`, so the status
 * applications per second match the level-1 skill's.
 */
export function arrowAttributeChance(
  def: ArrowAttributeDef,
  index: number,
  basicIntervalS: number,
): number {
  return (def.statusApplications[index]!.chance * basicIntervalS) / def.skillIntervalS;
}

/** `R-21.1` amendment — each class's number of attribute records (a class with none is absent). */
export function arrowAttributeCounts(
  defs: readonly ArrowAttributeDef[] = ARROW_ATTRIBUTE_DEFS,
): ReadonlyMap<ClassId, number> {
  const out = new Map<ClassId, number>();
  for (const def of defs) out.set(def.classId, (out.get(def.classId) ?? 0) + 1);
  return out;
}
