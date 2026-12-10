/**
 * `sim/hash/loot-fold` — the projections the `R-16.5` hash folds for the gear layer: the run
 * loot (`world.loot`, `R-23.14`), the equipped weapon type (`R-23.15`) and the permanent build
 * (`R-22.8`) and its heartwood ids. Each is a flat array of numbers in a fixed order, never key order.
 */

import { UPGRADE_STAT_KEYS } from "@/content/keys";
import type { BuildEntry } from "@/content/gear";
import type { Element } from "@/core/content-enums";
import type { WeaponType } from "@/content/classes";
import { abilityRowOf } from "@/content/abilities";
import { ARROW_ATTRIBUTE_ACTIVE, ARROW_ATTRIBUTE_DEFS } from "@/content/arrow-attributes";
import { HEARTWOOD_IDS, type BuildTuning, type TuningField } from "@/content/skill-trees";
import { UPGRADE_DEFS } from "@/content/upgrades";
import type { LootState } from "../loot";

const LOOT_KIND_INDEX: Readonly<Record<string, number>> = {
  gear: 0,
  ember_shard: 1,
  aether_core: 2,
  gold: 3,
  lodestone: 4,
  mending_sigil: 5,
};
/** `R-9.4`, `R-23.30` — a pickup's magnet state as one number. */
const MAGNET_STATE_INDEX: Readonly<Record<string, number>> = { idle: 0, pulled: 1, vacuumed: 2 };
const RARITY_INDEX: Readonly<Record<string, number>> = { common: 0, rare: 1, epic: 2, ultimate: 3 };
const ELEMENT_ORDER: readonly Element[] = [
  "Physical",
  "Fire",
  "Water",
  "Lightning",
  "Earth",
  "Shadow",
];

/** `R-23.3` — the weapon types in a fixed order; `0` is "no class weapon" (a run with no class). */
const WEAPON_TYPES: readonly WeaponType[] = ["bow", "staff", "sword_shield", "greatsword"];

/** The weapon type as the one byte the hash folds after the difficulty setting (`R-16.5`). */
export function weaponTypeByte(weaponType: WeaponType | undefined): number {
  return weaponType === undefined ? 0 : WEAPON_TYPES.indexOf(weaponType) + 1;
}

/**
 * `R-23.14` — the live pickups in list order, then the ledger. A pickup contributes its index,
 * kind, amount, rarity, base, affixes in use, magnet state and position; the ledger its items
 * in collection order and its four totals.
 */
export function lootProjection(loot: LootState): (number | string)[] {
  const out: (number | string)[] = [loot.nextIndex, loot.pickups.length];
  for (const p of loot.pickups) {
    out.push(p.index, LOOT_INDEX_KIND(p.lootKind), p.amount, RARITY_INDEX[p.rarity]!, p.baseIndex);
    out.push(p.affixCount);
    for (let i = 0; i < p.affixCount; i += 1) out.push(p.affixIndex[i]!, p.affixQ[i]!);
    out.push(MAGNET_STATE_INDEX[p.magnetState]!, p.x, p.y, p.z);
  }
  const ledger = loot.ledger;
  out.push(ledger.items.length);
  for (const item of ledger.items) {
    out.push(RARITY_INDEX[item.rarity]!, item.affixes.length);
    for (const a of item.affixes) out.push(a.affixId, a.q);
    out.push(item.baseId);
  }
  out.push(ledger.emberShards, ledger.aetherCores, ledger.gold, ledger.mendingSigils);
  return out;
}

function LOOT_INDEX_KIND(kind: string): number {
  return LOOT_KIND_INDEX[kind]!;
}

/** `R-22.8` — the build entries as `stat index, mode, element index, value` quads. */
export function buildProjection(entries: readonly BuildEntry[]): number[] {
  const out: number[] = [];
  for (const e of entries) {
    out.push(
      UPGRADE_STAT_KEYS.indexOf(e.stat),
      e.mode === "pct" ? 1 : 0,
      e.element === undefined ? 0 : ELEMENT_ORDER.indexOf(e.element) + 1,
      e.value,
    );
  }
  return out;
}

/** `R-22.8` — the heartwood ids as their indices in the content id list (`-1` for an unknown id). */
export function heartwoodProjection(ids: readonly string[]): number[] {
  const out: number[] = [];
  for (const id of ids) out.push(HEARTWOOD_IDS.indexOf(id));
  return out;
}

/** `R-22.19` — the tuning fields in a fixed order; a field's index is its place here. */
const TUNING_FIELD_ORDER: readonly TuningField[] = [
  "rangeAdd",
  "radiusAdd",
  "projectileCountAdd",
  "piercingAdd",
  "multiHitTicksAdd",
  "critChanceAdd",
  "angleDegAdd",
  "knockbackAdd",
  "chainCountAdd",
  "bounceCountAdd",
  "lineCountAdd",
  "areaDurationAddS",
  "statusChanceAdd",
  "cooldownMult",
];

/** `R-22.23` — an attribute tuning's target as a negative row: `active` is `-2`, then `-3 - registry index`. */
function attributeRow(attributeId: string): number {
  if (attributeId === ARROW_ATTRIBUTE_ACTIVE) return -2;
  return -3 - ARROW_ATTRIBUTE_DEFS.findIndex((d) => d.id === attributeId);
}

/** `R-22.19` — the tunings as `ability row, field index, value` triples (`R-22.23`: attribute rows are negative). */
export function tuningProjection(tunings: readonly BuildTuning[]): number[] {
  const out: number[] = [];
  for (const t of tunings)
    out.push(
      t.attributeId === undefined ? abilityRowOf(t.abilityId) : attributeRow(t.attributeId),
      TUNING_FIELD_ORDER.indexOf(t.field),
      t.value,
    );
  return out;
}

/** `R-22.17` — the guaranteed upgrade ids as indices in the upgrade list (`-1` for an unknown id). */
export function guaranteedProjection(ids: readonly string[]): number[] {
  const out: number[] = [];
  for (const id of ids) out.push(UPGRADE_DEFS.findIndex((u) => u.id === id));
  return out;
}
