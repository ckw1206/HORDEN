# 07b — Ashen Highlands

**Status:** authoritative for the second playable map; built.
**Owner layer(s):** L1 `content` (`src/content/maps/ashen_highlands`), L2 `sim` (map-neutral stage lookups), L4 `render` (palette, terrain materials, lighting), L5 `ui` (the map choice in Camp).
**Depends on:** `07-world-stages.md` (the world model this map reuses unchanged), `01-core-rules.md` (§26 is this document's rule section; every other number is cited by ID), `DECISIONS.md` D-500.
**Rule IDs owned:** none of its own numbers beyond `R-26.*`; `01-core-rules.md` owns them.

---

## 1. Scope

Ashen Highlands is a second map next to Verdant Wilds (init brief §11.2). It is a volcanic highland of ash plains, basalt spires and ember pits. It reuses the world model of `07` as it stands: three connected regions, the same region kinds (`R-1.5`), the same stage machine, portal and transition rules (`R-13.2`–`R-13.7`), and the same arena extents by region index (`R-2.3`). It adds data (three regions, a map record, hazard placements) and a way to choose it. It adds no system, no enemy, no boss and no numeric constant outside `R-26.*`.

**Verdant Wilds stays the default map** (`R-26.1`). A run that names no map plays Verdant Wilds exactly as before, and every Verdant replay hash is unchanged.

Names are original. The map name comes from init brief §11.2; the three region names and every obstacle, hazard and boss-arena name below are this project's own.

## 2. Map record

| Field | Value |
|---|---|
| `id` | `map_ashen_highlands` |
| display name | Ashen Highlands (zh-Hant 灰燼高地) |
| `regionOrder` | `region_ashen_foothills`, `region_ashen_caldera`, `region_cinder_throne` (`R-26.1`) |
| `startRegionId` | `region_ashen_foothills` |
| `bounds` | the largest region's extent (`R-2.3`) |
| `hazards` | the super-set of the three regions' placements (`R-26.3`) |

A region's `mapId` equals the map's `id`, and the validator holds every region and hazard to it (`11` §5.15, §5.13). Region ids are unique across maps, so a region id alone names its map; `src/content/maps/index.ts` is the one lookup that maps an id to its record.

## 3. Regions

All coordinates are metres on the origin-centred arena (`R-2.3`). Every platform top is at or below `MAX_ELEVATION_M` (`R-2.5`); every blocking obstacle is taller than `MAX_STEP_HEIGHT_M` and every step obstacle is not (`R-2.5`); the arena centre is kept clear of obstacles.

### 3.1 Region 1 — Cinderfall Foothills (`region_ashen_foothills`)

Kind `wave` (`R-1.5`), arena `ARENA_EXTENT_MAIN` (`R-2.3`), theme `ash`. An open ash plain. Two scree terraces, east and west, each with one ramp. Eight basalt boulders and four slag step-stones. Three ember pits (`lava`). The player starts at the centre; four corner spawn anchors and two edge anchors; one portal anchor in open ground in the north-west.

### 3.2 Region 2 — Caldera Rim (`region_ashen_caldera`)

Kind `wave_gate` (`R-1.5`), arena `ARENA_EXTENT_MAIN`, theme `basalt`. A ring of broken rim with three raised ledges (north, south, east), each with a ramp. Eight basalt spires and four step-stones. Four lava fissures. Its gate is the Guardian (§5). One portal anchor, which opens after the Guardian falls (`R-1.8`).

### 3.3 Region 3 — Cinder Throne (`region_cinder_throne`)

Kind `final_boss` (`R-1.5`), arena `ARENA_EXTENT_BOSS`, theme `cinder`. A flat-centred arena with a rim ledge north and south (two ramps), four corner pillars, four buttresses and four step-stones. Six obsidian spike clusters (`spikes`) ring the centre at the same lanes as the Verdant sanctum's, so the boss fight keeps the geometry the encounter was tuned on. No portal (`R-1.4`). The boss trigger is `BOSS_TRIGGER_RADIUS_M` from the player's start on the west rim (`R-13.6`).

## 4. Hazards

`R-26.3` fixes the placement by region: region 1 three `lava`, region 2 four `lava`, region 3 six `spikes`. Damage, interval and element are the `R-2.6` constants; a hazard here is a copy of the hazard model with its own id, name, map and footprint, so no number is restated. Ember pits and fissures are the Fire hazard; obsidian spikes are Physical.

## 5. Enemies and Guardians

**Enemy mix.** Only existing enemies spawn. The map does not add a weight table: each region draws from one of the `R-11.16` columns (`R-26.4`), which makes the map's early game as dense in tanks and bombers as Verdant's middle game, and its last two regions as heavy as Verdant's finale. `R-11.16`'s values do not change. Survival keeps its own column. Elites, rounds and events are unchanged.

**Guardians.** The map reuses the two existing encounters unchanged (`R-26.5`): region 2's gate runs `guardian_rootbeast` and region 3's runs `finalboss_rootheart`, with their phases, moves, summons, arena mechanics and rewards as `06` §11 gives them. No third boss exists (`06` §11 fixes two). Killing the final boss sets outcome `victory` (`R-13.6`). The boss names and models are therefore the Verdant ones; a map-specific Guardian would add a boss record and is a later decision.

**Survival.** Survival on this map plays in region 1's arena (`07` §10.6, `R-1.12`), with Survival's own weight column and boss cycle.

## 6. Palette and lighting

Presentation only: no sim state reads any of it.

| Region | Ground (dark / mid / light) | Terrain material |
|---|---|---|
| 1 `ash` | `ash_dark` / `ash_mid` / `ash_light`, grey-brown ash | `terrain.ashfield` |
| 2 `basalt` | `basalt_dark` / `basalt_mid` / `basalt_light`, blue-black stone | `terrain.basalt` |
| 3 `cinder` | `cinder_dark` / `cinder_mid` / `cinder_light`, smouldering red-black | `terrain.cinder` |

Obstacles use the shared `stone` token; platform and wall faces use the region's `*_dark` token. The map's `worldLighting` is a low, warm sun, a rust ambient colour and a close brown-grey fog; the run renderer applies the sky, fog and light colours of the map in play, and Verdant's values are the renderer's existing ones.

## 7. Choosing the map

Camp has a **Map** control before the mode choice (`08` §5.3); the route preview below it shows the selected map's regions. It defaults to Verdant Wilds. The choice reaches the run as `RunSetup.mapId`, then `RunConfig.mapId`; an absent value means Verdant Wilds (`R-26.1`). The render snapshot carries the region's `mapId` so the renderer builds the right region; it is optional and is not hashed.

**Save attribution.** A Classic victory on this map is recorded against the single stage id the save layer has, `map_verdant_wilds` (D-500); a per-map record needs a save-schema change.

## 8. Verification

- Layout integrity for all three regions: bounds, platform and obstacle classification, hazard counts and kinds, portal clearance, no obstacle on a spawn anchor, the player start, a portal anchor or a hazard (`R-2.3`–`R-2.5`, `R-13.4`, `R-26.2`, `R-26.3`).
- A seeded headless Classic run on Ashen Highlands reaches region 3's Guardian (`R-26.5`).
- Every pre-existing replay hash and fixture is byte-identical (`R-16.5`, `R-26.1`).

## 9. Traceability

| R-ID | Implemented in § | Owning module / file |
|---|---|---|
| `R-26.1` | §2, §7 | `content/maps/index.ts`, `content/maps/ashen_highlands/map.ts`, `sim/bootstrap.ts` |
| `R-26.2` | §3 | `content/maps/ashen_highlands/validate.ts` |
| `R-26.3` | §4 | `content/maps/ashen_highlands/hazards.ts` |
| `R-26.4` | §5 | `content/maps/ashen_highlands/region-*.ts` (`weightColumn`), `sim/systems/spawn-system.ts` |
| `R-26.5` | §5 | `sim/spawn/boss-invocation.ts` (unchanged, keyed by region kind) |
