/**
 * `sim/ai/taunt` — the guardian taunt (`04` §3.2, `DECISIONS.md` D-453).
 *
 * A taunting summon is one whose ability record carries a cleave: a `summon` block with a
 * positive `baseDamage` and `radiusM` (today `verdant_maw`'s thorned guardian). An enemy
 * whose position lies within that `radiusM` of the summon thinks toward the summon instead of
 * the player; the taunt lasts as long as the summon lives (`summon.lifetimeS`, `R-5.16`),
 * because a summon that has expired is no longer in the `Summon` store.
 *
 * The taunt pulls enemy **movement** only: `EnemyAISystem` hands the taunt target to the aggro
 * FSM and the behaviour module, while `EnemyAttackSystem` measures its range to the player
 * alone (no rule gives the guardian health, so enemies cannot damage it).
 *
 * Priority: the nearest taunting summon in reach wins; equal distances break by ascending
 * entity index (`R-2.11`). An enemy in no summon's reach chases the player as before.
 *
 * Determinism and allocation (`AGENTS.md` §4): {@link collectTaunters} runs once per tick and
 * walks the `Summon` store's live slots ascending by rank (`slotAt`) into a per-world
 * preallocated set, so it allocates nothing after the set's first build. {@link tauntTargetInto} runs per
 * enemy think, reads that set by index, uses `+ - *` only and allocates nothing.
 */

import { SUMMON_MAX_ACTIVE, abilityDefsById, type AbilityDef } from "@/content/abilities";
import { goddessPullOf } from "../defense/pull";

const ABILITY_BY_ID: ReadonlyMap<string, AbilityDef> = abilityDefsById();

/** This tick's taunting summons, `[0, count)`, ascending entity index. */
export interface TauntSet {
  count: number;
  readonly x: Float64Array;
  readonly z: Float64Array;
  readonly radius: Float64Array;
}

/** The store reads the collection needs (`Summon`, `Transform`). */
interface SummonSlots {
  liveCount(): number;
  slotAt(rank: number): number;
  get(index: number): { readonly purpose: string } | undefined;
}
interface TransformXZ {
  xzOf(index: number, out: { x: number; z: number }): boolean;
}

const SETS = new WeakMap<object, TauntSet>();
const point = { x: 0, z: 0 };

/** The taunt reach of a summon whose behaviour branch is `purpose`, or `0` for none. */
export function tauntRadiusOf(purpose: string): number {
  const def = ABILITY_BY_ID.get(purpose);
  if (def === undefined || def.summon === null) return 0;
  return def.baseDamage > 0 && def.radiusM > 0 ? def.radiusM : 0;
}

/** Gather this tick's taunting summons for `world` into its reused set. */
export function collectTaunters(world: {
  readonly stores: { readonly byName: ReadonlyMap<string, unknown> };
}): TauntSet {
  let set = SETS.get(world);
  if (set === undefined) {
    set = {
      count: 0,
      x: new Float64Array(SUMMON_MAX_ACTIVE + 1),
      z: new Float64Array(SUMMON_MAX_ACTIVE + 1),
      radius: new Float64Array(SUMMON_MAX_ACTIVE + 1),
    };
    SETS.set(world, set);
  }
  set.count = 0;
  const summons = world.stores.byName.get("Summon") as SummonSlots | undefined;
  const transforms = world.stores.byName.get("Transform") as TransformXZ | undefined;
  // D-682: the goddess, when this is a defense world, draws every monster in her reach.
  const pull = goddessPullOf(world);
  if (pull !== undefined) {
    set.x[0] = pull.x;
    set.z[0] = pull.z;
    set.radius[0] = pull.radius;
    set.count = 1;
  }
  if (summons === undefined || transforms === undefined) return set;
  const live = summons.liveCount();
  for (let rank = 0; rank < live && set.count < SUMMON_MAX_ACTIVE + 1; rank += 1) {
    const index = summons.slotAt(rank);
    const row = summons.get(index);
    if (row === undefined) continue;
    const radius = tauntRadiusOf(row.purpose);
    if (radius <= 0 || !transforms.xzOf(index, point)) continue;
    set.x[set.count] = point.x;
    set.z[set.count] = point.z;
    set.radius[set.count] = radius;
    set.count += 1;
  }
  return set;
}

/**
 * Write into `out` the position an enemy at `(selfX, selfZ)` is drawn to and return `true`,
 * or return `false` and leave `out` untouched when no taunting summon reaches it.
 */
export function tauntTargetInto(
  set: TauntSet,
  selfX: number,
  selfZ: number,
  out: { x: number; z: number },
): boolean {
  let best = -1;
  let bestD2 = 0;
  for (let i = 0; i < set.count; i += 1) {
    const dx = set.x[i]! - selfX;
    const dz = set.z[i]! - selfZ;
    const d2 = dx * dx + dz * dz;
    const r = set.radius[i]!;
    if (d2 > r * r) continue;
    if (best < 0 || d2 < bestD2) {
      best = i;
      bestD2 = d2;
    }
  }
  if (best < 0) return false;
  out.x = set.x[best]!;
  out.z = set.z[best]!;
  return true;
}
