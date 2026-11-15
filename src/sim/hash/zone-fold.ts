/**
 * `sim/hash/zone-fold` — the ability-zone pool's contribution to the `R-16.5`
 * state hash. The pool (`sim/systems/ability-zones`) is per-world carried state
 * with no store row: a live zone decides future damage and status waves, so two
 * runs that differ only in a zone's centre, cadence or expiry must hash
 * differently.
 *
 * Folded at step 4's tail, after the ability slot arrays (`04` §12 groups
 * ability state with step 4). Records are visited in ascending pool-slot order
 * (`R-2.11`); a free slot folds a single `0` marker, a live one folds `1` and
 * then its fields in the fixed order below, never key order (`AGENTS.md` §4). A
 * world with no zone pool yet folds one `0` marker.
 */

import type { World } from "@/sim/bootstrap";
import { peekAbilityZones } from "@/sim/systems/ability-zones";
import { fnv1a64Number, fnv1a64String, fnv1a64U64 } from "./fnv1a64";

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
    h = fnv1a64String(h, zone.def.id);
    h = fnv1a64Number(h, zone.owner === null ? -1 : (zone.owner as number));
    h = fnv1a64U64(h, zone.follow ? 1n : 0n);
    h = fnv1a64Number(h, zone.x);
    h = fnv1a64Number(h, zone.z);
    h = fnv1a64Number(h, zone.intervalTicks);
    h = fnv1a64Number(h, zone.nextTickAt);
    h = fnv1a64Number(h, zone.expiresAtTick);
    h = fnv1a64Number(h, zone.hitsRemaining);
    const s = zone.stats;
    h = fnv1a64Number(h, s.baseDamage);
    h = fnv1a64Number(h, s.radiusM);
    h = fnv1a64Number(h, s.critChanceBonus);
  }
  return h;
}
