/**
 * `render/effects/ult-data` — the data of the staged ultimates (`23` §5, R-25.14). L4, headless:
 * no three.js, so the budgets and timelines are unit-testable.
 *
 * A staged ultimate is one pre-built, pooled instance (not one pooled effect per cast): a cast
 * restarts it. Its timeline is anticipation, a fall, the impact and the aftermath; every length
 * is bounded by R-25.11 and R-25.14. A set that names `staged: true` in `sets` has exactly one
 * record here, and the record's skill id is that set's.
 */

import type { VfxColourToken } from "./constants";

/** The phases of a staged ultimate, in the order they play (`22` §2's four, with the impact split out). */
export interface UltTimeline {
  /** The anticipation (the ground rune), from the cast, seconds (R-25.11 `VFX_ULT_CAST_MAX_S`). */
  readonly castS: number;
  /** The fall from the sky to the ground, seconds (R-25.11 `VFX_ULT_TRAVEL_MAX_S`). */
  readonly travelS: number;
  /** The active aftermath from the impact: light, shockwave and burst emitters, seconds (R-25.14). */
  readonly activeS: number;
  /** The whole aftermath from the impact, active plus cooling (ground cracks, embers), seconds (R-25.14). */
  readonly lingerS: number;
}

export interface UltDef {
  /** The skill id of its set in `sets`. */
  readonly skillId: string;
  readonly colour: VfxColourToken;
  readonly timeline: UltTimeline;
  /** Draw calls the staged ultimate costs at most (R-25.14). */
  readonly drawCalls: number;
  /**
   * The ground radius the damage area covers in metres (R-5.13); the rune warning ring is drawn
   * at this radius.
   */
  readonly radiusM: number;
  /** Where the impact lands, metres ahead of the caster along the cast's heading (0: the damage centre). */
  readonly landAheadM: number;
  /** The weight of the camera hit feel on the impact tick, 0 to 1 (R-25.14): scales the hit pause and field-of-view kick, and below 0.5 there is no shake; 0 for an ultimate that deals no damage. */
  readonly impactWeight: number;
}

/** Every staged ultimate's data, one record each. */
export const ULT_DEFS: readonly UltDef[] = [
  {
    skillId: "pyre_cataclysm",
    colour: "fire",
    timeline: { castS: 0.5, travelS: 0.9, activeS: 1, lingerS: 4.5 },
    drawCalls: 11,
    radiusM: 10,
    landAheadM: 0,
    impactWeight: 1,
  },
  {
    skillId: "quickening_gale",
    colour: "wind",
    timeline: { castS: 0.5, travelS: 0.7, activeS: 2.3, lingerS: 3.9 },
    drawCalls: 8,
    radiusM: 4,
    landAheadM: 0,
    impactWeight: 0,
  },
  {
    skillId: "sundering_arc",
    colour: "physical",
    timeline: { castS: 0.45, travelS: 0.25, activeS: 0.5, lingerS: 1.4 },
    drawCalls: 7,
    radiusM: 8,
    landAheadM: 0,
    impactWeight: 0.8,
  },
  {
    skillId: "verdant_maw",
    colour: "poison",
    timeline: { castS: 0.4, travelS: 0.5, activeS: 1.2, lingerS: 2.2 },
    drawCalls: 9,
    radiusM: 2.6,
    landAheadM: 0,
    impactWeight: 0.5,
  },
];

const BY_SKILL = new Map<string, number>();
ULT_DEFS.forEach((def, i) => BY_SKILL.set(def.skillId, i));

/** The index in {@link ULT_DEFS} of the staged ultimate of `skillId`, or `-1`. */
export function ultIndex(skillId: string): number {
  return BY_SKILL.get(skillId) ?? -1;
}

/** Seconds from the cast to the impact. */
export function ultImpactAtS(def: UltDef): number {
  return def.timeline.castS + def.timeline.travelS;
}

/** Seconds from the cast until the staged ultimate draws nothing. */
export function ultEndS(def: UltDef): number {
  return ultImpactAtS(def) + def.timeline.lingerS;
}
