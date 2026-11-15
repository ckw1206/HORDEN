/**
 * `content/hazards/lava-patch` — the five `lava` hazard records `R-13.8` places in
 * `region_verdant_deep` (`07` §6.6, §7.2). L1.
 *
 * **Why five records and not one parameterised hazard.** `07` §3.4's
 * extend-a-region recipe makes a region's hazard set *pure data*, and `R-13.8`
 * requires that *"no region-specific hazard logic exists in systems"*. The five
 * patches differ only in their authored AABB, so authoring them as one file with
 * five records keeps the near-identical shape in one place while giving each
 * patch its own id — which is what `11` §5.13's *Must resolve* clause needs, since
 * a `RegionDef.hazardIds` member is an id.
 *
 * **The values are `07` §6.6's, not invented.** That section fixes the count, the
 * size bracket and the placement constraint:
 * - *"5 irregular patches"* — five records, asserted by the catalogue check.
 * - *"each a 8×8 m to 14×14 m AABB"* — every patch below is within the bracket;
 *   the validator holds the bracket, and the sizes deliberately vary inside it
 *   (`07` calls them *irregular*).
 * - *"off the direct path between `playerStart` and `portalAnchors`"* — measured:
 *   every patch's nearest edge is 5 m from the `playerStart → portalAnchor`
 *   segment, more than the portal activation radius plus the player capsule radius, so walking straight to the portal never crosses lava. The check is
 *   asserted in `tests/unit/content/hazards/hazards.test.ts`.
 *
 * **Damage numbers are imported, never re-typed** (`AGENTS.md` §1): `tickDamage`
 * and `tickIntervalS` come from `./constants`, which cites `R-2.6`.
 */

import { HAZARD_LAVA_TICK_DAMAGE, HAZARD_LAVA_TICK_INTERVAL_S } from "./constants";
import type { HazardBounds, HazardDef } from "./types";

/** The map every hazard in this module is authored for (`11` §5.13's `mapId`). */
const MAP_ID = "map_verdant_wilds";

/**
 * `07` §6.1's presentation block for a persistent lava patch.
 *
 * A lava patch is **always on** (`07` §6.2), so `windupS` is `0` — the field's
 * own doc comment says *"MVP: 0 for persistent hazards"* and the validator holds
 * it there. The rest of the block is presentation-only (`07` §2.3) and names the
 * palette and cues region 2 authors for its Fire hazard.
 */
function lavaTelegraph(index: number) {
  return {
    decalColorHex: "#c2410c",
    // A slow, calm pulse: lava is persistent, not a warning. Its cadence is a
    // presentation value (the field is marked "the hazard's own visual cadence"),
    // so it is not a rulebook number and is not converted to ticks.
    pulsePeriodS: 2.0,
    windupS: 0,
    vfxId: `vfx_lava_patch_${index}`,
    audioCueId: "amb_lava_bubble",
  } as const;
}

/** Build one lava patch from its authored AABB. */
function lavaPatch(
  id: string,
  displayName: string,
  bounds: HazardBounds,
  index: number,
): HazardDef {
  return {
    id,
    displayName,
    mapId: MAP_ID,
    kind: "lava",
    aabb: bounds,
    // `R-2.6` — imported, never re-typed.
    tickDamage: HAZARD_LAVA_TICK_DAMAGE,
    tickIntervalS: HAZARD_LAVA_TICK_INTERVAL_S,
    // `R-2.6` — lava is the Fire hazard.
    element: "Fire",
    // `07` §6.3 — a hazard tick applies to both factions.
    appliesTo: "both",
    telegraph: lavaTelegraph(index),
  };
}

/**
 * The five lava patches, in authored order.
 *
 * Each AABB is 0.5 m tall (`minY 0`, `maxY 0.5`), which is the volume a unit's
 * capsule enters when it stands in the patch: `R-2.7`'s capsule is 1.7 m tall
 * with its bottom on the ground, so a shallow box at floor level is exactly the
 * "standing in it" test `07` §6.3 describes. The box is *not* zero-height — a
 * degenerate AABB can never be intersected and the validator rejects one.
 */
export const lavaPatch1: HazardDef = lavaPatch(
  "hazard_lava_patch_1",
  "Lava Patch (north-east scree)",
  { minX: 32.0, maxX: 44.0, minY: 0.0, maxY: 0.5, minZ: -36.0, maxZ: -24.0 },
  1,
);

export const lavaPatch2: HazardDef = lavaPatch(
  "hazard_lava_patch_2",
  "Lava Patch (north-west shelf)",
  { minX: -35.0, maxX: -25.0, minY: 0.0, maxY: 0.5, minZ: 31.0, maxZ: 45.0 },
  2,
);

export const lavaPatch3: HazardDef = lavaPatch(
  "hazard_lava_patch_3",
  "Lava Patch (north wall seep)",
  { minX: 23.0, maxX: 37.0, minY: 0.0, maxY: 0.5, minZ: 38.0, maxZ: 46.0 },
  3,
);

export const lavaPatch4: HazardDef = lavaPatch(
  "hazard_lava_patch_4",
  "Lava Patch (west outcrop)",
  { minX: -48.0, maxX: -40.0, minY: 0.0, maxY: 0.5, minZ: 20.0, maxZ: 32.0 },
  4,
);

export const lavaPatch5: HazardDef = lavaPatch(
  "hazard_lava_patch_5",
  "Lava Patch (east basin)",
  { minX: 46.0, maxX: 58.0, minY: 0.0, maxY: 0.5, minZ: 5.0, maxZ: 15.0 },
  5,
);

/**
 * `R-13.8`'s five lava patches, in authored order.
 *
 * Order is **declaration order and not a gameplay order** — nothing selects a
 * hazard by walking this list; a region names the ids it places, and a system
 * reads a record by id. The catalogue validator counts this array against
 * `R-13.8`'s five.
 */
export const LAVA_PATCHES: readonly HazardDef[] = [
  lavaPatch1,
  lavaPatch2,
  lavaPatch3,
  lavaPatch4,
  lavaPatch5,
];
