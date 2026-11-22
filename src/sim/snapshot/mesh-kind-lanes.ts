/**
 * `sim/snapshot/mesh-kind-lanes` — which `meshKind` lane each kind of published
 * entity carries (`02` §9.1 lane 5, `09` §3.1). The lane numbers are
 * `core/contracts`' {@link MESH_KIND}; this module owns only the mapping from the
 * sim's own kinds onto them, as data:
 *
 * - {@link LANE_BY_ENEMY_ID} — an `Enemy` row's `EnemyDef` id, one lane per model
 *   (`16` §12.1): each demon archetype, the elites and the Gilded Imp.
 * - {@link LANE_BY_BOSS_ID} — a bound `Boss` row's `BossDef` id.
 * - {@link LANE_BY_CREATURE_ULTIMATE_ID} — the player's creature, read from the
 *   one ability that is unique to it (its ultimate).
 * - {@link STORE_LANES} — kinds identified by the store that holds them, first
 *   match wins: the player's `Player` row and a boss's `Boss` row. Their lane is
 *   the generic one, refined by the tables above.
 * - {@link LANE_FOR_PROJECTILE} and {@link LANE_FOR_ORB} — the kinds that are not
 *   entity-table rows at all.
 * - {@link laneForLoot} — a loot pickup's lane from its kind, rarity and current amount
 *   (`R-24.7`, `R-24.9`).
 *
 * An unknown model id gets lane 0 (`16` §12.1). An explicit `RenderReference` row
 * still overrides all of this (the publisher reads it first); nothing in `sim`
 * reads a lane back, and none is hashed.
 */

import { idx, type EntityHandle } from "@/core/ecs";
import { MESH_KIND, type MeshKindId } from "@/core/contracts";
import type { GearRarity, LootKind } from "@/core/events";
import { GOLD_TIER_LARGE, GOLD_TIER_MEDIUM } from "@/content/balance";
import type { AbilitySlots } from "../abilities/slots";
import { eliteDefForArchetypeCode } from "../combat";
import { enemyDefForArchetypeCode } from "../spawn";

/** An unknown model id gets the unspecified lane (`16` §12.1, lane 0). */
const UNKNOWN_LANE: MeshKindId = MESH_KIND.UNSPECIFIED_OR_PROJECTILE;

/** An `EnemyDef` id → the lane its model is drawn with (`16` §12.1). */
export const LANE_BY_ENEMY_ID: Readonly<Record<string, MeshKindId>> = {
  basic_crawler: MESH_KIND.ENEMY_BASIC,
  fast_skitter: MESH_KIND.ENEMY_FAST,
  tank_bulwark: MESH_KIND.ENEMY_TANK,
  ranged_spitter: MESH_KIND.ENEMY_RANGED,
  explosive_bloom: MESH_KIND.ENEMY_EXPLOSIVE,
  treasure_imp: MESH_KIND.ENEMY_TREASURE,
  elite_alpha: MESH_KIND.ENEMY_ELITE,
  elite_stormshell: MESH_KIND.ELITE_STORMSHELL,
};

/** A `BossDef` id → the lane its model is drawn with (`16` §12.1). */
export const LANE_BY_BOSS_ID: Readonly<Record<string, MeshKindId>> = {
  guardian_rootbeast: MESH_KIND.BOSS,
  finalboss_rootheart: MESH_KIND.BOSS_FINAL,
};

/**
 * A creature's ultimate ability id → the creature's lane (`16` §12.1). The ultimate
 * is fixed per creature for the whole run (`R-5.2`), so it names the creature
 * without a second copy of the run's creature id.
 */
export const LANE_BY_CREATURE_ULTIMATE_ID: Readonly<Record<string, MeshKindId>> = {
  pyre_cataclysm: MESH_KIND.PLAYER,
  quickening_gale: MESH_KIND.PLAYER_AQUAFIN,
  sundering_arc: MESH_KIND.PLAYER_THORNBACK,
};

/** A store whose row marks an entity as one kind. Checked in order. */
export interface StoreLane {
  /** The `02` §4.4 store name, as keyed in `world.stores.byName`. */
  readonly store: string;
  readonly lane: MeshKindId;
}

/**
 * Kinds identified by their store. `Boss` comes before `Enemy`-derived lanes
 * because a materialised boss also carries an `Enemy` row whose archetype names no
 * catalogue record.
 */
export const STORE_LANES: readonly StoreLane[] = [
  { store: "Player", lane: MESH_KIND.PLAYER },
  { store: "Boss", lane: MESH_KIND.BOSS },
];

/** Projectiles live in the projectile pool, not the entity table (`R-11.14`). */
export const LANE_FOR_PROJECTILE: MeshKindId = MESH_KIND.UNSPECIFIED_OR_PROJECTILE;

/** An enemy's shot shares the projectile store and is drawn in its own lane (`16` §12.1). */
export const LANE_FOR_HOSTILE_PROJECTILE: MeshKindId = MESH_KIND.PROJECTILE_HOSTILE;

/** XP orbs live in the run's orb list, not the entity table (`R-9.2`). */
export const LANE_FOR_ORB: MeshKindId = MESH_KIND.XP_ORB;

/** Heal globes share the orb list and are drawn in their own lane (`16` §12.1, `R-9.3`). */
export const LANE_FOR_HEAL_GLOBE: MeshKindId = MESH_KIND.HEAL_GLOBE;

/** A gear pickup's rarity → its lane (`R-24.7`). */
export const LANE_BY_GEAR_RARITY: Readonly<Record<GearRarity, MeshKindId>> = {
  common: MESH_KIND.LOOT_GEAR_COMMON,
  rare: MESH_KIND.LOOT_GEAR_RARE,
  epic: MESH_KIND.LOOT_GEAR_EPIC,
  ultimate: MESH_KIND.LOOT_GEAR_ULTIMATE,
};

/** A material's, the Lodestone's (`R-23.29`) and the Mending Sigil's (`R-23.31`) lane. */
export const LANE_BY_SINGLE_LOOT: Readonly<Record<Exclude<LootKind, "gear" | "gold">, MeshKindId>> =
  {
    ember_shard: MESH_KIND.LOOT_EMBER_SHARD,
    aether_core: MESH_KIND.LOOT_AETHER_CORE,
    lodestone: MESH_KIND.LOOT_LODESTONE,
    mending_sigil: MESH_KIND.LOOT_MENDING_SIGIL,
  };

/**
 * The lane of a loot pickup (`R-23.12`): gear by rarity, a material by kind, and gold by its
 * current amount, so a merge that crosses a tier threshold changes the lane (`R-24.9`).
 */
export function laneForLoot(kind: LootKind, rarity: GearRarity, amount: number): MeshKindId {
  if (kind === "gear") return LANE_BY_GEAR_RARITY[rarity];
  if (kind !== "gold") return LANE_BY_SINGLE_LOOT[kind];
  if (amount < GOLD_TIER_MEDIUM) return MESH_KIND.GOLD_COIN;
  if (amount < GOLD_TIER_LARGE) return MESH_KIND.GOLD_POUCH;
  return MESH_KIND.GOLD_HEAP;
}

interface HasRow {
  has?(index: number): boolean;
}

interface EnemyArchetypeColumn {
  archetypeCodeAt?(index: number): number | undefined;
}

interface BossEntries {
  readonly size?: number;
  entryAtRank?(
    i: number,
  ):
    | { readonly handle: number; readonly encounter: { readonly def: { readonly id: string } } }
    | undefined;
}

/** The lane in `table` for `id`, or `fallback`. Allocates nothing. */
function laneFrom(
  table: Readonly<Record<string, MeshKindId>>,
  id: string | undefined,
  fallback: MeshKindId,
): MeshKindId {
  return id !== undefined && Object.hasOwn(table, id) ? table[id]! : fallback;
}

/**
 * A boss's lane: the `BossDef` of the encounter bound at slot `index`, else the generic
 * boss lane. Two encounters can be bound at once (a Survival boss due while the last one
 * lives, `R-1.12`), so the walk checks every entry, not only the lowest. Reads
 * `entryAtRank`, which allocates nothing.
 */
function bossLane(store: unknown, index: number, fallback: MeshKindId): MeshKindId {
  const bosses = store as BossEntries | undefined;
  const size = bosses?.size ?? 0;
  for (let i = 0; i < size; i += 1) {
    const entry = bosses!.entryAtRank?.(i);
    if (entry !== undefined && idx(entry.handle as EntityHandle) === index) {
      return laneFrom(LANE_BY_BOSS_ID, entry.encounter.def.id, fallback);
    }
  }
  return fallback;
}

/**
 * The lane for entity slot `index`: the first {@link STORE_LANES} store holding
 * it (refined per creature or boss model), else its `Enemy` row's model lane, else
 * the unspecified lane. Allocates nothing.
 */
export function laneForEntity(
  stores: ReadonlyMap<string, unknown>,
  index: number,
  slots?: AbilitySlots | null,
): MeshKindId {
  for (let i = 0; i < STORE_LANES.length; i += 1) {
    const entry = STORE_LANES[i]!;
    if ((stores.get(entry.store) as HasRow | undefined)?.has?.(index) !== true) continue;
    if (entry.store === "Player") {
      return laneFrom(LANE_BY_CREATURE_ULTIMATE_ID, slots?.ultimate?.defId, entry.lane);
    }
    if (entry.store === "Boss") return bossLane(stores.get("Boss"), index, entry.lane);
    return entry.lane;
  }
  const code = (stores.get("Enemy") as EnemyArchetypeColumn | undefined)?.archetypeCodeAt?.(index);
  if (code === undefined) return UNKNOWN_LANE;
  // An elite rides in the same column as a composite code (`sim/combat/elite-codes`)
  // and is drawn with its own record's lane, not its base archetype's.
  const id = eliteDefForArchetypeCode(code)?.id ?? enemyDefForArchetypeCode(code)?.id;
  return laneFrom(LANE_BY_ENEMY_ID, id, UNKNOWN_LANE);
}
