/**
 * `sim/systems/ability-targets` — the hostile-unit query the area delivery
 * behaviours share (`R-2.10`, `R-2.11`, `R-5.13`).
 *
 * One broad-phase `queryRadius` over the world grid, filtered to live hostile
 * `Enemy` rows and returned **ascending by entity index** (`R-2.11`), each with
 * the capsule the narrow phase needs. The result is written into a caller-owned,
 * preallocated record list, so a cast allocates nothing (`AGENTS.md` §4).
 *
 * The grid is rebuilt at most once per tick per world ({@link ensureFreshGrid});
 * the area behaviours run after the movement and spawn rows, so they must not
 * read a grid built from last tick's positions.
 */

import { ARCHETYPE_STATS, ENEMY_DEFS } from "@/content/enemies";
import { idx, type EntityHandle } from "@/core/ecs";
import type { Sim } from "../bootstrap";
import { ENEMY_FACTION_HOSTILE, baseArchetypeCode } from "../combat";
import { createCandidateBuffer } from "../spatial";
import { rebuildSpatialHash } from "./collision-system";

/** One hostile unit found by {@link gatherHostiles}. */
export interface HostileHit {
  handle: EntityHandle;
  x: number;
  z: number;
  /** `R-11.2` capsule radius, metres. */
  radius: number;
}

/** `MAX_ENEMIES_ALIVE` bounds how many a query can return; the list is sized past it. */
const HIT_CAPACITY = 320;

/** A preallocated hit list; `count` is the number of valid entries. */
export interface HostileList {
  readonly items: HostileHit[];
  count: number;
}

export function createHostileList(): HostileList {
  const items: HostileHit[] = [];
  for (let i = 0; i < HIT_CAPACITY; i += 1) {
    items.push({ handle: 0 as EntityHandle, x: 0, z: 0, radius: 0 });
  }
  return { items, count: 0 };
}

const CAPSULE_RADII: readonly number[] = ENEMY_DEFS.map(
  (def) => ARCHETYPE_STATS.get(def.id)?.capsule.radius ?? def.stats.capsule.radius,
);

/** The widest capsule radius in the catalogue; widens the broad phase. */
export const WIDEST_HOSTILE_RADIUS_M: number = CAPSULE_RADII.reduce(
  (widest, r) => (r > widest ? r : widest),
  0,
);

/** The `Enemy` store reads this module needs (one column each, no row object). */
interface EnemyColumns {
  archetypeCodeAt(index: number): number | undefined;
  factionOf(index: number): number | undefined;
}

const probeBuffer = createCandidateBuffer();

const freshGridTick = new WeakMap<object, number>();

/** Rebuild the world grid unless it was already rebuilt this tick by this helper. */
export function ensureFreshGrid(sim: Sim): void {
  if (freshGridTick.get(sim.world) === sim.world.tick) return;
  rebuildSpatialHash(sim);
  freshGridTick.set(sim.world, sim.world.tick);
}

/**
 * Fill `out` with the hostile units whose centre lies within
 * `radius + WIDEST_HOSTILE_RADIUS_M` of `(x, z)`, ascending by entity index. The
 * caller applies its own narrow-phase shape test.
 */
export function gatherHostiles(
  sim: Sim,
  x: number,
  z: number,
  radius: number,
  out: HostileList,
): void {
  out.count = 0;
  const enemy = sim.world.stores.byName.get("Enemy") as EnemyColumns | undefined;
  if (enemy === undefined) return;
  ensureFreshGrid(sim);
  sim.world.spatialHash.queryRadius(x, z, radius + WIDEST_HOSTILE_RADIUS_M, probeBuffer);
  const entries = probeBuffer.entries;
  for (let i = 0; i < probeBuffer.length && out.count < HIT_CAPACITY; i += 1) {
    const entry = entries[i]!;
    const index = idx(entry.handle);
    const code = enemy.archetypeCodeAt(index);
    if (code === undefined) continue;
    if (enemy.factionOf(index) !== ENEMY_FACTION_HOSTILE) continue;
    const hit = out.items[out.count]!;
    hit.handle = entry.handle;
    hit.x = entry.x;
    hit.z = entry.z;
    hit.radius = CAPSULE_RADII[baseArchetypeCode(code)] ?? 0;
    out.count += 1;
  }
}
