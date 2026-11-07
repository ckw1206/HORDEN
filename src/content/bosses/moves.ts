/**
 * `content/bosses/moves` — the boss move effect records (`06` §10.1 `abilityRef`, §11).
 *
 * A `BossMoveDef.abilityRef` names one record here. The record says what the move does on its
 * active frame (`R-12.6`): the shape it covers, how far it reaches, the Element it carries and
 * the share of the boss's `baseDamage` it deals. `sim/boss/boss-move-behaviours` reads the
 * `kind` through a registry, so a new shape is one behaviour plus one record and no id is ever
 * compared. Damage is `damageFrac × BossDef.baseDamage`, multiplied at the hit by the boss
 * damage factor `1 + BOSS_DAMAGE_SCALE_COEF × (D − 1)` (`R-12.11`); the fractions are
 * `06` §11's boss move table.
 *
 * `kind: "none"` is a move whose damage or effect is carried by something else the move
 * declares: a `slamZone` hazard (`R-12.8`) or a summon pack (`R-12.12`).
 */

import type { AbilityDefId } from "@/core/ids";
import type { Element } from "@/core/content-enums";

/** The shapes a boss move can cover. */
export type BossMoveKind = "arc" | "circle" | "line" | "none";

/** One boss move's effect on its active frame. */
export interface BossMoveEffectDef {
  /** The id a `BossMoveDef.abilityRef` names. */
  readonly id: AbilityDefId;
  /** The shape the move covers. */
  readonly kind: BossMoveKind;
  /** The Element of the damage. */
  readonly element: Element;
  /** The share of `BossDef.baseDamage` one hit deals; `0` for a `none` move. */
  readonly damageFrac: number;
  /**
   * Reach in metres from the boss's centre: the arc's and the circle's radius, the line's
   * length. A target is hit when its centre is within `reachM` plus its own capsule radius.
   */
  readonly reachM: number;
  /**
   * An arc: the cosine of half its opening angle (`0.5` is a 120 degree arc). It is authored as
   * a cosine so the sim compares a dot product and calls no trigonometry. `0` for other shapes.
   */
  readonly arcCosHalf: number;
  /** A line's full width in metres; `0` for a shape that is not a line. */
  readonly widthM: number;
}

/** The id of the damage a `slamZone` eruption deals (`R-12.8`), so it reports as a boss move. */
export const BOSS_SLAM_ZONE_ABILITY_ID = "boss_slam_zone" as AbilityDefId;

const NO_SHAPE = { reachM: 0, arcCosHalf: 0, widthM: 0 } as const;

export const BOSS_MOVE_EFFECTS: readonly BossMoveEffectDef[] = [
  // Rootbeast (`guardian_rootbeast`).
  {
    id: "rootbeast_swipe" as AbilityDefId,
    kind: "arc",
    element: "Physical",
    damageFrac: 0.1,
    reachM: 4.2,
    arcCosHalf: 0.5,
    widthM: 0,
  },
  {
    // The slam's damage is its `slamZone` eruption.
    id: "rootbeast_slam" as AbilityDefId,
    kind: "none",
    element: "Fire",
    damageFrac: 0,
    ...NO_SHAPE,
  },
  {
    id: "rootbeast_rootquake" as AbilityDefId,
    kind: "circle",
    element: "Earth",
    damageFrac: 0.3,
    reachM: 7.0,
    arcCosHalf: 0,
    widthM: 0,
  },
  // Rootheart (`finalboss_rootheart`).
  {
    id: "rootheart_cleave" as AbilityDefId,
    kind: "arc",
    element: "Shadow",
    damageFrac: 0.1,
    reachM: 4.8,
    arcCosHalf: 0.3420201433256687,
    widthM: 0,
  },
  {
    id: "rootheart_lash" as AbilityDefId,
    kind: "line",
    element: "Shadow",
    damageFrac: 0.35,
    reachM: 9.5,
    arcCosHalf: 0,
    widthM: 1.8,
  },
  {
    id: "rootheart_heartburst" as AbilityDefId,
    kind: "circle",
    element: "Shadow",
    damageFrac: 0.5,
    reachM: 10.0,
    arcCosHalf: 0,
    widthM: 0,
  },
  // Shared: the move that raises adds; the adds are the effect.
  {
    id: "boss_summon_pack" as AbilityDefId,
    kind: "none",
    element: "Physical",
    damageFrac: 0,
    ...NO_SHAPE,
  },
];

/** The effect record for a move's `abilityRef`, or `undefined` when none is authored. */
export function bossMoveEffectFor(ref: string): BossMoveEffectDef | undefined {
  for (let i = 0; i < BOSS_MOVE_EFFECTS.length; i += 1) {
    if (BOSS_MOVE_EFFECTS[i]!.id === ref) return BOSS_MOVE_EFFECTS[i];
  }
  return undefined;
}
