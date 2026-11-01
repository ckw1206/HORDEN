/**
 * `content/maps/verdant_wilds/colliders` — the **collider projection** `07` §3.2
 * fixes, as a function rather than a hand-written file. L1.
 *
 * **Why a function and not a checked-in JSON blob.** `07` §3.1 point 3 requires a
 * generated `<regionId>.colliders.json`, and `07` §3.2 requires a CI check that
 * *"`<regionId>.colliders.json` equals the AABB projection of `<regionId>.json`
 * … and fails the build on drift"*. If the generated file were authored
 * separately from the check, the check would be comparing two hand-maintained
 * copies — which is exactly the drift it exists to catch. Making the **same
 * function** produce the file and answer the check means drift is structurally
 * impossible rather than merely detected (`AGENTS.md` §1: one declaration site).
 *
 * `07` §3.2 states the projection exactly:
 *
 * > The sim's static set is exactly
 * > `elevation[].aabb ∪ obstacles[].aabb ∪ walls(bounds, wallHeightM)`
 *
 * so {@link buildColliderSet} is that union, in that order — elevation, then
 * obstacles, then the four boundary walls. The order is **fixed and documented**
 * rather than incidental: `R-16.4` forbids a gameplay-affecting result depending
 * on iteration order, and the wall list is emitted in a fixed compass order
 * (min-X, max-X, min-Z, max-Z) so two builds of the same region are byte-equal.
 *
 * **The walls.** `R-2.4` makes the arena edge a hard wall `ARENA_WALL_HEIGHT_M`
 * tall, and `07` §3.2 includes `walls(bounds, wallHeightM)` in the static set, so
 * each region contributes four thin wall AABBs at its own `bounds`. Their
 * thickness is the one number this module declares: a collision volume needs a
 * positive thickness for an AABB overlap test to be well-defined, `R-2.4` gives
 * no thickness (it describes a *plane*), and no site declares one. It is declared
 * once below with the reasoning, and reported to the coordinator as a
 * design-doc amendment candidate (`AGENTS.md` §8: smallest reversible option).
 */

import type { Aabb, ColliderEntry, ColliderSet, RegionDef, VerdantRegionId } from "./types";

/**
 * The thickness of an authored boundary wall, in metres.
 *
 * **This is the one number in this module with no rulebook site, and it is
 * flagged rather than hidden** (`AGENTS.md` §8: *"when the design is silent:
 * choose the smallest reversible option"*). `R-2.4` specifies the wall's *height*
 * (`ARENA_WALL_HEIGHT_M`) and says a unit intersecting a wall plane is pushed
 * back along the plane normal — it describes a plane with no thickness. An AABB,
 * however, needs a positive extent, and `07` §3.2 feeds these walls into the same
 * AABB list the sim queries.
 *
 * Smallest reversible choice: a thin slab (0.5 m) coincident with each boundary
 * plane. It is **reversible** because the value is used in exactly one place, no
 * record authors it, and widening or removing it changes no other file. It is
 * **not** a gameplay number: the player is clamped to `bounds` *inward* by
 * `R-2.4` regardless, so the wall slab's thickness never decides where a unit
 * stops — it only makes the volume representable.
 *
 * Reported as a design-doc amendment candidate for `07` §3.2.
 */
export const BOUNDARY_WALL_THICKNESS_M = 0.5;

/**
 * Build the `07` §3.2 projection for one region: every elevation AABB, every
 * obstacle AABB, then the four boundary walls.
 *
 * Pure and total — it reads only the region record, so it is callable from a test
 * with no world, no clock and no I/O.
 *
 * @param region the region whose static set is being projected.
 */
export function buildColliderSet(region: RegionDef): ColliderSet {
  const entries: ColliderEntry[] = [];

  // `07` §3.2 — `elevation[].aabb`, in authored order.
  for (const platform of region.elevation) {
    entries.push({ id: platform.id, source: "elevation", aabb: platform.aabb });
  }

  // `07` §3.2 — `obstacles[].aabb`, in authored order.
  for (const obstacle of region.obstacles) {
    entries.push({ id: obstacle.id, source: "obstacle", aabb: obstacle.aabb });
  }

  // `07` §3.2` — `walls(bounds, wallHeightM)`, four slabs in a fixed compass
  // order so the output is deterministic (`R-16.4`).
  const { bounds, wallHeightM } = region;
  const t = BOUNDARY_WALL_THICKNESS_M;
  const walls: Aabb[] = [
    // min-X wall: its inner face is the boundary plane itself.
    {
      minX: bounds.minX - t,
      maxX: bounds.minX,
      minY: 0,
      maxY: wallHeightM,
      minZ: bounds.minZ - t,
      maxZ: bounds.maxZ + t,
    },
    // max-X wall.
    {
      minX: bounds.maxX,
      maxX: bounds.maxX + t,
      minY: 0,
      maxY: wallHeightM,
      minZ: bounds.minZ - t,
      maxZ: bounds.maxZ + t,
    },
    // min-Z wall.
    {
      minX: bounds.minX - t,
      maxX: bounds.maxX + t,
      minY: 0,
      maxY: wallHeightM,
      minZ: bounds.minZ - t,
      maxZ: bounds.minZ,
    },
    // max-Z wall.
    {
      minX: bounds.minX - t,
      maxX: bounds.maxX + t,
      minY: 0,
      maxY: wallHeightM,
      minZ: bounds.maxZ,
      maxZ: bounds.maxZ + t,
    },
  ];
  const wallIds = ["wall_min_x", "wall_max_x", "wall_min_z", "wall_max_z"] as const;
  for (let i = 0; i < walls.length; i += 1) {
    entries.push({ id: wallIds[i]!, source: "wall", aabb: walls[i]! });
  }

  return { regionId: region.id, entries };
}

/**
 * `07` §3.2's CI check, as a function: does a loaded collider set equal the
 * projection of the region it claims to describe?
 *
 * Returns the list of differences — **empty means equal** — rather than a
 * boolean, so a failing check can name what drifted instead of only that
 * something did. This is the same "the diagnostic is the product" shape the
 * content validators use (`AGENTS.md` §4).
 *
 * It compares `id`, `source` and every one of the six AABB numbers, so a moved
 * obstacle, a re-sourced entry and a reordered list are three distinguishable
 * failures rather than one.
 *
 * @param region the region whose projection is the truth.
 * @param loaded the collider set read from `colliders/*.json`.
 */
export function colliderDrift(region: RegionDef, loaded: ColliderSet): string[] {
  const drift: string[] = [];
  const expected = buildColliderSet(region);

  if (loaded.regionId !== expected.regionId) {
    drift.push(
      `collider file declares regionId "${loaded.regionId}" but was checked against region "${expected.regionId}"`,
    );
  }

  if (loaded.entries.length !== expected.entries.length) {
    drift.push(
      `collider file has ${loaded.entries.length} entries; region "${region.id}" projects ${expected.entries.length} (elevation ${region.elevation.length} + obstacles ${region.obstacles.length} + walls 4)`,
    );
  }

  const n = Math.min(loaded.entries.length, expected.entries.length);
  for (let i = 0; i < n; i += 1) {
    const got = loaded.entries[i]!;
    const want = expected.entries[i]!;
    if (got.id !== want.id || got.source !== want.source) {
      drift.push(
        `entry[${i}] is "${got.id}" (source "${got.source}"); region "${region.id}" projects "${want.id}" (source "${want.source}") — the entry order or its owner has drifted`,
      );
      continue;
    }
    const axes: readonly (keyof Aabb)[] = ["minX", "maxX", "minY", "maxY", "minZ", "maxZ"];
    for (const axis of axes) {
      if (got.aabb[axis] !== want.aabb[axis]) {
        drift.push(
          `entry[${i}] "${got.id}".${axis} is ${got.aabb[axis]}; region "${region.id}" projects ${want.aabb[axis]} — edit the region JSON and re-run the generator (07 §3.4)`,
        );
      }
    }
  }

  return drift;
}

/**
 * `07` §3.2 — assert a collider set equals its region's projection, throwing a
 * named diagnostic listing every difference when it does not.
 */
export function assertColliderSetMatches(region: RegionDef, loaded: ColliderSet): void {
  const drift = colliderDrift(region, loaded);
  if (drift.length === 0) return;
  throw new Error(
    `content/maps/verdant_wilds: collider drift for region "${region.id}" (07 §3.2's CI check):\n  ${drift.join("\n  ")}`,
  );
}

/** The region id a collider set belongs to (`07` §3.1 point 3's file name). */
export function colliderFileName(regionId: VerdantRegionId): string {
  return `colliders/${regionId}.colliders.json`;
}
