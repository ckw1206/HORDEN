# 24 — Terrain maps: 240 m arenas, hills and water

Status: built (D-672). Plan: the next-phase maps plan (B1–B5). Rules touched: R-2.3 (arena extent), R-11.4 (flow field).

## What changed

- **Arena.** `ARENA_EXTENT_MAIN` is 240 m (was 140). Both maps' main regions (Verdant outer and deep, Ashen foothills and caldera) use it; the boss arena stays 90 m. The old authored content sits unchanged in the middle 140 m, so the calibrated play space is the same. The new outer band holds boulders, stone ridges and (Verdant) ponds, plus extra spawn anchors (`content/maps/*/ring.ts`).
- **Terrain.** One heightfield per map (`core/math/terrain`): a 121 × 121 grid, 2 m cells, one base-36 digit per point in 0.25 m steps, checked in as data (`terrain.ts`, baked by `node tools/gen-terrain.mjs`; the game never generates terrain at run time). Heights are zero in the middle 130 m and rise to about 3–5 m near the walls. Sampling is bilinear with `+ − × ÷` only (R-16.6). Ground height is `max(floorY + terrain, platforms and ramps)`, so it stays order independent. The sim is XZ based, so terrain changes presentation (entity and loot height), not collisions or the hash of a flat map. Every drawn body stands on it: a monster on the ground under it, the player and a boss at their own height plus the terrain's rise (D-711).
- **No cliffs from slope.** Slopes are capped (about 45°) by the generator; steep features are authored rocks and ridges, so Rapier and the player controller stay on the existing AABB world. Terrain is flat under every authored solid and pond (checked by test).
- **Water.** `RegionDef.water` rectangles at a fixed level. A deep pond is also a `pond_*` obstacle: it blocks movement but not sight or shots (the validator exempts the `pond_` prefix from the blocking-obstacle sight rule). Shallow margins are walkable and presentation only; the 0.8× wade speed of the plan is not built.
- **Flow field (R-11.4 amended).** `sim/ai/flow-field`: 2 m nav cells; a cell is blocked when its centre lies in a solid taller than a step grown by 1.2 m (D-694). A breadth-first distance map from the player is rebuilt on every tick that is a multiple of 15 (about 14 400 cell visits). Bosses read a second field grown by 3.2 m. Only a walker whose target is the field's goal follows it: a co-op enemy after another player, or one drawn to a summon, keeps local avoidance. An enemy that wants to close on a target at least 6 m away, and whose grid line to it is blocked, steers along the field toward the lowest-distance neighbour; so does a boss at least 30 m away. Everyone else keeps local avoidance and the boss feeler fan.
- **Render.** The floor plane's vertices follow the heightfield (same 4 m mesh and triangle budget as before, normals recomputed), water is one merged quad set (one draw call, vertex colours, shared toon material), nature props and ground telegraphs stand on the terrain.

## Rootheart Sanctum (D-675)

The 90 m boss arena has its own heightfield: a bowl, level to 30 m from the centre and rising to about 4 m toward the corners, flat under all authored geometry, the start and the rim anchors. Props are stood on the active region's ground on each region change.

## Pins moved

Golden, rich and lab tapes, the cross-platform Survival bot hashes, the stress-scene pin and the LOD worst-case figures were re-recorded on linux/amd64.

## Not built

Per-chunk terrain LOD and water foam, the wade speed of shallow water, a creek with bridges, and a hill-slope speed modifier. The Ashen map has no water.
