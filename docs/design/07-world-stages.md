# 07 — World and Stages

**Status:** authoritative for the world layer; MVP-complete.
**Physics:** Rapier is **not adopted** (`DECISIONS.md` D-90): the player capsule is a custom kinematic controller (`R-2.9`'s amendment); no physics engine is installed.
**Owner layer(s):** L1 `content` (map/region/hazard/obstacle definitions are data) + L2 `sim` (`StageSystem`, ground query, hazard ticks, portal logic).
**Depends on:** `DESIGN-CHARTER.md` (binding), `01-core-rules.md` (authoritative numbers, cited by ID), `docs/horden_spec_and_development_plan_init.md` v1.1 (§11 world, §20.1 MVP scope).
**Rule IDs owned:** none. `01-core-rules.md` owns every number; this document **implements** `R-1.*` (run structure and modes), `R-2.*` (world model and units), `R-13.*` (regions, progression, portals), and the world-facing parts of `R-3.*` (player kinematics against terrain), `R-11.*` (spawn placement and elevation), and `R-12.8` (boss arena mechanics). Every number used here is cited to its owning rule and never restated as a new definition.

---

## 1. Purpose and MVP scope

This document is the single source of truth for **the world**: the one map, its three connected encounter regions, how the map is authored, what the terrain and obstacles do to gameplay, what hazards exist and where, how a region ends and the next begins, and the state machine that drives a run's spatial progression.

### 1.1 MVP scope statement

The MVP builds **ONE polished map containing THREE connected encounter regions** (`R-1.4`, init brief §11.2, §20.1). Concretely:

- One map asset, `map_verdant_wilds`, played in Classic mode as three regions in a fixed order (`R-13.1`).
- One shared arena footprint (`ARENA_EXTENT_MAIN`, `R-2.3`) rebuilt per region with a different obstacle/hazard set, plus one smaller boss arena (`ARENA_EXTENT_BOSS`, `R-2.3`) for the final region.
- Survival mode (`R-1.12`) reuses `map_verdant_wilds` region 1's arena as a single endless arena (§7.4).

**The other regions named in the init brief are NOT designed here.** `Frozen Expanse`, `Voidlands`, and `Celestial Realm` (init brief §11.2) are the long-term plan. `Ashen Highlands` has since been built as a second map (`07b-ashen-highlands.md`, `R-26.*`, D-500). The others appear only as placeholder rows in §1.2 so their names are reserved and nobody builds them during the MVP. No arena, hazard, enemy, or lighting design for them exists in this document.

### 1.2 Region table (Verdant Wilds and Ashen Highlands built; the rest long-term plan — do not build)

| Brief region | Status | Owning doc when built | MVP footprint here |
|---|---|---|---|
| Verdant Wilds | **MVP**, `map_verdant_wilds` | this document | full design (§8) |
| Ashen Highlands | **built**, `map_ashen_highlands` | `07b-ashen-highlands.md` | full design there; Verdant stays the default (`R-26.1`) |
| Frozen Expanse | post-MVP | future `07c-frozen-expanse.md` | placeholder row only |
| Voidlands | post-MVP | future `07d-voidlands.md` | placeholder row only |
| Celestial Realm | post-MVP | future `07e-celestial-realm.md` | placeholder row only |

The map name `Verdant Wilds` is taken from init brief §11.2. The three **region** names are original in-map names chosen for the MVP (the outer reaches, the deeper grove, and the sanctum) and match the region IDs fixed by `R-13.1`; they are not the brief's region names and introduce no franchise-derived terms.

### 1.3 What "the world" owns versus what it does not

This document owns: map/region definition shape, arena construction and authoring, elevation and ground query, obstacles and collision, environmental hazards, the three MVP regions' composition, the stage state machine, portal mechanics, the between-region transition, and difficulty stepping. It does **not** own enemy stats or spawn budgets (`06-enemies-bosses.md`), ability/upgrade content (`04-abilities-upgrades.md`), or JSON schema and validation (`11-content-schemas.md`) — see §13.

---

## 2. Map and region data model

Definitions live in L1 `content` (data records validated per `11-content-schemas.md`). The sim reads the fields marked **gameplay-authoritative**; the render layer reads the fields marked **presentation-only**. This split is deliberate: a presentation-only field can change without invalidating a replay hash, and a gameplay-authoritative field is folded into the deterministic world (`R-16.5`).

### 2.1 Map definition

```ts
interface MapDef {
  id: string;                    // "map_verdant_wilds"
  displayName: string;           // presentation-only
  nameZhHant?: string;           // presentation-only (11 §4 (11.4.9))
  regionOrder: RegionId[];       // gameplay-authoritative ordering (R-13.1)
  regions: ReadonlyMap<RegionId, RegionDef>; // keyed lookup, order-independent (R-16.4)
  bounds: Bounds;                // the whole map's AABB
  startRegionId: RegionId;       // region 1 for Classic (R-13.1)
  hazards: HazardDef[];          // every hazard the regions draw from
  navGridCellM: number;          // static grid resolution (§3.3)
  worldLighting: LightingDef;    // presentation-only default
  ambientAudioCueId: string;     // presentation-only
}

type RegionId = "region_verdant_outer"
              | "region_verdant_deep"
              | "region_rootheart_sanctum";
```

`regionOrder` is the Classic run order and is the only field of `MapDef` the sim reads for progression. The shipped shape is `MapDef` in `content/maps/verdant_wilds/types.ts`; the record is `MAP_DEF` in `content/maps/verdant_wilds/map.ts`.

### 2.2 Region definition

```ts
interface RegionDef {
  id: RegionId;
  displayName: string;                     // presentation-only (Deferred item 9)
  nameZhHant?: string;                     // presentation-only
  mapId: string;                           // the owning map
  regionIndex: 1 | 2 | 3;                 // gameplay-authoritative (R-11.5 region term, R-9.1 XP mult)
  kind: "wave" | "wave_gate" | "final_boss"; // gameplay-authoritative (R-1.5)
  theme: string;                           // presentation-only tag ("forest","grove","sanctum")

  // --- gameplay-authoritative geometry ---
  bounds: Bounds;                          // {minX,maxX,minZ,maxZ} metres (R-2.4)
  floorY: number;                          // always 0 in MVP (R-2.5)
  wallHeightM: number;                     // >0; blocks egress (R-2.4)
  elevation: PlatformDef[];                // walkable tops + ramps (R-2.5)
  obstacles: ObstacleDef[];                // blocking volumes (R-2.5)
  hazards: HazardDef[];                    // (R-2.6)
  encounterVolumes: Volume[];              // named trigger/keep-in volumes
  spawnAnchors: Vec3[];                    // anchor spawns (R-11.15)
  portalAnchors: Vec3[];                   // exactly one for wave regions (R-13.4)
  playerStart: Vec3;                       // placed on entry (R-13.5)
  bossArena?: BossArenaDef;                // final_boss kind only (R-12.8, R-13.6)

  // --- presentation-only ---
  musicCueId: string;
  ambienceCueId: string;
  portalFxId: string;
}
```

The shipped shape is `RegionDef` in `content/maps/verdant_wilds/types.ts`. The record carries no `decoration[]`, `interactives[]`, `lighting`, `hazardVfxIds` or `cameraBiases`: props are scattered by a position hash (`09` §10.9) that `content/maps/props` also reads for the colliders of the big ones (§5.6), lights the scene from its own config, and draws hazards from the `hazards[]` AABBs. Nothing reads `musicCueId`, `ambienceCueId` or `portalFxId` yet; audio is out of scope (`DECISIONS.md` D-32).

### 2.3 Field-by-field authority split

| Field | Authority | Sim reads it for | Render reads it for |
|---|---|---|---|
| `bounds` | gameplay | wall clamp, arena clamp (`R-2.4`) | ground mesh extent, skybox |
| `floorY` | gameplay | ground height at default plane (`R-2.5`) | ground plane placement |
| `wallHeightM` | gameplay | wall collision proxy height (`R-2.4`) | boundary wall mesh |
| `elevation[]` | gameplay | `sampleGroundHeight`, ground snap, step-up (`R-2.5`) | platform meshes |
| `obstacles[]` | gameplay | collision AABBs, LoS, projectile block (`R-2.7`, `R-5.7`, `R-5.11`) | obstacle meshes |
| `hazards[]` | gameplay | hazard AABB overlap + tick damage (`R-2.6`) | hazard decals, telegraph VFX |
| `encounterVolumes` | gameplay | nothing: authored and validated, no sim consumer (the `R-13.6` gate is a radius test on `playerStart`) | nothing |
| `spawnAnchors` | gameplay | anchor spawn positions (`R-11.15`) | nothing (debug overlay only) |
| `portalAnchors` | gameplay | portal spawn position (`R-13.4`) | portal glow placement |
| `playerStart` | gameplay | player placement on entry (`R-13.5`) | camera initial framing |
| `bossArena` | gameplay | trigger radius (`R-13.6`); `hazardSpawners` is declared and empty (§2.4) | nothing |
| `musicCueId` / `ambienceCueId` | presentation | nothing | nothing: audio is out of scope (D-32) |
| `portalFxId` | presentation | nothing | nothing: the portal model is a procedural recipe (`16` §12) |

The MVP has no interactive objects and no record field for them; any future interactive that mutates run state must be a gameplay-authoritative field that cites a rule (see Deferred item 7).

### 2.4 Shared types

```ts
interface Bounds { minX: number; maxX: number; minZ: number; maxZ: number; } // metres
type Vec3 = { x: number; y: number; z: number };

interface PlatformDef {
  id: string;
  aabb: Bounds & { minY: number; maxY: number };  // walkable top at maxY (R-2.5)
  isRamp: boolean;                                 // true => walkable slope, not a jump target
  riseAxis?: "+x" | "-x" | "+z" | "-z";             // required on a ramp, absent on a flat platform (R-2.5): the ramp is at minY on the opposite edge and at maxY on this one (DECISIONS.md D-133)
  enemyReachable: boolean;                         // see §5.4
}

interface ObstacleDef {
  id: string;
  aabb: Bounds & { minY: number; maxY: number };   // vertical AABB (R-2.7)
  blocksLineOfSight: boolean;                      // (R-5.7)
  blocksProjectiles: boolean;                      // (R-5.11)
  blocksMovement: boolean;                         // (R-2.4, R-11.8)
}

interface Volume {
  id: string;
  aabb: Bounds & { minY: number; maxY: number };
  role: "bossTrigger" | "keepIn" | "safeSpawnBuffer" | "objectiveMarker";
}

interface LightingDef {
  sunDir: Vec3; sunColorHex: string; ambientColorHex: string;
  fogColorHex: string; fogNearM: number; fogFarM: number;
  exposure: number;
}

interface BossArenaDef {
  triggerRadiusM: number;     // cites BOSS_TRIGGER_RADIUS_M (R-13.6)
  arenaCenter: Vec3;
  hazardSpawners: HazardSpawnerDef[]; // declared, empty in the MVP: both bosses place their mechanics relative to themselves (06)
  addsAllowed: boolean;       // (R-12.8)
}

```

All distances are in metres, all durations in seconds, per charter §2.1. Content never stores ticks (`R-1.1`) — `secondsToTicks()` is applied at load.

---

## 3. Arena construction and authoring

### 3.1 Authoring decision

**Decision: a typed data record per region is the gameplay-authoritative source; the collision proxy is derived from that record, never from a mesh; render draws the region from the same boxes (models are procedural, `DECISIONS.md` D-31).**

Rejected alternatives:

| Option | Why rejected |
|---|---|
| Scene file (a `.tsx`/code scene graph) | Scene graphs are `render`/L4; sim cannot read them without violating charter §2.3. Not deterministic. |
| GLB with an accompanying collider GLB | Duplicate source of truth (visual mesh + collider mesh can drift); no named fields for authority split; collider meshes are non-deterministic tessellations. |
| GLB as the single source (collision from mesh triangles) | Triangle-accurate collision is slow and non-deterministic across drivers; the rulebook's collision model is AABB + capsule only (`R-2.7`), not mesh. |

So each region has:

1. `content/maps/verdant_wilds/region-*.ts` — bounds, elevation, obstacles, hazards, volumes, anchors, player start, boss arena, and string IDs for the presentation hooks. **Gameplay-authoritative.**
2. The collider set — **derived, not hand-authored**: `buildColliderSet` (`content/maps/verdant_wilds/colliders.ts`) projects the record into the exact AABB list the sim loads, at load (see §3.2). No collider file is written.
3. The visuals — `render/world` draws one box per collider entry plus the hazard patches (`render/world/create-world.ts`); props are scattered by `render/scene/props.ts`. There is no region GLB. **Presentation-only.**

The region record is the only thing a designer edits, and no visual can change gameplay without editing it.

### 3.2 Collision-proxy derivation

- The sim's static set is exactly `elevation[].aabb ∪ obstacles[].aabb ∪ walls(bounds, wallHeightM)` (`R-2.4`, `R-2.7`). No collider data originates in a mesh.
- `buildColliderSet` is the projection; `colliderDrift` and `assertColliderSetMatches` (`colliders.ts`) compare a loaded set against it, and `tests/unit/content/maps/colliders.test.ts` pins its content and order. Changing an obstacle means editing the region record.
- A second CI check asserts every obstacle AABB lies within `bounds` and every walkable platform top is `≤ MAX_ELEVATION_M` (`R-2.5`), and every ramp slope is within the walkable slope limit (§5.3).
- The player controller (`R-2.9`, `DECISIONS.md` D-90) sweeps the capsule against the same colliders for the static environment; the custom broad phase (below) uses the same AABB list for enemies, projectiles, and LoS.

### 3.3 Static-obstacle broad phase

`R-2.10` mandates a uniform grid for dynamic entities. Static geometry is immutable, so this document fixes a **second, static grid**: the region's obstacle + platform AABBs are bucketed once at region load into a grid of the same cell size (`SPATIAL_HASH_CELL_M`, `R-2.10`). Queries that need "what static geometry is near `(x,z)`" — enemy steering avoidance (`R-11.8`), projectile world-hit (`R-5.11`), LoS rays (`R-5.7`), spawn rejection (`R-11.15`) — read the static grid; they never scan the whole obstacle list. The shared XZ slide mover (`06` §4.3, §4.4) is the one admitted exception: resolving a move against the full static set once per move — the pattern the boss already ships — is a candidate resolution, not a near-point query, and its cost is guarded by `06` §4.3's measured-cost rule. The dynamic spatial hash (`R-2.10`) is unchanged and still holds enemies, projectiles, pickups, and portals.

### 3.4 Extend-a-region recipe

Region records are TypeScript data records under `content/maps/<map>/` (§3.1), and `buildColliderSet` derives the collider projection of §3.2 from that record at load. To add or change a region's content, the following change; nothing else may:

| Step | File(s) that change | Notes |
|---|---|---|
| 1 | `content/maps/verdant_wilds/<region-file>.ts` | the only authored gameplay edit: geometry, anchors, hazard references |
| 2 | the region's row in `REGION_ENTRIES` (`content/maps/verdant_wilds/map.ts`) | only when adding a region; this table is the one registration point, and the record list, the load-time sources and the `MapDef.regions` lookup derive from it |
| 3 | the region id in `VerdantRegionId` and `VERDANT_REGION_ORDER` | only when adding a region, and only after `R-1.4` and `R-13.1` move (§Deferred item 10) |
| 4 | the region's row in `REGION_LOOKS` (`render/world/config.ts`) | presentation-only palette |
| 5 | the composition row in `tests/unit/content/maps/regions.test.ts` and §4.5/§5.6 here | authoring counts |

Every region in `REGION_ENTRIES` is checked with no per-region test code: the load-time validator (`R-2.3`, `R-2.4`, `R-2.5`, `R-13.1`, `R-13.4`, `R-13.8`), the layout-integrity suite (placed points clear of blockers, every placed point reachable by the player on foot with platform and ramp sides as walls, one connected enemy floor at the widest walking capsule, every raised platform met by a ramp, no obstacle on a ramp) and the collider projection. A new chokepoint or ramp gets a case in the enemy-reach suite (§7.2.1).

**Files that must NOT change when extending a region:** any file under `src/sim/**` or `src/render/**`. There is no region-specific branch anywhere. `R-13.8` requires hazard placement to be pure data ("no region-specific hazard logic exists in systems"), and this recipe enforces it. A region that cannot be expressed by editing its record is a schema gap to fix in `11-content-schemas.md`, not a code change.

---

## 4. Elevation, ground and traversal

### 4.1 Ground height representation

The region's walkable surface at `(x,z)` is the maximum `maxY` among all `elevation[]` AABBs whose XZ footprint contains `(x,z)` and whose `maxY ≤ MAX_ELEVATION_M` (`R-2.5`); default `floorY = 0` where no platform covers. This is exposed to the sim as a pure function:

```ts
// L2 sim, deterministic, no allocation
function sampleGroundHeight(region: RegionStatic, x: number, z: number): number;
```

- Platforms are axis-aligned boxes with a flat top (`R-2.5`). Ramps are platforms whose walkable face is a slope between a low edge and a high edge; both are represented as AABBs plus an `isRamp` flag, and the slope is resolved by linear interpolation across the ramp's footprint.
- Only `MAX_ELEVATION_M` (`R-2.5`) of vertical range exists; nothing is flyable and no surface exceeds it.

### 4.2 Player ground detection

The kinematic player controller owns the player capsule and ground detection (`R-2.9`, `DECISIONS.md` D-90). A unit is grounded when its capsule bottom is within `GROUND_SNAP_TOLERANCE_M` of a surface top and it is moving downward or stationary (`R-2.5`). Gravity, jump, and the step-up rule are the rulebook's and are not redefined here:

- Auto-step over obstacles of height ≤ `MAX_STEP_HEIGHT_M` (`R-2.5`).
- Jump arc is `R-3.6`–`R-3.7`; the apex of `JUMP_APEX_HEIGHT_M` (`R-3.6`) is the design constraint on how tall a step-up "wall" must be to force a jump: any blocking obstacle taller than `JUMP_APEX_HEIGHT_M + MAX_STEP_HEIGHT_M` cannot be crossed at all (used to gate boss arenas).
- Dash is horizontal and preserves vertical velocity (`R-3.8`); dash does not grant elevation change, so no elevation puzzle may require a dash to cross a vertical gap. An airborne dash glides at its held vertical velocity (`R-3.17`).
- The top of every obstacle is standable by a player who lands on it (`R-2.13`); enemies, which do not jump, are never supported by one (§4.1's `sampleGroundHeight` ignores obstacles).

### 4.3 Fall-off and safety

Surfaces have no edges the player can be trapped under: platforms are convex boxes with no overhangs (an authoring constraint enforced by the generator — a platform `minY` may not be below another platform's `maxY` at the same `(x,z)` unless the lower one is not walkable). Falling off a platform simply returns the player to `floorY`; falling damage does not exist in the MVP (no rule grants it).

### 4.4 Enemy traversal and the no-cheese rule

Enemies do not jump (`R-11.8` gives steering + local avoidance only; no airborne behavior module exists). Enemies traverse elevation by walking up ramps: their movement uses the same `sampleGroundHeight` query and their capsule rides the surface top. Their movement collides with the region's obstacles only; a platform or ramp face never blocks an enemy, so an enemy that meets one climbs onto its top rather than being walled off (`06` §4.4, `DECISIONS.md` D-451). The simulated height stays on the floor; the render snapshot publishes each enemy at `sampleGroundHeight` under it, so a walker on a platform or ramp is drawn on it (`DECISIONS.md` D-526).

**MVP rule: every walkable surface in the MVP is enemy-reachable.** The authoring constraint is that any platform whose top is higher than the adjacent ground by more than `MAX_STEP_HEIGHT_M` (`R-2.5`) must be connected to the ground by at least one `isRamp` platform whose slope is within the walkable limit (§5.3). There are therefore no enemy-unreachable surfaces in the three MVP regions — the player cannot cheese the spawn director by standing somewhere enemies cannot follow.

The `PlatformDef.enemyReachable` flag exists so a future region can declare an exception, with this rule attached: if a surface is flagged `enemyReachable = false`, then (a) no `spawnAnchor` and no ring-spawn candidate may resolve onto or adjacent to it in a way that fails placement (`R-11.15`, `R-18.3`); (b) while the player is on such a surface, the spawn director biases `ranged_spitter` and `explosive_bloom` (the two archetypes that can threaten without full traversal); and (c) a surface may remain `enemyReachable = false` for at most `PLAYER_ONLY_SURFACE_MAX_DWELL_S = 20.0` s of continuous player occupancy before the bias applies. `PLAYER_ONLY_SURFACE_MAX_DWELL_S` is a world-layer default introduced here because the rulebook has no equivalent; it is a `[DEFAULT — see §Deferred item 1]`. In the MVP it is never exercised because the flag is never false.

### 4.5 Elevation budget per region

| Region | Walkable platforms | Max platform top (`y`) | Ramps | Notes |
|---|---|---|---|---|
| `region_verdant_outer` | 3 | 3.0 m | 3 | gentle terrain variation only |
| `region_verdant_deep` | 4 | 4.5 m | 4 | platform overlooks around lava fields |
| `region_rootheart_sanctum` | 2 | 3.0 m | 2 | boss arena kept flat-centred, rim ledges only |

All values are `≤ MAX_ELEVATION_M` (`R-2.5`).

---

## 5. Obstacles and collision

### 5.1 Obstacle kinds

Every static gameplay volume is one of three kinds (`R-2.5`), expressed by `ObstacleDef` / `PlatformDef`:

| Kind | Rule basis | Movement | Walkable top | Blocks LoS | Blocks projectiles |
|---|---|---|---|---|---|
| `blocking` obstacle | `R-2.5` "no walkable top" | blocks if height > `MAX_STEP_HEIGHT_M` | no for enemies and `sampleGroundHeight`; **the player may stand on it after a jump** (`R-2.13`) | yes (default) | yes (default) |
| `step` obstacle | `R-2.5` height ≤ `MAX_STEP_HEIGHT_M` | auto-stepped, does not block | no | optional | optional |
| `platform` | `R-2.5` "flat top at a defined y" | blocks sides, top is walkable | yes | no (LoS passes at capsule height under/over) | no |

Flags for LoS and projectile blocking are per-obstacle (`blocksLineOfSight`, `blocksProjectiles`) so a designer can make a rock block movement but a thin fence block LoS only, etc. Defaults are `true` for both on `blocking` obstacles and `false` on `step` and `platform` obstacles.

### 5.2 Sim representation versus render representation

| Aspect | Sim (L2) | Render (L4) |
|---|---|---|
| Shape | vertical AABB (`R-2.7`) | one box per collider entry (`render/world/boxes.ts`) |
| Source | the region's TypeScript record (`content/maps/verdant_wilds/region-*.ts`) → `buildColliderSet` at load | the same `buildColliderSet` entries |
| Broad phase | static grid (§3.3) | frustum culling by three.js |
| LoS test | ray vs AABB, capsule-centre endpoints (`R-5.7`) | none |
| Player interaction | the kinematic controller's swept colliders (`R-2.9`) | none |
| Enemy interaction | steering avoidance probe (`R-11.8`) | none |

The sim never reads a mesh; the render layer never writes an AABB.

### 5.3 Movement collision and steering

- Player: the kinematic controller (`R-2.9`) resolves the capsule against static colliders with a per-axis sweep; penetration is pushed out along the surface normal with velocity sliding (`R-3.10`). Walls clamp position per `R-2.4`.
- Enemies: custom collision (`R-2.9`). The steering model (`R-11.8`) samples a forward probe of `AVOID_PROBE_M` against `LAYER_WORLD`; the probe queries the static grid (§3.3). If blocked, a tangential component toward the freer side is added. Walkable ramps have a slope limit of `MAX_WALKABLE_SLOPE_DEG = 40°` `[DEFAULT — see §Deferred item 2]`; the generator rejects ramps steeper than this so enemies and the player can both ascend them without special logic.
- Enemy-vs-enemy separation (`R-11.8`) is unaffected by obstacles; only the world probe is.

### 5.4 Line of sight

`R-5.7` requires a ray from ability origin to the candidate capsule-centre unobstructed by `LAYER_WORLD`. Obstacles with `blocksLineOfSight = true` are the LoS blockers; `platform` obstacles do not block LoS (a thin slab between two units does not, by design, break LoS). LoS is evaluated only at fire time (`R-5.7`) — a projectile in flight is not re-validated, so cover is a firing-line decision, not a shield. `sim/world` ships a plain `SolidSet` segment query as the world module's own service over that static set (§3.2); it is deliberately thinner than this rule — pure geometry over the collision volumes, blind to the per-obstacle flags and platform see-through of §5.1 — and it is not the `R-5.7` LoS service: `R-5.7` reaches the world through the `hasLineOfSight` predicate of the targeting contract (`sim/combat/targeting.ts`), which the targeting adapter (`sim/systems/targeting-system.ts`) answers with `segmentBlocksLineOfSight` (`sim/world/static.ts`, `R-5.18`): a grid query over the region's static volumes that honours each volume's `blocksLineOfSight`, takes the ray at the caster's capsule centre and never counts a platform or a ramp. The `LAYER_WORLD` geometry that predicate consults stays owned by `sim/world` (§4, §5). No ability record sets `requireLineOfSight` yet, so the answer is not consulted in a run.

### 5.5 Projectiles

`R-5.11`: a projectile that hits `LAYER_WORLD` despawns. In world terms, a projectile despawns on the first obstacle with `blocksProjectiles = true` whose AABB contains the sphere probe of `PROJECTILE_PROBE_RADIUS_M` (`R-2.7`). The shipped step also resolves the arena boundary (a projectile whose position leaves `bounds` despawns as a world hit, `R-2.4`) and sweeps the probe over each tick's move against the region's obstacles, prop colliders included, through the static grid (`sim/world/static`, `segmentHitsProjectileBlocker`), so a fast shot cannot pass a thin wall (`DECISIONS.md` D-526, owner decision "walls block shots"). AoE (`R-5.13`) is origin-centred and ignores obstacles as blockers (an explosion behind a rock still catches a unit whose capsule intersects the sphere); this is intentional and consistent with the rulebook, which applies obstacle blocking to projectiles, not to AoE shape overlap.

### 5.6 Obstacle budget per region

| Region | `blocking` obstacles | `step` obstacles | Decoration props (render only) |
|---|---|---|---|
| `region_verdant_outer` | 14 | 8 | ~120 instanced |
| `region_verdant_deep` | 26 | 10 | ~150 instanced |
| `region_rootheart_sanctum` | 8 | 4 | ~70 instanced |

Big props are obstacles; the rest are decoration (`DECISIONS.md` D-526). The maps' own sets are imported models (`23` §11, `R-27.8`), placed by one position hash (`content/maps/props`, `placeProp`) that the renderer draws from and the sim reads: every tree and large rock that survives the filter below becomes one generated `ObstacleDef` (`prop_<kind>_<n>`, blocking movement, sight and shots) in each region whose bounds contain it, appended after the authored obstacles by `loadRegion`/`requireRegion`. A prop is dropped (and so not drawn) when its footprint, grown by `PROP_AUTHORED_CLEAR_M`, touches an authored obstacle, platform, ramp or hazard of any region of the map, when it comes within `PROP_WALL_CLEAR_M` of any region's arena wall, or when it lies within `PROP_POINT_CLEAR_M` of any region's player start, spawn anchor or portal anchor; the filter is per map, so one mesh set serves every region. The collider is the base footprint (a trunk, a rock's base) at the instance's scale, and the model's height. The generated obstacles are in the sim's solid set for the player, enemies, bosses, the director's placement surface and line of sight, and are not in the table above. The decoration kinds (ground cover, flowers, bushes, logs, stumps, stones) are render only and never a collider: `decorPropInstances` places them on their own hash streams over `PROP_DECOR_SPREAD_M`, in patches for the clumped kinds, and drops any that touch an authored solid, platform or hazard of any region by `PROP_DECOR_CLEAR_M`, a start or portal anchor by `PROP_DECOR_POINT_CLEAR_M`, or a surviving big prop; render draws exactly the survivors (`DECISIONS.md` D-554). The big props scatter over `PROP_SOLID_SPREAD_M`, just past the arena wall, so most candidates can stand inside an arena. Both sets are checked at load (`validateSolidProps`, `validateDecorProps`; a violation names `content/maps/props.ts`, the prop and `R-27.8`), and `tests/unit/content/maps/prop-routes.test.ts` flood-fills each region at the largest boss's radius to prove no prop cuts a route, a spawn anchor or a portal. Where the table says "Decoration props", read the decoration kinds only (the count of drawn props is what `decorPropInstances` keeps, at most `PROP_DECOR_INSTANCES_MAX` per map). Counts are authoring guidance for arena readability (init brief §1.3 pillar 2), not rules; the generator enforces only the bounds/elevation constraints of §3.2.

---

## 6. Environmental hazards

### 6.1 Hazard definition shape

`R-2.6` fixes the MVP hazards: `lava` (Fire) and `spikes` (Physical), each with a per-tick damage and tick interval. `07` extends the *shape* with presentation and targeting fields only; the damage numbers stay in `R-2.6`.

```ts
interface HazardDef {
  id: string;
  kind: "lava" | "spikes";        // MVP kinds (R-2.6)
  aabb: Bounds & { minY: number; maxY: number };
  tickDamage: number;             // cites HAZARD_*_TICK_DAMAGE (R-2.6)
  tickIntervalS: number;          // cites HAZARD_*_TICK_INTERVAL_S (R-2.6)
  element: Element;               // "Fire" | "Physical" (R-2.6)
  appliesTo: "player" | "enemy" | "both";  // MVP: "both"
  movementEffect?: MovementEffectDef;      // MVP: absent (no movement hazard in MVP)
  telegraph: {
    decalColorHex: string;        // presentation-only
    pulsePeriodS: number;         // presentation-only; the hazard's own visual cadence
    windupS: number;              // MVP: 0 for persistent hazards; >0 for boss hazards
    vfxId: string;                // presentation-only
    audioCueId: string;           // presentation-only
  };
}
```

### 6.2 Hazard kinds the MVP ships

| Kind | Element | Tick damage | Tick interval | Persistent? | Movement effect |
|---|---|---|---|---|---|
| `lava` | Fire | `HAZARD_LAVA_TICK_DAMAGE` (`R-2.6`) | `HAZARD_LAVA_TICK_INTERVAL_S` (`R-2.6`) | yes (always on) | none in MVP |
| `spikes` | Physical | `HAZARD_SPIKE_TICK_DAMAGE` (`R-2.6`) | `HAZARD_SPIKE_TICK_INTERVAL_S` (`R-2.6`) | yes (always on) | none in MVP |

Both MVP hazards are persistent ground zones with no windup: a unit standing in the AABB takes a tick every interval. Boss-created hazards (`slamZone`, `R-12.8`) are the only MVP hazards with a non-zero `telegraph.windupS`; those are owned by `06-enemies-bosses.md`/`R-12.8` and placed relative to the boss (§2.4). No hazard saps movement in the MVP because no rule grants one (`R-2.6` lists damage only); the `movementEffect` field is reserved and unused (Deferred).

### 6.3 Application to player and enemies

A hazard tick applies to **every damageable unit whose capsule intersects the hazard AABB**, on both factions (`appliesTo: "both"`). Contact is evaluated by the hazard system each tick against the dynamic spatial hash (`R-2.10`) for units in the hazard's cells.

### 6.4 Damage pipeline requirement (no parallel path)

**Hazard damage uses the rulebook's damage pipeline; there is no separate hazard-damage path.** Per `R-2.6`, a hazard tick has no attacker, so it **skips** attacker additive and multiplicative pools (`R-6.1` steps 1–2) and the crit roll (step 3) — crit never rolls on hazard ticks (`R-6.3` explicitly excludes hazard ticks), and it is never an attacker-pool consumer. It enters the pipeline at defender mitigation: steps 4 (DR, `R-6.4`), 5 (elemental resistance, `R-6.5`), 6 (shield absorb — hazard ticks do **not** bypass shields, `R-7.3`), 7 (apply), 8 (`DamageDealt` event), 9 (death). `MIN_DAMAGE` (`R-6.7`) applies. The instance carries the hazard's `element` and a `sourceHandle` of the hazard entity so `DamageDealt` (`R-6.12`) is well-formed for UI/audio.

The one hazard-damage exception already in the rulebook: Damage-over-Time **bypasses** shields (`R-7.3`) — that is status-effect DoT (`R-8`), not a hazard, and 07 does not touch it.

### 6.5 Tick cadence and determinism

Each hazard entity carries a tick timer initialised at load; the interval is `secondsToTicks(tickIntervalS)` (`R-1.1`). Hazard ticks advance only while the session is in a state where `DamageSystem`/`StatusEffectSystem` tick (`R-14.3`); they are frozen in `PAUSED`, `LEVEL_UP`, and `REGION_TRANSITION`, and in `BOSS_INTRO` hazard ticks are frozen with the rest of the damage system. Tick ordering within a hazard follows ascending entity index (`R-2.11`), and hazard ticks draw no RNG (no crit), so hazard damage is fully deterministic (`R-6.10`). A hazard tick is negligible to the state hash because it consumes no stream.

### 6.6 Region-to-hazard mapping (MVP)

Per `R-13.8`:

| Region | Hazard set | Placement | Element |
|---|---|---|---|
| `region_verdant_outer` | **none** | — | — |
| `region_verdant_deep` | `lava` patches | 5 irregular patches, each an AABB with sides of 8–14 m, off the direct path between `playerStart` and `portalAnchors` | Fire |
| `region_rootheart_sanctum` | `spikes` clusters | 6 clusters, each a 6×6 m AABB, ringing the arena centre and leaving lanes to the boss | Physical |

Placement is pure data (`R-13.8`); no system contains a region check.

---

## 7. Region composition (the three MVP regions)

Theme, arena, hazard mix, enemy mix, waves, gate, portal and reward for each region. Enemy **stats and spawn budgets** are `06-enemies-bosses.md`; the enemy **mix weights** cited here are `R-11.16` and the wave/budget rules are `R-1.6`/`R-1.7`/`R-11.17`.

### 7.1 Region 1 — `region_verdant_outer` ("the outer reaches")

| Property | Value | Rule |
|---|---|---|
| Theme | forest / natural, open daylight | init brief §11.2 |
| Kind | `wave` (no gate) | `R-1.5` |
| Arena | `ARENA_EXTENT_MAIN`, `floorY = 0` | `R-2.3`, `R-2.5` |
| Elevation | 3 platforms, max top 3.0 m, 3 ramps | §4.5 |
| Obstacles | 14 blocking, 8 step | §5.6 |
| Hazards | none | `R-13.8` |
| Waves | 5 × `WAVE_DURATION_S`; wave 5 is the elite wave | `R-1.6`, `R-1.7` |
| Budget scaling | `waveSpawnMult` for waves 1–4 and the elite wave 5; region term at region index 1 | `R-11.17`, `R-11.5` |
| Enemy mix | basic 40 / fast 25 / tank 15 / ranged 15 / explosive 5 | `R-11.16` |
| Gate | none — region completes on wave 5 completion | `R-1.8` |
| Portal anchor | 1 anchor, `≥ PORTAL_MIN_ENEMY_CLEAR_M` from every spawn anchor | `R-13.4` |
| Reward | forced level-up + `ESSENCE_REGION_CLEAR` Essence | `R-1.10`, `R-13.7` |
| Music / ambience | `music_verdant_outer`, `amb_wilds_day` (presentation) | — |

The four corner spawn anchors stand at (±46, ±46), outside the corner rocks `rock_outer_01`–`rock_outer_04` (`R-11.15`); the rest of the layout is unchanged (§7.2.1).

Purpose in the run: teach the loop on flat, hazard-free ground with the gentlest mix so movement and auto-combat are legible (init brief §1.3 pillar 1).

### 7.2 Region 2 — `region_verdant_deep` ("the deeper grove")

| Property | Value | Rule |
|---|---|---|
| Theme | forest / natural, denser canopy, dimmer | init brief §11.2 |
| Kind | `wave_gate` | `R-1.5` |
| Arena | `ARENA_EXTENT_MAIN` | `R-2.3` |
| Elevation | 4 platforms, max top 4.5 m, 4 ramps | §4.5 |
| Obstacles | 26 blocking, 10 step (eight of the blocking are the root ring, §7.2.1) | §5.6 |
| Hazards | 5 `lava` patches (Fire), sides 8–14 m | `R-13.8`, §6.6 |
| Waves | 5 × `WAVE_DURATION_S`; wave 5 is the elite wave | `R-1.6`, `R-1.7` |
| Budget scaling | region term at region index 2; wave 5 at the elite `waveSpawnMult` | `R-11.5`, `R-11.17` |
| Enemy mix | basic 30 / fast 25 / tank 20 / ranged 15 / explosive 10 | `R-11.16` |
| Gate | **`guardian_rootbeast`** — defeated to open the portal | `R-1.8`, `R-12` |
| Portal anchor | 1 anchor; portal spawns on Guardian death | `R-13.4`, `R-1.9` |
| Reward | forced level-up + `ESSENCE_REGION_CLEAR` + Guardian Essence tier | `R-1.10`, `R-9.1` |
| Music / ambience | `music_verdant_deep`, `amb_grove` (presentation) | — |

The Guardian encounter (`guardian_rootbeast`) triggers on wave-5 completion; its arena mechanic is `slamZone` (`R-12.8`), owned by the boss and placed relative to it (`06`); region 2 carries no `bossArena`. Killing it opens the gate (`R-1.8`).

#### 7.2.1 The root ring

One feature gives region 2 chokepoints:

- **The root ring.** Eight short walls round `playerStart`, two per side, each 6 m long and too tall to jump (§4.2: taller than `JUMP_APEX_HEIGHT_M + MAX_STEP_HEIGHT_M`). The eight gaps between them, the start clearing's only ways in, sit on the axes and on the diagonals. Those are the straight lanes a boss walks. A boss sweeps and slides (`R-12.14` (5)) and steers by the feeler fan of `R-12.15`: it probes ahead, walks the first clear ray, and when every ray is blocked it walks along the face toward the side it committed to, so a wall longer than any probe is walked round to its end. Each gap is wider than the largest boss capsule (the boss records' `capsule`, `R-2.7`), and no solid stands on an axis or a diagonal inside the ring; for that reason `ruin_deep_18` sits off the north axis. On those eight lanes a boss reaches `playerStart` from every spawn anchor (the boss case of the enemy-reach suite). A boss that meets a wall between itself and the player walks round it (`DECISIONS.md` D-504); a concave pocket whose both sides dead-end can still stall it, as there is no pathfinding (`R-11.4`). The walls are straight, never L-shaped, so the ring has no concave pocket for an enemy's local steering to wedge in.
- **The portal in open ground.** The portal anchor stands at (−20, 32), north-west of the root ring, clear of every platform's side and 5 m or more from every lava patch's edge along the straight walk from `playerStart` (§6.6). A portal directly behind a platform, seen from where the Guardian dies, is a pocket a straight-line walker pins in against the platform's side (`R-2.5`, `R-3.10`). Its x lies off every root-ring wall, so a walker coming up the x = −20 line never meets a wall square-on. The spot was chosen against the three seed-pinned gates that walk to it: the Classic play bot reaches region 3 through it, the campaign tape of the boss-run gate activates it, and the rich replay's hold leg survives on it. All three are sensitive to the anchor: of the open-ground spots on a 4 m grid swept against the rich and Classic gates, few passed both, and the boss-run tape rejected one of those.

Region 1 keeps its authored geometry; only its four corner spawn anchors moved, from (±40, ±40) to (±46, ±46), because the old points sat inside the corner rocks `rock_outer_01`–`rock_outer_04` (`R-11.15`). It teaches the loop (§7.1) and is the Survival arena (§7.4), and its seed-pinned play gates are sensitive to any new solid on its floor. For the same reason region 2's platforms keep their heights: a taller platform or a longer ramp makes a wider uncrossable side (the player controller treats a ramp's side as a wall, `R-2.5`), and the Classic gate's straight-line play bot pins against it on its way to the portal.

Every layout rule here is held by test, not by review: placed points clear of blockers, the whole floor one connected area at the widest walking capsule, every raised platform met by a ramp's high edge, no obstacle on a ramp (`tests/unit/content/maps/layout-integrity.test.ts`), and a chaser reaching the player round the ring walls and up a ramp, plus every boss walking from every spawn anchor into the clearing (`tests/unit/ai/enemy-layout-reach.test.ts`).

### 7.3 Region 3 — `region_rootheart_sanctum` (final boss)

| Property | Value | Rule |
|---|---|---|
| Theme | forest / sanctum, interior, low key light | init brief §11.2 |
| Kind | `final_boss` (no waves) | `R-1.5` |
| Arena | `ARENA_EXTENT_BOSS` | `R-2.3` |
| Elevation | 2 rim platforms, max top 3.0 m, 2 ramps; arena centre flat | §4.5 |
| Obstacles | 8 blocking, 4 step (pillars at the corners, roots at the rim, steps mid-arena) | §5.6 |
| Hazards | 6 `spikes` clusters (Physical), ringing the centre with boss lanes | `R-13.8`, §6.6 |
| Waves | none — region is a boss venue | `R-1.5` |
| Budget scaling | no wave budget; boss scales by `D` at encounter start | `R-11.5`, `R-12.11` |
| Enemy mix | none spawned by the wave system; boss summons adds (`bossRift`, `R-12.8`) | `R-12.8`, `R-12.12` |
| Gate | **`finalboss_rootheart`** — its death sets run outcome `victory` | `R-1.8`, `R-13.6` |
| Trigger | boss awakens when the player passes `BOSS_TRIGGER_RADIUS_M` from `playerStart`. `playerStart` is on the west rim, 36 m from `arenaCenter`, on the lane between two spike clusters, so walking to the centre passes the mark (`DECISIONS.md` D-271) | `R-13.6` |
| Portal | **none** — this is the last region | `R-1.4` |
| Reward | boss Essence tier + run-completion bonus (`ESSENCE_RUN_COMPLETE_PER_REGION × regions cleared`) + outcome `victory` | `R-15.3`, `R-13.6` |
| Music / ambience | `music_rootheart_sanctum`, `amb_sanctum` (presentation) | — |

### 7.4 Survival arena

`RUN_MODE_SURVIVAL` (`R-1.12`) reuses `region_verdant_outer`'s arena as a single endless arena whose `region` difficulty term is `1.0` (`R-11.5`). No portal, no gate, no second region. Survival runs on region 1's record (`MAP_DEF.startRegionId`); the `R-1.12` id `arena_verdant_wilds` has no content record of its own. Hazards are per this document: Survival uses the region-1 hazard set (none) at start. See §10.3 for how Survival's endless scaling differs from Classic's stepping.

### 7.5 Enemy variants across regions

The init brief (§20.1) asks for "region-specific enemy variants". In the MVP a variant is a **presentation + element-flavour tag** applied to an archetype's render skin and VFX (e.g. a "grove" tint in region 2), plus the archetype weight table shift of `R-11.16`. No variant introduces a new stat formula; every variant scales only through `D` (`R-11.5`–`R-11.6`). Enemy archetype stats, behavior modules, and any per-variant numbers are `06-enemies-bosses.md`, not here.

---

## 8. Stage state machine

This is a **sub-machine of the run session**, tracked by `StageSystem`. The session-level FSM is `R-1.14`; `StageSystem` ticks only in `RUN_ACTIVE` and `REGION_TRANSITION` per the pause matrix (`R-14.3`), and its states are *not* additional session states — they are world-progression states inside `RUN_ACTIVE`, plus the two transitions that leave `RUN_ACTIVE` (`REGION_TRANSITION`, and the boss intro which maps to session `BOSS_INTRO`). The matrix in `R-14.3` is authoritative for which systems tick; the state names below are `StageSystem`'s internal progression states. Where a state implies a session state change, it is noted and the session state is the rulebook's.

```ts
type StageState =
  | "REGION_ENTER"
  | "WAVE_ACTIVE"
  | "WAVE_COMPLETE"
  | "REGION_COMPLETE"
  | "GATE_ENCOUNTER"
  | "PORTAL_SPAWNED"
  | "PORTAL_CHARGING"
  | "REGION_TRANSITION"
  | "FINAL_REGION"
  | "RUN_COMPLETE";
```

### 8.1 State table

| State | Entry condition | What runs | Exit condition | Player can |
|---|---|---|---|---|
| `REGION_ENTER` | run start (region 1) or `REGION_TRANSITION` for region N+1 | arena load, player placed at `playerStart`, spawns begin, intro beat plays | first wave's `WAVE_DURATION_S` clock starts → `WAVE_ACTIVE` | move, jump, dash, fire abilities, collect orbs |
| `WAVE_ACTIVE` | region entered (wave regions) | wave budget spends for `WAVE_DURATION_S` (`R-1.6`), enemy AI, combat, XP | wave timer elapses → `WAVE_COMPLETE` | full gameplay; pause; level-up |
| `WAVE_COMPLETE` | a wave's duration elapses | `INTER_WAVE_PAUSE_S` of zero spawn rate (`R-11.17`); orbs remain collectable | pause elapses → next `WAVE_ACTIVE`, or wave 5 done → `REGION_COMPLETE` | movement, collection, level-up |
| `REGION_COMPLETE` | last wave done (wave regions) | region-clear accounting; spawn rate → 0; leftover enemies culled (§9.6) | region is `wave` → `PORTAL_SPAWNED`; region is `wave_gate` → `GATE_ENCOUNTER` | movement, collection, level-up |
| `GATE_ENCOUNTER` | region is `wave_gate`/`final_boss` | boss FSM (`R-12`); session enters `BOSS_INTRO` for `BOSS_INTRO_S` (`R-12.9`) then boss `ACTIVE` | boss dies → gate opens (`R-1.8`) → `PORTAL_SPAWNED` (wave regions) or → `RUN_COMPLETE` (final boss) | full gameplay; camera framing (`R-4.6`) |
| `PORTAL_SPAWNED` | gate cleared or region complete | portal entity created at `portalAnchors[0]`; portal idle VFX | player enters `PORTAL_ACTIVATION_RADIUS_M` → `PORTAL_CHARGING` | movement, collection, level-up |
| `PORTAL_CHARGING` | player within activation radius | charge accrues for `PORTAL_CHARGE_TIME_S` continuously (`R-1.9`); charge VFX ramps | charge completes → session `REGION_TRANSITION`; player leaves radius → charge resets, → `PORTAL_SPAWNED` | must stand in radius (can still move within it) |
| `REGION_TRANSITION` | portal activated | old arena torn down, entities despawned, forced level-up runs, new region loaded, player placed (`R-13.5`) | new region loaded → `REGION_ENTER` | none (session state `REGION_TRANSITION`, all gameplay frozen except cleanup/upgrade per `R-14.3`) |
| `FINAL_REGION` | region index 3 loaded | region 3 arena live; no waves | player passes `BOSS_TRIGGER_RADIUS_M` from `playerStart` → `GATE_ENCOUNTER` | full gameplay; level-up; navigation |
| `RUN_COMPLETE` | final boss dies | outcome `victory` (`R-1.11`); session → `RUN_RESULTS` | — | nothing (results screen) |

`RUN_COMPLETE` is only reached on victory; player death (`R-7.8`) or abandon (`R-1.11`'s abandonment clause (c)) leaves the stage machine immediately into session `RUN_RESULTS` with outcome `failure`/`abandoned` and does not pass through `RUN_COMPLETE`.

### 8.2 Classic run subtype flow

- Region 1 (`wave`): `REGION_ENTER → WAVE_ACTIVE(1..5) ↔ WAVE_COMPLETE → REGION_COMPLETE → PORTAL_SPAWNED → PORTAL_CHARGING → REGION_TRANSITION`.
- Region 2 (`wave_gate`): same wave loop → `REGION_COMPLETE → GATE_ENCOUNTER(guardian_rootbeast) → PORTAL_SPAWNED → PORTAL_CHARGING → REGION_TRANSITION`.
- Region 3 (`final_boss`): `REGION_ENTER → FINAL_REGION → GATE_ENCOUNTER(finalboss_rootheart) → RUN_COMPLETE`.
- Survival (`R-1.12`): there is no region machine; `StageSystem` holds `WAVE_ACTIVE` semantics under the survival spawn ramp and never reaches `REGION_COMPLETE`.

### 8.3 Alignment with the pause matrix

Every state above that implies a session-state change names the rulebook state (`BOSS_INTRO`, `REGION_TRANSITION`, `RUN_RESULTS`) and inherits its entire tick matrix from `R-14.3`. `StageSystem` itself ticks in `RUN_ACTIVE` and `REGION_TRANSITION` only (`R-14.3`); during `BOSS_INTRO` it ticks only to hold the gate encounter open (boss intro is boss-system-driven, `R-14.3` `BossSystem` row). Level-up can interrupt any `RUN_ACTIVE`-resident stage state and is handled by the session FSM, not the stage machine (`R-9.8`).

### 8.4 Rounds inside the stage machine

A *round* (`R-19.1`) is a wave. The stage machine gains no state: `RoundSystem` (`02` §5.3) observes it and acts on two edges.

| Stage edge | Round meaning | What `RoundSystem` does (`R-19.2`) |
|---|---|---|
| entry to `WAVE_ACTIVE` (including after `INTER_WAVE_PAUSE_S`) | round start | `RoundStarted`, the round burst (`R-11.24`), the event draw and its `start` |
| entry to `WAVE_COMPLETE` | round clear | end the event, `RoundCleared`, request the round-end choice (`R-19.9`) |
| `REGION_ENTER`, `FINAL_REGION`, `GATE_ENCOUNTER`, `PORTAL_*`, `REGION_TRANSITION` | no round | nothing |

The round-end choice opens in session `LEVEL_UP`, where `StageSystem` is frozen (`R-14.3`), so `INTER_WAVE_PAUSE_S` and the next wave start only after the player has chosen. Classic holds rounds 1–10 (regions 1 and 2); region 3 and the gate encounters hold none. Survival has no stage states: its rounds are the time-derived spans of `R-19.1`.

### 8.5 Challenges leave the stage machine alone

A challenge (`R-1.17`) lays modifiers over a Classic or Survival run. It adds no stage state, no region, no portal rule and no end condition. The stage machine, the round edges and the run graph are the mode's, unchanged. Its effects live in the experience path (`05` §2.7), the player's health (`R-1.18`) and the enemy models' drawn size. It also scales enemy hits on the player (`R-1.20`) and the spawn rate (`R-11.17`, `R-1.20`), and it scales rewards (`R-1.21`): `StageSystem` adds `R-1.21`'s victory sigil on the Classic victory tick.


---

## 9. Portal mechanics

### 9.1 Spawn conditions

- A portal spawns when a wave region's gate is cleared: region 1 on wave completion (`R-1.8` "region 1: none — region ends on wave completion"), region 2 on Guardian death (`R-1.8`, `R-13.4`).
- Region 3 has no portal (`R-1.4`: it is the final region).
- Exactly one portal is active per region (`R-13.4`). Portals persist until activated; there is no despawn timer.

### 9.2 Placement

The portal is placed at the region's `portalAnchors[0]`, which is authored to be `≥ PORTAL_MIN_ENEMY_CLEAR_M` from every `spawnAnchor` (`R-13.4`). Portal spawn is validated at content load: the anchor must lie inside `bounds`, on walkable ground (`sampleGroundHeight` returns a surface), and its distance to every spawn anchor must satisfy `R-13.4`. Placement is deterministic (a fixed authored point), so it consumes no RNG.

### 9.3 Activation rules

Per `R-1.9`: the player must stand within `PORTAL_ACTIVATION_RADIUS_M` of the portal centre for `PORTAL_CHARGE_TIME_S` **continuously**; the charge resets to zero the instant the player leaves the radius. On completion the session transitions to `REGION_TRANSITION`. The portal is an entity on `LAYER_TRIGGER` (`R-13.4`); activation is a distance test, not a physics trigger.

### 9.4 Visual / audio contract for charging

The render layer reads the portal from the render snapshot (`02` §9.1): `portal { x, y, z, chargeTicks, chargeTicksMax }` and `portalLive`. `render/world` places the portal model while `portalLive` is true and draws its charge ring from `chargeTicks / chargeTicksMax`; nothing else about charging is visible to it. The HUD reads the UI projection's `portal` field (`02` §9.2). The portal and transition events (`PortalSpawned`, `PortalChargeChanged`, `RegionTransitionStarted`, `RegionTransitionCompleted`) and their payloads are `02` §8.2's; this document does not redefine them. When the region index in the snapshot changes, `render/world` tears down the old region's meshes and builds the new one's. Audio is out of scope (`DECISIONS.md` D-32).

### 9.5 Cancel conditions

Charging cancels (charge → 0) if: the player leaves the activation radius (`R-1.9`); the session leaves `RUN_ACTIVE` for any reason (pause, level-up, death). Cancel shows only as `chargeTicks` returning to 0 in the snapshot. There is no cooldown on re-attempt.

### 9.6 Region end: leftover enemies, pickups, XP

Per `R-13.5` and `R-18.12`, on region teardown:

| Item | Fate | Rule |
|---|---|---|
| Alive enemies | despawned (region-scoped state reset), no reward | `R-13.5` |
| Summons | despawned (region-scoped entities) | `R-13.5`, `R-5.16`, `[DEFAULT — see §Deferred item 3]` |
| Uncollected XP orbs | despawned with the region; **their XP is lost** | `R-18.12` |
| Already-collected / banked XP | kept; banked XP is never lost | `R-9.7` |
| Essence from kills | already banked at kill time, kept | `R-9.3`, `R-15.4` |
| Uncollected heal globes | despawned (a pickup, like orbs) | `R-18.12` by analogy, `[DEFAULT — see §Deferred item 3]` |
| Active player status effects | cleared at the boundary (tied to the dead region's combat state) | `[DEFAULT — see §Deferred item 4]` |
| Obstacles/hazards of the old region | torn down with the arena | `R-13.5` |

Note the deliberate asymmetry the rulebook already fixes: **uncollected orbs are lost, banked progress is not** (`R-18.12` vs `R-9.7`). The player is therefore incentivised to sweep orbs during the `INTER_WAVE_PAUSE_S` gap (`R-11.17`) and before portal activation, which is the intended pickup-hygiene beat.

---

## 10. Between-region transition and difficulty stepping

### 10.1 Transition sequence and timing

`REGION_TRANSITION` runs in this order (`R-13.5`). Sim times are authored in seconds and converted (`R-1.1`).

| # | Step | Duration | Sim / render |
|---|---|---|---|
| 1 | Emit `RegionTransitionStarted` | 0 | sim event |
| 2 | Freeze gameplay (session `REGION_TRANSITION`; only `UpgradeSystem`, `CleanupSystem`, `StageSystem` tick — `R-14.3`) | — | sim |
| 3 | Tear down old region: despawn entities, retain pools (`R-13.5`) | 0 (one tick) | sim |
| 4 | Load new region: static colliders, spawn anchors, hazards; place player at `playerStart` (`R-13.5`) | 0 (one tick) | sim |
| 5 | Run forced region-clear level-up (`R-1.10`) | player-driven (open until chosen) | session `LEVEL_UP` semantics within transition, `R-14.3` `UpgradeSystem` "tick (forced choice)" |
| 6 | Apply region difficulty step for regions 2 and 3 (`R-1.10`) | 0 | sim (`D` recomputed, `R-11.5`) |
| 7 | Emit `RegionTransitionCompleted`; session → `RUN_ACTIVE`; new `REGION_ENTER` | 0 | sim event |

An optional `REGION_TRANSITION_FADE_S = 1.0` s visual fade brackets steps 3–6; it is presentation-only and never gates sim progress (the sim does not wait on render). No fade is built. `[DEFAULT — see §Deferred item 5]`.

### 10.2 What is preserved, what resets

Per `R-13.5`, the boundary is a strict split:

| Preserved across the boundary | Reset at the boundary |
|---|---|
| Player health and current shield (run-persistent, `R-13.5`) | Alive enemies (`R-13.5`) |
| Player level and banked XP (`R-13.5`) | Wave index (`R-13.5`) |
| Essence banked so far (`R-13.5`, `R-15.4`) | Region hazards and obstacles |
| Owned abilities, passives, ultimate, their levels, evolution state (`R-13.5`) | Boss FSM (`R-13.5`) |
| Per-ability cooldowns and cooldown-in-progress (`R-5.17`, `R-13.5`) | Summons (`R-13.5`) |
| Ultimate cooldown state (`R-5.17`) | Active player status effects (`[DEFAULT — see §Deferred item 4]`) |
| Pending level-up banked XP (`R-9.7`) | Uncollected orbs and pickups (`R-18.12`) |
| Permanent-upgrade-derived stats (frozen at run start, `R-18.15`) | Static geometry of the old region (`R-13.5`) |

Health is explicitly run-persistent (it is not in the `R-13.5` reset list, and `R-1.10` grants a level-up, not a heal); there is no free heal at a region boundary. If a designer wants one later it must be a rule.

### 10.3 Pending level-up at a transition boundary

Two cases, both resolved deterministically:

1. **A level-up is open when the portal activates.** The session cannot be in `LEVEL_UP` and `RUN_ACTIVE` at once, and portal charging requires `RUN_ACTIVE` (`R-1.9`), so an open level-up must be resolved before charging can occur — the player picks, then charges. No merge is needed.
2. **XP banked across a threshold but the level-up not yet open at the moment of teardown.** The forced region-clear level-up (`R-1.10`) opens during step 5. When the player selects, the standard `R-9.8` loop re-checks for further thresholds and repeats until all banked levels are spent, then the run resumes. So a player who crosses two thresholds just before the portal gets the forced choice **plus** the queued choice(s), in `R-9.8` order. Unbanked orb XP that was on the ground is lost per `R-18.12`.

A level-up queued but discarded by death follows `R-9.13`/`R-18.7` and never reaches a boundary.

### 10.4 Rewards granted across the boundary

Per `R-1.10`, `R-13.7`, `R-15.3`:

| Event | Reward |
|---|---|
| Enter a portal (regions 1→2, 2→3) | forced level-up + `ESSENCE_REGION_CLEAR` Essence |
| Region 2 and 3 entry | the region difficulty step (`R-1.10`) |
| Run completion (after final boss) | completion bonus `ESSENCE_RUN_COMPLETE_PER_REGION × regions cleared` + outcome `victory` |

Essence is banked, not dropped (`R-9.3`); the run's total is credited once at `RUN_RESULTS` (`R-15.4`, `R-18.8`).

### 10.5 Difficulty stepping across regions

Classic difficulty steps by **region index** through the `regionMult` term of the difficulty scalar `D` (`R-11.5`, `R-13.3`), and inside a wave region by the wave through the `roundMult` term (`R-11.22`):

- `regionMult` (`R-11.5`, `regionMult` in `sim/spawn/difficulty.ts`) rises with the region index.
- This single factor drives enemy stat scaling (`R-11.6`), spawn rate (`R-11.13`), and boss scaling (`R-12.11`) — `R-13.3` forbids any other per-region hidden multiplier, and this document adds none.
- The XP multiplier's region term (`R-9.1`) steps with the same index, applied at orb-spawn time.
- Because both region terms live in `R-11.5`/`R-9.1`, region 3's boss meets region 3's `regionMult` with the boss-health coefficient `BOSS_HEALTH_SCALE_COEF` (`R-12.11`) applied to `(D−1)` — bosses scale more slowly than trash by rule.

Survival differs (`R-1.12`): the `region` term is fixed at `1.0` and difficulty is the pure time ramp `1 + t / SPAWN_RAMP_TIME_S` inside `D` (`R-11.5`), clamped by `DIFFICULTY_MAX` (`R-18.19`). Survival has no steps and no boundaries; its periodic elite waves (`SURVIVAL_ELITE_PERIOD_S`, `R-1.12`) and periodic bosses (`SURVIVAL_BOSS_PERIOD_S`, `R-1.12`) supply the pacing that Classic's regions supply, and its score is bounded by `SURVIVAL_SCORE_PER_SECOND` (`R-1.13`). So the design statement is: **Classic climbs three region steps, each subdivided by wave (`R-11.22`); Survival climbs one continuous ramp to a clamp.**

### 10.6 Survival arena built from region 1

Survival loads the region-1 arena (`ARENA_EXTENT_MAIN`, its obstacles and elevation) with no portal, no gate, no hazard at start, and no region machine. The only world-side difference from region 1 is that the record is used directly rather than wrapped in a region progression (`R-1.12`); `arena_verdant_wilds` has no content record of its own (§7.4).

---

## 11. Run graph (Classic)

The full Classic run as a node/edge sequence from character confirmation to end. This is the reference for the roadmap (`15-roadmap.md` Phase 4) and the tests (`14-testing.md`).

| # | Node (stage / session state) | Entered from | Gate to proceed | Typical duration | Ends the run? |
|---|---|---|---|---|---|
| 0 | Character confirmed → session `BOOTSTRAP` | hub | first tick | < 1 s | no |
| 1 | `RUN_ACTIVE` (`REGION_ENTER`, region 1) | `BOOTSTRAP` | — | ~2 s | no |
| 2 | `WAVE_ACTIVE` waves 1–4 (`RUN_ACTIVE`) | `REGION_ENTER` / `WAVE_COMPLETE` | wave timer (`WAVE_DURATION_S` ×4) | ~120 s | no |
| 3 | Elite wave 5 (`RUN_ACTIVE`, elite `waveSpawnMult`) | `WAVE_COMPLETE` | wave timer | ~30 s | no |
| 4 | `REGION_COMPLETE` → `PORTAL_SPAWNED` (region 1) | wave 5 done | `INTER_WAVE_PAUSE_S` | ~3 s | no |
| 5 | `PORTAL_CHARGING` (region 1) | player in radius | `PORTAL_CHARGE_TIME_S` contiguous | ~0.8 s | no |
| 6 | `REGION_TRANSITION` → region 2 + forced level-up | portal activated | choice made | ~2 s + choice | no |
| 7 | `WAVE_ACTIVE` waves 1–4 (region 2, lava, region 2's `regionMult`) | `RUN_ACTIVE` | wave timer ×4 | ~120 s | no |
| 8 | Elite wave 5 (region 2) | `WAVE_COMPLETE` | wave timer | ~30 s | no |
| 9 | `GATE_ENCOUNTER` `guardian_rootbeast` → session `BOSS_INTRO` | wave 5 done | `BOSS_INTRO_S` then boss death | ~3 s + fight | no |
| 10 | `PORTAL_SPAWNED` → `PORTAL_CHARGING` (region 2) | Guardian dead | `PORTAL_CHARGE_TIME_S` | ~0.8 s | no |
| 11 | `REGION_TRANSITION` → region 3 + forced level-up (region 3's `regionMult`) | portal activated | choice made | ~2 s + choice | no |
| 12 | `FINAL_REGION` (`RUN_ACTIVE`, small arena, spikes) | transition | player crosses `BOSS_TRIGGER_RADIUS_M` | player-driven | no |
| 13 | `GATE_ENCOUNTER` `finalboss_rootheart` → `BOSS_INTRO` | trigger radius passed | 3 phases + boss death | ~3 s + fight | no |
| 14 | `RUN_COMPLETE` → session `RUN_RESULTS`, outcome `victory` | final boss dead | — | — | **yes (victory)** |
| — | **Failure edge**: player health ≤ 0 at any `RUN_ACTIVE`/`BOSS_INTRO` node → `RUN_RESULTS`, outcome `failure` | any gameplay node | death lockout (`R-7.8`) | — | **yes (failure)** |
| — | **Abandon edge**: confirm "Exit run" from pause → `RUN_RESULTS`, outcome `abandoned` | any `RUN_ACTIVE`/`BOSS_INTRO` node | — | — | **yes (abandoned)** |

Each `WAVE_ACTIVE` node above is a round (§8.4): it starts with a round event and ends with a round-end choice (`R-19.2`, `R-19.9`).

Edge summary (the graph):

```
BOOTSTRAP → R1:ENTER → [waves 1-5] → R1:COMPLETE → R1:PORTAL → TRANSITION
   → R2:ENTER → [waves 1-5] → R2:GATE(guardian) → R2:PORTAL → TRANSITION
   → R3:ENTER → R3:GATE(final boss) → RUN_COMPLETE(victory)
   ∀ gameplay node ──(player dies)──▶ RUN_RESULTS(failure)
   ∀ gameplay node ──(exit run)────▶ RUN_RESULTS(abandoned)
```

No node after step 12 has a portal; region 3 is terminal by design (`R-1.4`).

---

## 12. Traceability

Each in-scope R-ID → the section of this document that implements it → the module/file that owns it. Module names follow the layer model (charter §2.3); exact file paths are `10-modules.md`'s to fix, and the names below are the owning modules.

| R-ID | Implemented in § | Owning module / file |
|---|---|---|
| `R-1.4` (3 connected regions) | §1.1, §7 | `content/maps/verdant_wilds/map.ts`; `sim/stage` |
| `R-1.5` (region kinds) | §7, §8 | `content` region `kind`; `sim/stage` |
| `R-1.6` (waves per region, duration) | §7, §8.1 | `sim/spawn` (budget) reads `R-11.17`; `sim/stage` (wave clock) |
| `R-1.7` (elite wave) | §7.1, §7.2 | `sim/spawn` (owned by 06) |
| `R-1.8` (gate) | §7, §8.1, §9.1 | `sim/stage`, `sim/boss` |
| `R-1.9` (portal activation) | §9 | `sim/stage/portal.ts` |
| `R-1.10` (region reward) | §7, §10.4 | `sim/stage/transition.ts` |
| `R-1.11` (run end conditions) | §8.1, §11 | `sim/session` (`session-fsm.ts`, `run-termination.ts`) |
| `R-1.12` (Survival) | §7.4, §10.5, §10.6 | `content` (arena reuse), `sim/stage` |
| `R-1.14` (session FSM) | §8.3 | `sim/session` |
| `R-2.3` (arena extents) | §7 | `content/maps/verdant_wilds/region-*.ts` |
| `R-2.4` (bounds, walls) | §2.2, §5.3 | `sim/world/bounds.ts` |
| `R-2.5` (elevation model) | §4 | `sim/world/ground.ts` |
| `R-2.6` (hazard model) | §6 | `content/hazards` |
| `R-2.7` (collision volumes) | §3.2, §5.2 | `sim/world/static.ts` |
| `R-2.9` (physics authority) | §3.2, §4.2 | `sim/player/kinematics` (the kinematic controller), `content` colliders |
| `R-2.10` (spatial hash) | §3.3, §6.3 | `sim/spatial` |
| `R-3.5`–`R-3.10` (gravity, jump, collision response) | §4.2, §5.3 | `sim/player/kinematics` (terrain-facing) |
| `R-5.7` (LoS) | §5.4 | `sim/combat/targeting.ts`, `sim/world` |
| `R-5.11` (projectile world hit) | §5.5 | `sim/combat/projectiles.ts` |
| `R-11.8` (steering, avoidance) | §5.3, §4.4 | `sim/ai/steering` |
| `R-11.15` (spawn placement) | §4.4, §6.6 | `sim/spawn` |
| `R-11.16` (archetype selection) | §7 | `sim/spawn` (owned by 06) |
| `R-11.17` (wave budget) | §7, §8.1 | `sim/spawn` (owned by 06) |
| `R-12.8` (boss arena mechanics) | §7.2, §7.3 | `content` `bossArena`; `sim/boss` (owned by 06) |
| `R-12.9` (boss intro) | §8.1 | `sim/boss` (owned by 06) |
| `R-13.1` (region list) | §1.2, §7 | `content/maps/verdant_wilds/map.ts` |
| `R-13.2` (gating) | §8, §9.1 | `sim/stage` |
| `R-13.3` (difficulty step) | §10.5 | `content`; `sim/spawn/difficulty.ts` |
| `R-13.4` (portal placement/count) | §9.1, §9.2 | `content` `portalAnchors`; `sim/stage/portal.ts` |
| `R-13.5` (region transition) | §10.1, §10.2 | `sim/stage/transition.ts` |
| `R-13.6` (final-boss gating) | §7.3, §8.1 | `content` `bossArena`; `sim/boss` |
| `R-13.7` (region-scoped rewards) | §10.4 | `sim/stage/transition.ts`; `sim/progression` |
| `R-13.8` (hazards by region) | §6.6, §7 | `content` `hazards` |
| `R-14.3` (pause matrix alignment) | §8.3 | `sim/session` |
| `R-18.12` (orbs at transition) | §9.6 | `sim/stage/transition.ts` |
| `R-26.1`–`R-26.5` (the second map) | `07b` | `content/maps/ashen_highlands`; `content/maps/index.ts` |

R-IDs in `01-core-rules.md` that touch the world but are **owned elsewhere** and only cited here (not implemented in 07): `R-1.7`/`R-11.16`/`R-11.17` (enemy budget, `06`), `R-12.*` boss scripts (`06`), `R-5.*` combat (`03`), `R-9.*` XP/level (`05`), `R-15.*` economy (`05`), `R-16.*` determinism (`02`).

---

## 13. What this document does not own

- **Enemy stats, behavior modules, spawn budgets, elites, bosses, and boss attack scripts** — `06-enemies-bosses.md` (cites `R-11.*`, `R-12.*`). 07 supplies only *placement* (spawn anchors, the final boss arena; `hazardSpawners` is declared and empty, §2.4).
- **Ability and upgrade content** — `04-abilities-upgrades.md` (cites `R-5.*`, `R-10.*`). 07 supplies only the geometry abilities act in.
- **JSON/TS schemas and validation for `MapDef`, `RegionDef`, `HazardDef`, `ObstacleDef`, `PlatformDef`, `BossArenaDef`, and the collider set** — `11-content-schemas.md`. The interfaces in §2–§6 are the *design* shape; the schema doc is the *validation* authority and may add versioning.
- **Rendering strategy, instancing, VFX, lighting implementation, audio bus** — `09-presentation.md`. 07 declares the map lighting and the ambience/music/portal-FX *hooks* (IDs and parameters); 09 decides how they render.
- **The HUD's region name, objective text, and portal prompt** — `08-ui-ux.md`. 07 emits the events (`PortalSpawned`, `PortalChargeChanged`, `RegionTransitionStarted/Completed`) they consume.
- **Static-grid allocation, decoration draw budgets, degradation tiers** — `13-performance.md`.
- **Test seams, the region-transition and portal-charge test list, determinism assertions for the stage machine** — `14-testing.md`.
- **Phase sequencing and acceptance criteria** — `15-roadmap.md` (Phase 4).
- **Numbers.** Every number in this document is a citation of `01-core-rules.md`. If a value needs to change, it changes there.

---

## Deferred (needs a decision)

**This section is the definition site of every `[DEFAULT — see §Deferred item N]` marker in this document.** Items are numbered as listed and are cited by that number; **the numbering is stable and items are never renumbered or reordered** (`AGENTS.md` §1). This is the same commitment `06-enemies-bosses.md` §Deferred makes for its own markers, and it binds here for the same reason: the **12 markers** in this document (items 1–5 and 10, counted by `grep -oE '§Deferred item [0-9]+' docs/design/07-world-stages.md | wc -l`) are **positional**, so renumbering an item silently repoints a citation without touching the citation.


1. **`PLAYER_ONLY_SURFACE_MAX_DWELL_S` (§4.4).** Introduced here at `20.0` s to bound anti-cheese on an `enemyReachable = false` surface. The MVP never sets the flag false, so the value is inert. Minimal default: `20.0` s; promote to `01-core-rules.md` only if a future region uses the flag.
2. **`MAX_WALKABLE_SLOPE_DEG` (§5.3).** Introduced at `40°` so both the player capsule (the kinematic controller) and enemy steering can ascend ramps without special logic. Needs a decision if a region wants steeper traversal (would require an enemy climb behavior module). `[DEFAULT — see §Deferred item 2]`
3. **Summon and heal-globe fate at a region boundary (§9.6).** `R-13.5` lists "alive enemies" as reset but does not name summons or pickups. Minimal default: summons despawn (region-scoped, `R-5.16`) and uncollected heal globes despawn like orbs (`R-18.12` by analogy). Needs a decision if the design wants summons to persist across regions. `[DEFAULT — see §Deferred item 3]`
4. **Player status-effect persistence across a region boundary (§10.2).** `R-13.5` names "build, level, XP, Essence, cooldowns" as preserved and "alive enemies, hazards, wave index, boss FSM" as reset; it is silent on the player's live status effects. Minimal default: clear all player status instances at the boundary (they originate from the dead region's combat). Needs a decision if DoT builds should carry debuffs forward (unlikely, since the player is the debuffer). `[DEFAULT — see §Deferred item 4]`
5. **`REGION_TRANSITION_FADE_S` (§10.1).** Introduced at `1.0` s as a presentation-only fade bracket. It never gates sim progress. Minimal default: `1.0` s, owned by `09-presentation.md`; not a sim constant. `[DEFAULT — see §Deferred item 5]`
6. **Hazard `movementEffect` (§6.1).** The field is reserved and unused; the MVP's two hazards deal damage only (`R-2.6`). A movement-affecting hazard (slippery ice, sticky bog) needs a rule in `01-core-rules.md` before the field is defined. Deferred.
7. **Decorative interactives that mutate run state (§2.3).** The MVP's interactives are pure landmarks. Any future interactive object with a gameplay effect (a lever, a shrine) must become gameplay-authoritative and cite a rule; none exists in the MVP. Deferred.
8. **Per-region camera biases (§2.2; the record has no `cameraBiases` field).** Only `R-4.6`'s boss framing is defined. Region-specific camera hints (e.g. opening a vista on entry) are undecided and default to none. Deferred.
9. **Region name localisation and final naming pass.** `region_verdant_outer`, `region_verdant_deep`, `region_rootheart_sanctum` are original MVP names fixed by `R-13.1`; the display strings ("the outer reaches", "the deeper grove") are placeholders for a naming pass. Deferred to a content/localisation decision.
10. **The remaining brief regions and a larger arena.** Ashen Highlands is built as a second three-region map that moves no rulebook value (`07b-ashen-highlands.md`, `R-26.*`, D-500): its own regions, enemy columns drawn from `R-11.16` and the two existing Guardians. Building Frozen Expanse, Voidlands or Celestial Realm (init brief §11.2) as playable stages is not designed. A map of a different region count moves `R-1.4` (`REGION_COUNT_CLASSIC`); a second Survival arena moves `R-1.12`; a slippery or hostile surface moves `R-2.6` (item 6); a new Guardian moves `R-12`; a larger floor moves `R-2.3`'s `ARENA_EXTENT_MAIN`. Those stay §1.2 placeholders until the owner moves those rules. Deferred.
