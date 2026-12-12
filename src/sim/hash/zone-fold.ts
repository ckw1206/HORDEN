/**
 * `sim/hash/zone-fold` — the ability-zone pool's contribution to the `R-16.5`
 * state hash. The pool (`sim/systems/ability-zones`) is per-world carried state
 * with no store row: a live zone decides future damage and status waves, so two
 * runs that differ only in a zone's centre, cadence or expiry must hash
 * differently.
 *
 * Folded at step 4's tail, after the ability slot arrays (`02` §7.4 step 4b).
 * Records are visited in ascending pool-slot order (`R-2.11`); a free slot folds
 * a single `0` marker, a live one folds `1` and then its fields in
 * {@link ZONE_RECORD_FOLD_ORDER} and {@link ZONE_STATS_FOLD_ORDER}, never key
 * order (`AGENTS.md` §4). A world with no zone pool yet folds one `0` marker.
 *
 * **Every field is classified.** {@link ZONE_RECORD_FOLD} and
 * {@link ZONE_STATS_FOLD} are `satisfies Record<keyof …>`, so a field added to
 * `ZoneRecord` or `AbilityStats` is a compile error until it is classified, and a
 * test checks that the two order lists are exactly the fields classified
 * `"folded"`.
 */

import type { AbilityStats } from "@/sim/abilities/stats";
import type { World } from "@/sim/bootstrap";
import { peekAbilityZones, type ZoneRecord } from "@/sim/systems/ability-zones";
import { fnv1a64Number, fnv1a64String, fnv1a64U64 } from "./fnv1a64";

/**
 * How each `ZoneRecord` field reaches the hash: `"marker"` is the free/live
 * marker, `"folded"` folds the value (`def` as its id, a `null` owner as `-1`),
 * and `"stats"` folds the level-scaled numbers per {@link ZONE_STATS_FOLD}.
 */
export const ZONE_RECORD_FOLD = {
  live: "marker",
  def: "folded",
  stats: "stats",
  owner: "folded",
  follow: "folded",
  x: "folded",
  z: "folded",
  intervalTicks: "folded",
  nextTickAt: "folded",
  expiresAtTick: "folded",
  hitsRemaining: "folded",
  sector: "folded",
  aimX: "folded",
  aimZ: "folded",
  summon: "folded",
  y: "folded",
} as const satisfies Record<keyof ZoneRecord, "marker" | "folded" | "stats">;

/**
 * Which level-scaled numbers a zone folds. A circle wave reads its damage, radius and crit
 * bonus, and a sector wave also its range, arc and knockback (`deliverWave`); the others are
 * copied with the stats record but never read by a zone, so they cannot change a future tick.
 */
export const ZONE_STATS_FOLD = {
  baseDamage: "folded",
  radiusM: "folded",
  critChanceBonus: "folded",
  range: "folded",
  angleDeg: "folded",
  areaDurationS: "unread",
  projectileCount: "unread",
  piercing: "unread",
  multiHitTicks: "unread",
  knockback: "folded",
  chainCount: "unread",
  chainRangeM: "unread",
  bounceCount: "unread",
  lineCount: "unread",
  unlimitedTargets: "unread",
} as const satisfies Record<keyof AbilityStats, "folded" | "unread">;

/** The `"folded"` `ZoneRecord` fields, in fold order. */
export const ZONE_RECORD_FOLD_ORDER = [
  "def",
  "owner",
  "follow",
  "x",
  "z",
  "intervalTicks",
  "nextTickAt",
  "expiresAtTick",
  "hitsRemaining",
  "sector",
  "aimX",
  "aimZ",
  "summon",
  "y",
] as const satisfies readonly (keyof ZoneRecord)[];

/** The `"folded"` `AbilityStats` fields, in fold order. */
export const ZONE_STATS_FOLD_ORDER = [
  "baseDamage",
  "radiusM",
  "critChanceBonus",
  "range",
  "angleDeg",
  "knockback",
] as const satisfies readonly (keyof AbilityStats)[];

function foldField(h: bigint, value: unknown): bigint {
  if (typeof value === "boolean") return fnv1a64U64(h, value ? 1n : 0n);
  if (typeof value === "number") return fnv1a64Number(h, value);
  if (value === null) return fnv1a64Number(h, -1);
  // `def`: the record folds as its stable id.
  return fnv1a64String(h, (value as { id: string }).id);
}

/** Fold every ability-zone record of `world` into `hash`. */
export function foldAbilityZones(hash: bigint, world: World): bigint {
  const store = peekAbilityZones(world);
  let h = fnv1a64String(hash, "abilityZones");
  if (store === undefined) return fnv1a64U64(h, 0n);
  h = fnv1a64U64(h, BigInt(store.records.length));
  for (let i = 0; i < store.records.length; i += 1) {
    const zone = store.records[i]!;
    if (!zone.live || zone.def === null) {
      h = fnv1a64U64(h, 0n);
      continue;
    }
    h = fnv1a64U64(h, 1n);
    for (let f = 0; f < ZONE_RECORD_FOLD_ORDER.length; f += 1) {
      h = foldField(h, zone[ZONE_RECORD_FOLD_ORDER[f]!]);
    }
    for (let f = 0; f < ZONE_STATS_FOLD_ORDER.length; f += 1) {
      h = fnv1a64Number(h, zone.stats[ZONE_STATS_FOLD_ORDER[f]!]);
    }
  }
  return h;
}
