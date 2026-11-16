/**
 * `sim/loot/rolls` — the gear draw (`R-23.5`, `R-23.10`, `R-23.11`). Every draw is one
 * uniform from the caller's `STREAM_GEAR` (`R-23.13`); the order below is the draw order.
 *
 *   1. rarity (`R-23.10`): one `u` walked over the tiers in ascending id (`R-16.4`);
 *   2. slot (`R-23.11`): one `u` over the class's slots in `R-23.1`'s order;
 *   3. weapon type (`R-23.11`), a Warrior weapon only: one `u` over the class's types;
 *   4. affix ids (`R-23.5`): one `u` per affix over the shrinking pool, ascending affix id;
 *   5. affix qualities (`R-23.5`): one `u` per affix in drawn order.
 */

import { classById, type WeaponType } from "@/content/classes";
import {
  AFFIXES,
  BASE_ITEMS,
  GEAR_AFFIX_COUNT,
  GEAR_AFFIX_ROLL_MIN,
  GEAR_RARITY_DIFFICULTY_MULT,
  GEAR_RARITY_ROUND_MULT_MAX,
  GEAR_RARITY_ROUND_STEP,
  GEAR_RARITY_WEIGHT,
  IMPLICIT_STAT,
} from "@/content/gear";
import { GEAR_RARITIES, type ClassId, type GearRarity, type GearSlot } from "@/content/keys";
import type { LootPickup } from "./types";

/** The seeded draw surface (`R-16.1`). */
export interface GearRng {
  nextFloat(): number;
}

/** `R-23.10`'s walk order: ascending id, as `R-16.4` requires of a weighted draw. */
const WALK_ORDER: readonly GearRarity[] = ["common", "epic", "rare", "ultimate"];

function weightOf(rarity: GearRarity, nonCommonMult: number): number {
  return rarity === "common"
    ? GEAR_RARITY_WEIGHT[rarity]
    : GEAR_RARITY_WEIGHT[rarity] * nonCommonMult;
}

/** `R-23.10` — pick a rarity; `floor` raises a lower result to it. */
export function rollRarity(
  rng: GearRng,
  roundIndex: number,
  setting: "easy" | "normal" | "hard",
  floor: GearRarity,
): GearRarity {
  const growth = Math.min(
    1 + GEAR_RARITY_ROUND_STEP * (roundIndex - 1),
    GEAR_RARITY_ROUND_MULT_MAX,
  );
  const mult = growth * GEAR_RARITY_DIFFICULTY_MULT[setting];
  let total = 0;
  for (let i = 0; i < WALK_ORDER.length; i += 1) total += weightOf(WALK_ORDER[i]!, mult);
  let target = rng.nextFloat() * total;
  let picked: GearRarity = WALK_ORDER[WALK_ORDER.length - 1]!;
  for (let i = 0; i < WALK_ORDER.length; i += 1) {
    const w = weightOf(WALK_ORDER[i]!, mult);
    if (target < w) {
      picked = WALK_ORDER[i]!;
      break;
    }
    target -= w;
  }
  // The floor raises a lower result to it (quality order, not walk order).
  return GEAR_RARITIES.indexOf(picked) < GEAR_RARITIES.indexOf(floor) ? floor : picked;
}

/** Index of the base for (`slot`, `classId`, `weaponType`), or `-1`. A scan of 15 rows. */
function baseIndexFor(
  slot: GearSlot,
  classId: ClassId,
  weaponType: WeaponType | undefined,
): number {
  for (let i = 0; i < BASE_ITEMS.length; i += 1) {
    const base = BASE_ITEMS[i]!;
    if (base.slot !== slot) continue;
    if (base.classId !== undefined && base.classId !== classId) continue;
    if (weaponType !== undefined && base.weaponType !== weaponType) continue;
    return i;
  }
  return -1;
}

/**
 * `R-23.10`–`R-23.11`, `R-23.5` — roll one item for `classId` into `out` (the pickup's slot).
 * `candidates` is scratch of at least `AFFIXES.length` entries. Returns `false` when the class is
 * unknown.
 */
export function rollGearInto(
  out: LootPickup,
  rng: GearRng,
  classId: ClassId,
  roundIndex: number,
  setting: "easy" | "normal" | "hard",
  floor: GearRarity,
  candidates: number[],
): boolean {
  const def = classById(classId);
  if (def === undefined) return false;
  const rarity = rollRarity(rng, roundIndex, setting, floor);
  const slot = def.slots[Math.floor(rng.nextFloat() * def.slots.length)]!;
  let weaponType: WeaponType | undefined;
  if (slot === "weapon") {
    // A class with one weapon type draws nothing: only a Warrior weapon draws its type.
    weaponType =
      def.weaponTypes.length === 1
        ? def.weaponTypes[0]
        : def.weaponTypes[Math.floor(rng.nextFloat() * def.weaponTypes.length)];
  }
  const baseIndex = baseIndexFor(slot, classId, weaponType);
  if (baseIndex < 0) return false;

  out.rarity = rarity;
  out.baseIndex = baseIndex;
  const count = GEAR_AFFIX_COUNT[rarity];
  const implicit = IMPLICIT_STAT[slot];
  // The slot's pool in ascending affix id, the implicit's stat excluded, as indices.
  const pool = out.affixIndex;
  let poolSize = 0;
  for (let i = 0; i < AFFIXES.length; i += 1) {
    const affix = AFFIXES[i]!;
    if (!affix.slots.includes(slot)) continue;
    if (affix.stat === implicit.stat && affix.element === implicit.element) continue;
    candidates[poolSize] = i;
    poolSize += 1;
  }
  let chosen = 0;
  for (; chosen < count && poolSize > 0; chosen += 1) {
    const pick = Math.floor(rng.nextFloat() * poolSize);
    pool[chosen] = candidates[pick]!;
    for (let j = pick; j + 1 < poolSize; j += 1) candidates[j] = candidates[j + 1]!;
    poolSize -= 1;
  }
  out.affixCount = chosen;
  for (let i = 0; i < chosen; i += 1) {
    out.affixQ[i] = GEAR_AFFIX_ROLL_MIN + (1 - GEAR_AFFIX_ROLL_MIN) * rng.nextFloat();
  }
  return true;
}
