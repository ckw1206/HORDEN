/**
 * `sim/systems/ability-zones` — the persistent area runtime behind `aoe_burst`
 * waves, `aura` and `ground_zone` (`04` §4.1, `R-5.12`, `R-5.13`; `03` §8).
 *
 * One fixed-capacity pool of zone records per world, preallocated at first use and
 * walked in ascending slot index (`R-2.11`). A zone **re-applies on a cadence**:
 * each due tick it takes one damage instance per intersecting hostile unit,
 * ascending by entity index, and the same unit may be hit on every tick by design
 * (`R-5.13`; no pierce, no at-most-once hit set).
 *
 * - `aoe_burst`: a fixed centre, `multiHitTicks` waves spaced by
 *   `multiHitIntervalS` (`R-5.12`); wave 0 lands on the cast tick.
 * - `aura`: a centre that follows the player for `areaDurationS`; a re-cast while
 *   the same ability's aura is live refreshes it rather than stacking a second one.
 * - `ground_zone`: a fixed centre for `areaDurationS`, ticking every
 *   `areaTickIntervalS`; the first tick lands on the cast tick.
 *
 * Damage goes through {@link enqueuePlayerHit}, so the player pool, flat adds,
 * crit and the event buff apply. An ability whose level-scaled `baseDamage` is `0`
 * (a pure status carrier) applies its statuses directly instead of dealing the
 * `R-6.7` minimum damage. Pool exhaustion drops the spawn and counts it (`R-18.17`).
 *
 * The pool has no store row, so `sim/hash/zone-fold` folds it into the `R-16.5`
 * hash directly: a live zone is state a future tick depends on (its next wave,
 * its expiry, its centre).
 */

import type { AbilityDef } from "@/content/abilities";
import type { EntityHandle } from "@/core/ecs";
import type { AbilityDefId } from "@/core/ids";
import { createAbilityStats, type AbilityStats } from "../abilities/stats";
import type { Sim } from "../bootstrap";
import { createDamageInstance } from "../combat";
import { POOL_CAPACITIES } from "../ecs/pools";
import type { DamageInstance } from "../combat";
import { applyAbilityStatuses } from "../abilities/status-application";
import { createAreaFire } from "../abilities/behaviors/area";
import { strikeSector } from "../abilities/behaviors/sector-strike";
import { spawnSummons } from "../abilities/summon-spawn";
import { enqueuePlayerHit } from "./ability-damage";
import { createHostileList, gatherHostiles, type HostileList } from "./ability-targets";
import { statusApplicationContext } from "./damage-system";

/** `R-5.13` zone cadence, in the units the pool stores. */
export interface ZoneSpawn {
  /** The cast origin or ground point, metres. */
  x: number;
  z: number;
  /** Whether the centre tracks the player each tick (`aura`). */
  follow: boolean;
  /** Ticks the zone lives; `-1` when it ends after `hits` waves instead. */
  durationTicks: number;
  /** Waves to deliver; `-1` when the zone lives by `durationTicks`. */
  hits: number;
  /** Ticks between waves. */
  intervalTicks: number;
  /** Re-cast of the same ability refreshes the live zone instead of adding one. */
  refresh: boolean;
  /** Ticks after the cast before the first wave; `0` or absent lands it on the cast tick. */
  startDelayTicks?: number;
  /** A sector zone: the unit aim its waves sweep about (`R-21.11` `thornstorm_flurry`). */
  aimX?: number;
  aimZ?: number;
  /** A pending summon spawn (`R-5.20`): the one wave places the guardians instead of damaging. */
  summon?: boolean;
  /** The ground height a pending summon is placed at. */
  y?: number;
}

export interface ZoneRecord {
  live: boolean;
  def: AbilityDef | null;
  readonly stats: AbilityStats;
  owner: EntityHandle | null;
  follow: boolean;
  x: number;
  z: number;
  intervalTicks: number;
  nextTickAt: number;
  expiresAtTick: number;
  hitsRemaining: number;
  /** True for a sector zone: each wave is a `melee_arc` sweep about `(aimX, aimZ)`. */
  sector: boolean;
  aimX: number;
  aimZ: number;
  /** True for a pending summon spawn: its due wave places the guardians (`R-5.20`). */
  summon: boolean;
  y: number;
}

/** The per-world zone pool. */
export class AbilityZoneStore {
  readonly records: ZoneRecord[] = [];
  readonly hostiles: HostileList = createHostileList();
  private dropped = 0;
  private live = 0;

  constructor(capacity: number = POOL_CAPACITIES.zone) {
    for (let i = 0; i < capacity; i += 1) {
      this.records.push({
        live: false,
        def: null,
        stats: createAbilityStats(),
        owner: null,
        follow: false,
        x: 0,
        z: 0,
        intervalTicks: 1,
        nextTickAt: 0,
        expiresAtTick: -1,
        hitsRemaining: -1,
        sector: false,
        aimX: 0,
        aimZ: 0,
        summon: false,
        y: 0,
      });
    }
  }

  get capacity(): number {
    return this.records.length;
  }

  /** Zones currently live. */
  get liveCount(): number {
    return this.live;
  }

  /** `R-18.17`: spawns dropped at capacity. */
  get droppedSpawnCount(): number {
    return this.dropped;
  }

  /** Take the lowest free slot, or `null` (counting the drop). */
  acquire(): ZoneRecord | null {
    for (let i = 0; i < this.records.length; i += 1) {
      const record = this.records[i]!;
      if (!record.live) {
        record.live = true;
        this.live += 1;
        return record;
      }
    }
    this.dropped += 1;
    return null;
  }

  /** The live zone of `defId` held by `owner`, or `null`. */
  findLive(defId: string): ZoneRecord | null {
    for (let i = 0; i < this.records.length; i += 1) {
      const record = this.records[i]!;
      if (record.live && record.def !== null && record.def.id === defId) return record;
    }
    return null;
  }

  release(record: ZoneRecord): void {
    record.live = false;
    record.def = null;
    record.owner = null;
    this.live -= 1;
  }
}

const storeByWorld = new WeakMap<object, AbilityZoneStore>();

/** The zone pool for `world`, or `undefined` before the first zone; never creates one. */
export function peekAbilityZones(world: object): AbilityZoneStore | undefined {
  return storeByWorld.get(world);
}

/** The zone pool for `sim`'s world, created on first use. */
export function abilityZonesFor(sim: Sim): AbilityZoneStore {
  let store = storeByWorld.get(sim.world);
  if (store === undefined) {
    store = new AbilityZoneStore();
    storeByWorld.set(sim.world, store);
  }
  return store;
}

/**
 * Start a zone for `def` at its level-scaled `stats`. A `refresh` spawn that finds
 * the ability's zone already live re-arms that zone's expiry and keeps its cadence.
 */
export function spawnAbilityZone(
  sim: Sim,
  def: AbilityDef,
  stats: AbilityStats,
  owner: EntityHandle | null,
  spec: ZoneSpawn,
): boolean {
  const store = abilityZonesFor(sim);
  const now = sim.world.tick;
  if (spec.refresh) {
    const existing = store.findLive(def.id);
    if (existing !== null) {
      existing.expiresAtTick = now + spec.durationTicks;
      copyStats(stats, existing.stats);
      return true;
    }
  }
  const record = store.acquire();
  if (record === null) return false;
  record.def = def;
  copyStats(stats, record.stats);
  record.owner = owner;
  record.follow = spec.follow;
  record.x = spec.x;
  record.z = spec.z;
  record.intervalTicks = spec.intervalTicks < 1 ? 1 : spec.intervalTicks;
  record.nextTickAt = now + (spec.startDelayTicks ?? 0);
  record.expiresAtTick = spec.durationTicks < 0 ? -1 : now + spec.durationTicks;
  record.hitsRemaining = spec.hits;
  record.summon = spec.summon === true;
  record.y = spec.y ?? 0;
  record.sector = spec.aimX !== undefined && !record.summon;
  record.aimX = spec.aimX ?? 0;
  record.aimZ = spec.aimZ ?? 0;
  return true;
}

function copyStats(from: AbilityStats, to: AbilityStats): void {
  to.baseDamage = from.baseDamage;
  to.range = from.range;
  to.radiusM = from.radiusM;
  to.angleDeg = from.angleDeg;
  to.areaDurationS = from.areaDurationS;
  to.projectileCount = from.projectileCount;
  to.piercing = from.piercing;
  to.multiHitTicks = from.multiHitTicks;
  to.critChanceBonus = from.critChanceBonus;
  to.knockback = from.knockback;
  to.chainCount = from.chainCount;
  to.chainRangeM = from.chainRangeM;
  to.bounceCount = from.bounceCount;
  to.lineCount = from.lineCount;
}

/** Reused instance for a status-only application (never enqueued). */
const statusCarrier: DamageInstance = createDamageInstance();

/**
 * Apply `def`'s statuses to `target` with no damage (`R-8.x`): the `R-5.14` step-3
 * roll, in ascending target order, from `STREAM_COMBAT`.
 */
export function applyStatusesOnly(
  sim: Sim,
  def: AbilityDef,
  owner: EntityHandle | null,
  target: EntityHandle,
): void {
  statusCarrier.sourceHandle = owner;
  statusCarrier.targetHandle = target;
  statusCarrier.abilityId = def.id as AbilityDefId;
  statusCarrier.element = def.element;
  statusCarrier.tick = sim.world.tick;
  statusCarrier.finalDamage = 0;
  applyAbilityStatuses(statusCarrier, statusApplicationContext(sim));
}

/** The fire record a sector wave sweeps with; refilled per wave. */
const sectorFire = createAreaFire();

/** Deliver one wave to every hostile whose capsule meets the zone circle. */
function deliverWave(sim: Sim, store: AbilityZoneStore, zone: ZoneRecord): void {
  const def = zone.def!;
  if (zone.summon) {
    // R-5.20: a caster gone before the due tick cancels the spawn.
    if (zone.owner !== null && sim.world.handles.isAlive(zone.owner)) {
      spawnSummons(sim, def, zone.owner, zone.x, zone.y, zone.z, zone.aimX, zone.aimZ);
    }
    return;
  }
  if (zone.sector) {
    // A `melee_arc` sweep about the recorded aim, with its knockback and stun roll.
    sectorFire.ownerHandle = zone.owner;
    sectorFire.originX = zone.x;
    sectorFire.originZ = zone.z;
    sectorFire.aimX = zone.aimX;
    sectorFire.aimZ = zone.aimZ;
    strikeSector(sim, def, sectorFire, zone.stats, zone.stats.range);
    return;
  }
  const list = store.hostiles;
  const radius = zone.stats.radiusM;
  // D-651: a burst's lingering flames (an `aoe_burst` zone with no wave count) burn for damage only;
  // the burst already rolled the statuses, so the ticks do not re-roll them.
  const lingering = def.deliveryKind === "aoe_burst" && zone.hitsRemaining < 0;
  gatherHostiles(sim, zone.x, zone.z, radius, list);
  for (let i = 0; i < list.count; i += 1) {
    const hit = list.items[i]!;
    const dx = hit.x - zone.x;
    const dz = hit.z - zone.z;
    const reach = radius + hit.radius;
    if (dx * dx + dz * dz > reach * reach) continue;
    if (zone.stats.baseDamage > 0) {
      enqueuePlayerHit(
        sim,
        def,
        zone.owner,
        hit.handle,
        zone.stats.baseDamage,
        zone.stats.critChanceBonus,
        lingering,
      );
    } else {
      applyStatusesOnly(sim, def, zone.owner, hit.handle);
    }
  }
}

/**
 * Advance every live zone one tick: expire, follow the player, and deliver the due
 * wave (`R-5.13`). Called by `AbilitySystem` after the tick's casts, so a zone
 * created this tick delivers its first wave this tick.
 */
export function tickAbilityZones(sim: Sim): void {
  const store = storeByWorld.get(sim.world);
  if (store === undefined || store.liveCount === 0) return;
  const now = sim.world.tick;
  const run = sim.world.progression;
  for (let i = 0; i < store.records.length; i += 1) {
    const zone = store.records[i]!;
    if (!zone.live) continue;
    if (zone.expiresAtTick >= 0 && now >= zone.expiresAtTick) {
      store.release(zone);
      continue;
    }
    if (zone.follow) {
      zone.x = run.playerX;
      zone.z = run.playerZ;
    }
    if (zone.nextTickAt > now) continue;
    deliverWave(sim, store, zone);
    zone.nextTickAt += zone.intervalTicks;
    if (zone.hitsRemaining > 0) {
      zone.hitsRemaining -= 1;
      if (zone.hitsRemaining === 0) store.release(zone);
    }
  }
}
