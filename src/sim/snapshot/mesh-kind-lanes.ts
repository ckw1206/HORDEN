/**
 * `sim/snapshot/mesh-kind-lanes` — which `meshKind` lane each kind of published
 * entity carries (`02` §9.1 lane 5, `09` §3.1). The lane numbers are
 * `core/contracts`' {@link MESH_KIND}; this module owns only the mapping from the
 * sim's own kinds onto them, as data:
 *
 * - {@link LANE_BY_ENEMY_TIER} — an `Enemy` row's tier, a total `Record` over the
 *   closed `EnemyTier` union, so a new tier is a compile error here rather than a
 *   silent fall to the unspecified lane.
 * - {@link STORE_LANES} — kinds identified by the store that holds them, first
 *   match wins: the player's `Player` row and a boss's `Boss` row.
 * - {@link LANE_FOR_PROJECTILE} and {@link LANE_FOR_ORB} — the kinds that are not
 *   entity-table rows at all.
 *
 * An explicit `RenderReference` row still overrides all of this (the publisher
 * reads it first); nothing in `sim` reads a lane back, and none is hashed.
 */

import type { EnemyTier } from "@/core/content-enums";
import { MESH_KIND, type MeshKindId } from "@/core/contracts";
import { enemyDefForArchetypeCode } from "../spawn";

/** An `Enemy` row's tier → the lane it is drawn with. */
export const LANE_BY_ENEMY_TIER: Readonly<Record<EnemyTier, MeshKindId>> = {
  basic: MESH_KIND.ENEMY_BASIC,
  fast: MESH_KIND.ENEMY_BASIC,
  tank: MESH_KIND.ENEMY_BASIC,
  ranged: MESH_KIND.ENEMY_BASIC,
  explosive: MESH_KIND.ENEMY_BASIC,
  elite: MESH_KIND.ENEMY_ELITE,
  miniboss: MESH_KIND.BOSS,
  guardian: MESH_KIND.BOSS,
  finalboss: MESH_KIND.BOSS,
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

/** XP orbs live in the run's orb list, not the entity table (`R-9.2`). */
export const LANE_FOR_ORB: MeshKindId = MESH_KIND.XP_ORB;

interface HasRow {
  has?(index: number): boolean;
}

interface EnemyArchetypeColumn {
  archetypeCodeAt?(index: number): number | undefined;
}

/**
 * The lane for entity slot `index`: the first {@link STORE_LANES} store holding
 * it, else its `Enemy` row's tier lane, else the unspecified lane. Allocates
 * nothing.
 */
export function laneForEntity(stores: ReadonlyMap<string, unknown>, index: number): MeshKindId {
  for (let i = 0; i < STORE_LANES.length; i += 1) {
    const entry = STORE_LANES[i]!;
    if ((stores.get(entry.store) as HasRow | undefined)?.has?.(index) === true) return entry.lane;
  }
  const code = (stores.get("Enemy") as EnemyArchetypeColumn | undefined)?.archetypeCodeAt?.(index);
  if (code === undefined) return MESH_KIND.UNSPECIFIED_OR_PROJECTILE;
  const def = enemyDefForArchetypeCode(code);
  return def === undefined ? MESH_KIND.UNSPECIFIED_OR_PROJECTILE : LANE_BY_ENEMY_TIER[def.tier];
}
