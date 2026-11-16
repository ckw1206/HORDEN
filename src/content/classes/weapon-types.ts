/**
 * `content/classes/weapon-types` — the basic-attack entries a weapon type adds (`R-23.3`).
 * They are run-start entries in the class pools (`R-20.3`); with no weapon equipped the
 * class's default type applies.
 */

import type { ClassStatModifier, WeaponType } from "./types";

/** `R-23.3` — `AXE_SPEED_PCT`. */
export const AXE_SPEED_PCT = 0.08;
/** `R-23.3` — `AXE_DAMAGE_PCT`. */
export const AXE_DAMAGE_PCT = -0.1;
/** `R-23.3` — `GREATSWORD_SPEED_PCT`. */
export const GREATSWORD_SPEED_PCT = -0.12;
/** `R-23.3` — `GREATSWORD_DAMAGE_PCT`. */
export const GREATSWORD_DAMAGE_PCT = 0.15;

/** `R-23.3` — `GREATSWORD_ARC_ADD_DEG`: degrees added to the basic attack's arc. */
export const GREATSWORD_ARC_ADD_DEG = 30;

/** `R-23.3` — the degrees each weapon type adds to a basic attack's `angleDeg`. */
export const WEAPON_TYPE_ARC_ADD_DEG: Readonly<Record<WeaponType, number>> = {
  bow: 0,
  staff: 0,
  axe: 0,
  greatsword: GREATSWORD_ARC_ADD_DEG,
};

/** `R-23.3` — each weapon type's basic-attack entries. */
export const WEAPON_TYPE_MODIFIERS: Readonly<Record<WeaponType, readonly ClassStatModifier[]>> = {
  bow: [],
  staff: [],
  axe: [
    { stat: "basicAttackSpeedPct", mode: "pct", value: AXE_SPEED_PCT },
    { stat: "basicAttackDamagePct", mode: "pct", value: AXE_DAMAGE_PCT },
  ],
  greatsword: [
    { stat: "basicAttackSpeedPct", mode: "pct", value: GREATSWORD_SPEED_PCT },
    { stat: "basicAttackDamagePct", mode: "pct", value: GREATSWORD_DAMAGE_PCT },
  ],
};
