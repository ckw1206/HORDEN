/**
 * `content/hazards/spike-cluster` — the six `spikes` hazard records `R-13.8`
 * places in `region_rootheart_sanctum` (`07` §6.6, §7.3). L1.
 *
 * **The values are `07` §6.6's, not invented.** That section fixes the count, the
 * size and the arrangement:
 * - *"6 clusters"* — six records, asserted by the catalogue check.
 * - *"each a 6×6 m AABB"* — every cluster below is exactly 6×6 m.
 * - *"ringing the arena centre and leaving lanes to the boss"* — the six centres
 *   sit on a 24 m radius ring at 60° spacing, which leaves six evenly-spaced
 *   approach lanes. `07` §7.3 also requires the *arena centre flat*, so the ring
 *   is placed clear of the middle and clear of the rim ledges.
 *
 * The ring is **evenly spaced by construction rather than by eye**: the centres
 * are the six 60°-spaced points of a circle of radius 24 m, stated below as
 * authored coordinates so the record reads as data and the arrangement is
 * checkable. A test asserts the spacing and the lane count, so a careless edit
 * fails a test rather than a review.
 *
 * **Damage numbers are imported, never re-typed** (`AGENTS.md` §1): `tickDamage`
 * and `tickIntervalS` come from `./constants`, which cites `R-2.6`.
 */

import { HAZARD_SPIKE_TICK_DAMAGE, HAZARD_SPIKE_TICK_INTERVAL_S } from "./constants";
import type { HazardBounds, HazardDef } from "./types";

/** The map every hazard in this module is authored for (`11` §5.13's `mapId`). */
const MAP_ID = "map_verdant_wilds";

/**
 * `07` §6.1's presentation block for a persistent spike cluster.
 *
 * A spike cluster is **always on** (`07` §6.2), so `windupS` is `0`. The pulse is
 * faster than lava's because the cluster is a Physical trap the player should read
 * as *active*, not as terrain — a presentation judgement, and the field is
 * marked presentation-only.
 */
function spikeTelegraph(index: number) {
  return {
    decalColorHex: "#7c2d12",
    pulsePeriodS: 1.0,
    windupS: 0,
    vfxId: `vfx_spike_cluster_${index}`,
    audioCueId: "amb_spike_rasp",
  } as const;
}

/** Build one spike cluster from its authored 6×6 m AABB. */
function spikeCluster(
  id: string,
  displayName: string,
  bounds: HazardBounds,
  index: number,
): HazardDef {
  return {
    id,
    displayName,
    mapId: MAP_ID,
    kind: "spikes",
    aabb: bounds,
    // `R-2.6` — imported, never re-typed.
    tickDamage: HAZARD_SPIKE_TICK_DAMAGE,
    tickIntervalS: HAZARD_SPIKE_TICK_INTERVAL_S,
    // `R-2.6` — spikes are the Physical hazard.
    element: "Physical",
    // `07` §6.3 — a hazard tick applies to both factions.
    appliesTo: "both",
    telegraph: spikeTelegraph(index),
  };
}

/**
 * The six spike clusters, in authored order.
 *
 * Each AABB is 0.5 m tall, the same shallow floor-level volume the lava patches
 * use, so the "standing in it" test of `07` §6.3 is identical for both hazards
 * and no hazard depends on a unit's height.
 *
 * The centres are the 60°-spaced points of a radius-24 m ring about the boss
 * arena's origin (`ARENA_CENTER_M`), rounded to three decimals:
 * `(20.785, 12)`, `(0, 24)`, `(-20.785, 12)`, `(-20.785, -12)`, `(0, -24)`,
 * `(20.785, -12)`.
 */
export const spikeCluster1: HazardDef = spikeCluster(
  "hazard_spike_cluster_1",
  "Spike Cluster (ring 1)",
  { minX: 17.785, maxX: 23.785, minY: 0.0, maxY: 0.5, minZ: 9.0, maxZ: 15.0 },
  1,
);

export const spikeCluster2: HazardDef = spikeCluster(
  "hazard_spike_cluster_2",
  "Spike Cluster (ring 2)",
  { minX: -3.0, maxX: 3.0, minY: 0.0, maxY: 0.5, minZ: 21.0, maxZ: 27.0 },
  2,
);

export const spikeCluster3: HazardDef = spikeCluster(
  "hazard_spike_cluster_3",
  "Spike Cluster (ring 3)",
  { minX: -23.785, maxX: -17.785, minY: 0.0, maxY: 0.5, minZ: 9.0, maxZ: 15.0 },
  3,
);

export const spikeCluster4: HazardDef = spikeCluster(
  "hazard_spike_cluster_4",
  "Spike Cluster (ring 4)",
  { minX: -23.785, maxX: -17.785, minY: 0.0, maxY: 0.5, minZ: -15.0, maxZ: -9.0 },
  4,
);

export const spikeCluster5: HazardDef = spikeCluster(
  "hazard_spike_cluster_5",
  "Spike Cluster (ring 5)",
  { minX: -3.0, maxX: 3.0, minY: 0.0, maxY: 0.5, minZ: -27.0, maxZ: -21.0 },
  5,
);

export const spikeCluster6: HazardDef = spikeCluster(
  "hazard_spike_cluster_6",
  "Spike Cluster (ring 6)",
  { minX: 17.785, maxX: 23.785, minY: 0.0, maxY: 0.5, minZ: -15.0, maxZ: -9.0 },
  6,
);

/**
 * `R-13.8`'s six spike clusters, in authored order.
 *
 * Order is **declaration order and not a gameplay order** — see
 * `LAVA_PATCHES` for the same note. The catalogue validator counts this array
 * against `R-13.8`'s six.
 */
export const SPIKE_CLUSTERS: readonly HazardDef[] = [
  spikeCluster1,
  spikeCluster2,
  spikeCluster3,
  spikeCluster4,
  spikeCluster5,
  spikeCluster6,
];
