/**
 * `content/maps/verdant_wilds/types` — the map and region content records
 * (`07` §2.1, §2.2, §2.4; `11` §5.11, §5.17; `10` §3.1's
 * `content/maps/verdant_wilds`). L1.
 *
 * **Owner.** This module owns the region records and the map def, with spec
 * `07` §2–3, and `07` §12's traceability row for `R-13.1` and
 * `R-2.3` names `content/maps/verdant_wilds/map.json` as the owning file. So
 * `07` §2.1/§2.2/§2.4's interfaces are **transcribed here** and `11` §5.11/§5.17
 * are the consumers that conform (`AGENTS.md` §1: the owner wins and the
 * consumers conform).
 *
 * **The one shape conflict, and how it was resolved.** `07` §2.2's `RegionDef`
 * carries gameplay geometry inline — `bounds`, `floorY`, `wallHeightM`,
 * `elevation[]`, `obstacles[]`, `hazards[]`, `encounterVolumes[]`,
 * `spawnAnchors[]`, `portalAnchors[]`, `playerStart`, `bossArena?` — while
 * `11` §5.11's `RegionDef` carries an `entryProfile`, an `enemyPool`, a
 * `waveSetId`, a `dropTableId` and a `gate`, and no geometry at all. They are
 * describing different halves of the same record.
 *
 * `07` is the spec and `11` §5.11 a *schema* consumer, so
 * **`07` §2.2's shape is the record** and the two halves are joined here rather
 * than chosen between: this interface carries `07`'s geometry fields (which the
 * sim reads to build the arena) and `11` §5.11's wave/gate/hazard fields (which
 * the loader resolves). Where the two docs name the same concept differently the
 * resolution is recorded on the field. `11` §5.11 and `07` §2.2 should either be reconciled
 * into one interface or `11` §5.11 should state that it describes a *loader* view.
 *
 * **Numbers live in `01`, cited by ID** (`AGENTS.md` §1) and are read from the
 * `@/content/hazards` constants module, which is the L1 declaration site for the
 * world numbers a content record needs. No record in this module contains a
 * literal that duplicates one.
 *
 * **Units** follow `11` §4 (11.4.3): `_m` metres, `_s` seconds. Content never stores
 * ticks (`R-1.1`).
 */

import type { RegionId } from "@/core/ids";
import type { TerrainDef } from "@/core/math";
import type { HazardDef } from "@/content/hazards";
import type { RegionWeightKey } from "@/content/keys";

/** A point in world metres (`07` §2.4's `Vec3`; `R-2.1`'s axes). */
/**
 * A rectangular water body at a fixed level. `deep` water is a pond: its footprint is also
 * authored as a blocking `pond_*` obstacle that lets sight and shots pass. Shallow water is
 * walkable; presentation only until a speed rule reads it.
 */
export interface WaterDef {
  readonly id: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  /** Surface height, metres. */
  readonly levelM: number;
  readonly deep: boolean;
}

export interface Vec3 {
  /** X, in metres. */
  readonly x: number;
  /** Y, in metres (+Y is up). */
  readonly y: number;
  /** Z, in metres. */
  readonly z: number;
}

/**
 * A horizontal footprint in metres (`07` §2.4's `Bounds`; `R-2.4`'s axis-aligned
 * world box). Vertical extent is carried separately by whatever owns it, because
 * the sim's clamp (`R-2.4`) only ever needs X/Z.
 */
export interface Bounds {
  /** Minimum X, in metres. */
  readonly minX: number;
  /** Maximum X, in metres. */
  readonly maxX: number;
  /** Minimum Z, in metres. */
  readonly minZ: number;
  /** Maximum Z, in metres. */
  readonly maxZ: number;
}

/**
 * A vertical AABB in metres (`07` §2.4; `R-2.7`'s static-geometry primitive).
 *
 * The sim's collision model is AABB-only (`R-2.7`), so every static volume here
 * is a min/max box — never a mesh, never a triangle soup (`07` §3.1's rejected
 * alternatives).
 */
export interface Aabb extends Bounds {
  /** Minimum Y, in metres. */
  readonly minY: number;
  /** Maximum Y, in metres. */
  readonly maxY: number;
}

/**
 * The horizontal direction a ramp rises toward: `+x`, `-x`, `+z` or `-z`
 * (`07` §3.2, `DECISIONS.md` D-133). The ramp is at `minY` on the opposite edge and
 * at `maxY` on this one.
 */
export type RiseAxis = "+x" | "-x" | "+z" | "-z";

/**
 * One walkable surface or ramp (`07` §2.4's `PlatformDef`, `R-2.5`).
 *
 * `R-2.5` fixes the elevation model: a platform is an axis-aligned box with a
 * **flat top at `maxY`**, and `sampleGroundHeight` returns the maximum `maxY`
 * among the platforms whose XZ footprint contains the query point
 * (`07` §4.1). A ramp is a platform whose walkable face is a slope, flagged
 * `isRamp` and resolved by linear interpolation across its footprint.
 */
export interface PlatformDef {
  /** The platform's id, `snake_case`. */
  readonly id: string;
  /** The platform's box; its walkable top is `maxY` (`R-2.5`). */
  readonly aabb: Aabb;
  /**
   * `07` §2.4 — *"true => walkable slope, not a jump target"*. `07` §4.4 requires
   * every surface higher than `MAX_STEP_HEIGHT_M` above adjacent ground to be
   * connected by at least one ramp, so no MVP surface is enemy-unreachable.
   */
  readonly isRamp: boolean;
  /**
   * The direction a ramp rises toward (D-133). Required on a ramp, absent on a
   * flat platform; the validator holds both.
   */
  readonly riseAxis?: RiseAxis;
  /**
   * `07` §2.4 — whether enemies can reach this surface by walking.
   *
   * `07` §4.4's **MVP rule** is *"every walkable surface in the MVP is
   * enemy-reachable"*, so every platform in the three MVP regions authors
   * `true`. The flag exists so a future region can declare an exception with
   * `07` §4.4's three attached conditions; the validator holds the MVP regions to
   * `true`, because a `false` here would silently enable the anti-cheese bias
   * without the region author having made the design decision.
   */
  readonly enemyReachable: boolean;
}

/**
 * One static blocking volume (`07` §2.4's `ObstacleDef`, `R-2.5`, `R-2.7`).
 *
 * `07` §5.1 splits obstacles into two authored kinds by height: a **`blocking`**
 * obstacle is one taller than `MAX_STEP_HEIGHT_M` (so the player cannot auto-step
 * it), and a **`step`** obstacle is one at or below that height (auto-stepped,
 * does not block). The split is **derived from the AABB height by the validator**,
 * not carried as a redundant field, so the two can never disagree.
 */
export interface ObstacleDef {
  /** The obstacle's id, `snake_case`. */
  readonly id: string;
  /** The obstacle's vertical box (`R-2.7`). */
  readonly aabb: Aabb;
  /**
   * `07` §5.1 — whether the obstacle blocks line of sight (`R-5.7`). Defaults to
   * `true` on a `blocking` obstacle and `false` on a `step` obstacle, per `07`
   * §5.1's sentence *"Defaults are `true` for both on `blocking` obstacles and
   * `false` on `step`"*.
   */
  readonly blocksLineOfSight: boolean;
  /** `07` §5.1 — whether the obstacle stops a projectile (`R-5.11`). Same defaults. */
  readonly blocksProjectiles: boolean;
  /**
   * `07` §5.1 — whether the obstacle stops movement (`R-2.4`, `R-11.8`). Always
   * `true` for a `blocking` obstacle and always `false` for a `step` obstacle
   * (a step is auto-stepped, so it does not block); the validator holds the pair
   * to the height classification so a mislabelled obstacle fails at load.
   */
  readonly blocksMovement: boolean;
}

/**
 * A named trigger or keep-in volume (`07` §2.4's `Volume`).
 *
 * `07` §2.3 marks `encounterVolumes` gameplay-authoritative and says the sim reads
 * it for *"region gate triggers, keep-in bounds"*. The four roles below are
 * `07` §2.4's own list; the MVP's region 3 uses a `bossTrigger` volume carrying
 * `BOSS_TRIGGER_RADIUS_M` (`R-13.6`) and the wave regions use a `keepIn` volume.
 */
export interface Volume {
  /** The volume's id, `snake_case`. */
  readonly id: string;
  /** The volume's box. */
  readonly aabb: Aabb;
  /** `07` §2.4's role list, verbatim. */
  readonly role: "bossTrigger" | "keepIn" | "safeSpawnBuffer" | "objectiveMarker";
}

/**
 * `07` §2.4's `BossArenaDef` — the final-boss region's arena declaration
 * (`R-12.8`, `R-13.6`).
 *
 * Authored only on a `final_boss` region; the validator rejects one on any other
 * kind, because `07` §2.2 marks the field *"final_boss kind only"*.
 */
export interface BossArenaDef {
  /**
   * The radius, in metres, at which the encounter triggers. Cites
   * `BOSS_TRIGGER_RADIUS_M` (`R-13.6`); the value comes from
   * `@/content/hazards`, never a literal here.
   */
  readonly triggerRadiusM: number;
  /** The arena's centre, in metres (`R-13.6`: distance is measured from `playerStart`). */
  readonly arenaCenter: Vec3;
  /**
   * The hazard spawner placements `R-12.8` raises — `slamZone` for the Guardian,
   * `bossRift` for the final boss.
   *
   * **Empty in this module's records, and that is not an omission.** `R-12.8`'s
   * two mechanics are **boss-owned** (`06` §9–`11`), and `07` §13 states the split
   * plainly: *"07 supplies only placement (spawn anchors, boss arenas, hazard
   * spawner points)"* while the mechanic's numbers are `R-12.8`'s. The M4 boss
   * records already carry their mechanics' damage, radius and windup
   * (`content/bosses/constants.ts`: `SLAM_ZONE_DAMAGE`, `SLAM_ZONE_RADIUS_M`,
   * `SLAM_ZONE_WINDUP_S`), so authoring a second copy of those numbers here would
   * be the duplication `AGENTS.md` §1 forbids. The array exists because `07` §2.4
   * declares the field and `R-12.8` needs somewhere to place a spawner; it is
   * empty because the MVP's two bosses place their mechanics relative to
   * themselves (`06` §10.2's move brackets), not at authored world points.
   */
  readonly hazardSpawners: readonly HazardSpawnerDef[];
  /**
   * `R-12.8` — whether the encounter may add non-boss enemies.
   *
   * `07` §7.3: region 3's boss *"summons adds (`bossRift`, `R-12.8`)"*, so the
   * final arena authors `true`. `R-12.12` caps the adds.
   */
  readonly addsAllowed: boolean;
}

/**
 * One `R-12.8` boss hazard spawner placement.
 *
 * Declared because `07` §2.4 names `hazardSpawners` on `BossArenaDef`; no record
 * in this module uses it (see {@link BossArenaDef.hazardSpawners}). The shape is
 * the minimum that can express a placement — a mechanic kind and a world point —
 * and is deliberately not widened with damage/radius fields, which `R-12.8` and
 * `06` own.
 */
export interface HazardSpawnerDef {
  /** The mechanic to raise (`R-12.8`'s `slamZone` / `bossRift`). */
  readonly kind: string;
  /** Where the mechanic is raised, in world metres. */
  readonly position: Vec3;
}

/**
 * `07` §2.2's `RegionDef.kind` — the region's structural role (`R-1.5`).
 *
 * `R-1.5` fixes exactly three: region 1 is a **wave** region, region 2 is a
 * **wave region with a Guardian gate**, and region 3 is the **final-boss
 * region**. The member strings are `07` §2.2's own.
 */
export type RegionKind = "wave" | "wave_gate" | "final_boss";

/**
 * The three MVP region ids (`R-13.1`, `07` §2.1).
 *
 * Declared as a union here rather than in `core/ids`, which carries only the
 * branded `RegionId` (L0 owns the *brand*, L1 owns the *roster*). `R-13.1` fixes
 * the roster, so this is its declaration site.
 */
export type VerdantRegionId =
  "region_verdant_outer" | "region_verdant_deep" | "region_rootheart_sanctum";

/**
 * The MVP region ids as a runtime list, **in `R-13.1`'s Classic order**.
 *
 * This is the order `MapDef.regionOrder` must carry: `R-13.1` numbers the regions
 * 1–3 and `07` §2.1 makes `regionOrder` *"the Classic run order and… the only
 * field of `MapDef` the sim reads for progression"*. It is an explicit,
 * hand-ordered array rather than a derived value, because `R-16.4` forbids
 * relying on iteration order for a gameplay-affecting result and the run order is
 * exactly that.
 */
/**
 * The three region ids of `map_ashen_highlands` (`R-26.1`, `07b` §3). Declared here so
 * {@link RegionDef} can name every region of every map; the records live in
 * `content/maps/ashen_highlands`.
 */
export type AshenRegionId =
  "region_ashen_foothills" | "region_ashen_caldera" | "region_cinder_throne";

/** Any region id of any map (`R-26.1`: a region id names exactly one map). */
export type RegionKey = VerdantRegionId | AshenRegionId;

export const VERDANT_REGION_ORDER: readonly VerdantRegionId[] = [
  "region_verdant_outer",
  "region_verdant_deep",
  "region_rootheart_sanctum",
];

/**
 * One region of `map_verdant_wilds` (`07` §2.2 with `11` §5.11's wave/gate
 * fields joined; `R-13.1`). See this file's header for the join's provenance.
 *
 * Every field marked gameplay-authoritative by `07` §2.3 is read by the sim and
 * folded into the deterministic world (`R-16.5`); every presentation-only field
 * is read by `render` and ignored by `sim`, which is what lets a colour change
 * without invalidating a replay hash.
 */
export interface RegionDef {
  /** The region's id (`R-13.1`'s three). */
  readonly id: RegionKey;
  /** Human-readable name, presentation-only (`07` §2.2's `displayName`; `07` §Deferred item 9). */
  readonly displayName: string;
  /** `zh-Hant-TW` display name; display-only, excluded from `contentVersion` canonicalisation (`11` §4 (11.4.9)). */
  readonly nameZhHant?: string;
  /** The owning map's id. */
  readonly mapId: string;
  /**
   * `R-11.5`/`R-9.1`'s 1-based region index. Gameplay-authoritative: it is the
   * `regionIndex` term both of those formulas read, so it is not presentational.
   */
  readonly regionIndex: 1 | 2 | 3;
  /** `R-1.5`'s region kind. Gameplay-authoritative. */
  readonly kind: RegionKind;
  /** The presentation-only theme tag (`07` §2.2's `ThemeId`). */
  readonly theme: string;
  /**
   * `R-26.4` — the `R-11.16` column this region's waves draw from. Absent means the column
   * of the region's index, which is every Verdant Wilds region. Classic only; Survival
   * keeps its own column.
   */
  readonly weightColumn?: RegionWeightKey;

  // --- gameplay-authoritative geometry (`07` §2.2/§2.3) ---

  /** The playable footprint, in metres (`R-2.4`). */
  readonly bounds: Bounds;
  /** Ground height at the default plane; `R-2.5` fixes it at `0` for the MVP. */
  readonly floorY: number;
  /** The boundary wall's height in metres (`R-2.4`); cites `ARENA_WALL_HEIGHT_M`. */
  readonly wallHeightM: number;
  /**
   * The optional heightfield the ground follows (`core/math/terrain`). Absent = the flat plane at
   * `floorY`. Ground height is `max(floorY + terrain, platforms)`, so it stays order-independent.
   */
  readonly terrain?: TerrainDef;
  /** Water bodies (presentation + speed rule, `docs/design/24-terrain-maps.md`). */
  readonly water?: readonly WaterDef[];
  /** The walkable platforms and ramps (`R-2.5`, `07` §4). */
  readonly elevation: readonly PlatformDef[];
  /** The blocking and step obstacles (`R-2.5`, `R-2.7`, `07` §5.6). */
  readonly obstacles: readonly ObstacleDef[];
  /**
   * D-713: circles kept clear of props. Set only on a cleared copy of a region (the Vigil of
   * Solenne arena), never authored: its obstacles and hazards centred inside one are already gone,
   * and render draws no prop instance centred inside one.
   */
  readonly clearings?: readonly Clearing[];
  /**
   * The hazards this region places (`R-13.8`, `07` §6.6).
   *
   * `11` §5.11 carries the same concept as `hazardIds: HazardId[]`; the records
   * here carry the resolved `HazardDef`s, because `07` §3.4's recipe makes the
   * region JSON the single authored gameplay edit and `11` §5.13's resolution
   * clause is a *loader* obligation satisfied by this module's `regionsById`
   * lookup. The ids are recoverable from each def's own `id`, so nothing is lost.
   */
  readonly hazards: readonly HazardDef[];
  /** Named trigger/keep-in volumes (`07` §2.4). */
  readonly encounterVolumes: readonly Volume[];
  /** Anchor spawn points (`R-11.15`, `07` §4.4). */
  readonly spawnAnchors: readonly Vec3[];
  /**
   * Exactly one for a wave region, none for the final-boss region (`R-13.4`,
   * `07` §9.1). Each must be `>= PORTAL_MIN_ENEMY_CLEAR_M` from every spawn
   * anchor — a **load-time** check per `07` §9.2.
   */
  readonly portalAnchors: readonly Vec3[];
  /** Where the player is placed on entry (`R-13.5`). */
  readonly playerStart: Vec3;
  /** Present only on a `final_boss` region (`R-12.8`, `R-13.6`). */
  readonly bossArena?: BossArenaDef;

  // --- presentation-only (`07` §2.3) ---

  /** Music cue key, presentation-only. */
  readonly musicCueId: string;
  /** Ambience cue key, presentation-only. */
  readonly ambienceCueId: string;
  /** The portal's VFX key, presentation-only. */
  readonly portalFxId: string;
}

/** D-713: a circle of ground kept clear of props, metres. */
export interface Clearing {
  readonly x: number;
  readonly z: number;
  readonly radiusM: number;
}

/**
 * The one map (`07` §2.1, `11` §5.17). `R-13.1` fixes its id as
 * `map_verdant_wilds` and `07` §1.1 fixes it as the MVP's only map.
 *
 * **Field provenance.** `07` §2.1's `MapDef` is the owner and carries
 * `id`, `displayName`, `regionOrder`, `regions: Record<RegionId, RegionDef>`,
 * `worldLighting` and `ambientAudioCueId`. `11` §5.17 adds `bounds`,
 * `walkableGeometry`, `startRegionId`, `arenas`, `spawnAnchors`, `playerStart`,
 * `portalAnchors`, `navGridCellM` and `hazardIds`. Both are carried: the M5
 * loader needs the region lookup `07` declares and the map-level geometry `11`
 * declares, and dropping either would break a declared consumer.
 */
export interface MapDef {
  /** The map's id, `map_`-prefixed (`11` §4 (11.4.1)). */
  readonly id: string;
  /** Human-readable name, presentation-only. */
  readonly displayName: string;
  /** `zh-Hant-TW` display name; display-only, excluded from `contentVersion` canonicalisation (`11` §4 (11.4.9)). */
  readonly nameZhHant?: string;
  /**
   * The Classic run's region order (`R-13.1`, `07` §2.1). Gameplay-authoritative
   * and **the only field the sim reads for progression**.
   */
  readonly regionOrder: readonly RegionKey[];
  /** The region records, keyed by id so a lookup is order-independent (`R-16.4`). */
  readonly regions: ReadonlyMap<RegionKey, RegionDef>;
  /** The map's whole AABB in metres. */
  readonly bounds: Bounds;
  /** The region a Classic run begins in; `R-13.1` makes it region 1. */
  readonly startRegionId: RegionKey;
  /** Every hazard authored for this map — the super-set the regions draw from. */
  readonly hazards: readonly HazardDef[];
  /** The nav-grid cell size in metres (`07` §3.3's static grid resolution). */
  readonly navGridCellM: number;
  // --- presentation-only (`07` §2.1) ---
  /** The default lighting block, presentation-only. */
  readonly worldLighting: LightingDef;
  /** The ambience cue key, presentation-only. */
  readonly ambientAudioCueId: string;
}

/**
 * `07` §2.4's `LightingDef` — presentation-only, read by `render` and ignored by
 * `sim` (`07` §2.3). Carried because `07` §2.1 declares `worldLighting` on the map
 * and dropping a declared field would break the render consumer.
 */
export interface LightingDef {
  /** The sun direction (a unit-ish vector, not a position). */
  readonly sunDir: Vec3;
  /** Sun colour, `#rrggbb`. */
  readonly sunColorHex: string;
  /** Ambient colour, `#rrggbb`. */
  readonly ambientColorHex: string;
  /** Fog colour, `#rrggbb`. */
  readonly fogColorHex: string;
  /** Fog near plane, in metres. */
  readonly fogNearM: number;
  /** Fog far plane, in metres. */
  readonly fogFarM: number;
  /** Tone-mapping exposure. */
  readonly exposure: number;
}

/**
 * One generated collider entry — the **AABB projection** of a region's elevation
 * and obstacles (`07` §3.2).
 *
 * `07` §3.2 fixes the sim's static set as exactly
 * `elevation[].aabb ∪ obstacles[].aabb ∪ walls(bounds, wallHeightM)` and requires
 * a CI check asserting that `<regionId>.colliders.json` **equals** that
 * projection. This type is the shape of one entry, and
 * {@link buildColliderSet} is the projection itself, so the generated file and
 * the check are the same function rather than two implementations that can drift
 * (`AGENTS.md` §1).
 *
 * The file is **generated, not hand-authored** (`07` §3.1 point 3), and it is
 * committed — which is why it is produced by a function here rather than written
 * out by hand.
 */
export interface ColliderEntry {
  /** The owning elevation/obstacle id. */
  readonly id: string;
  /** Whether the entry came from `elevation[]`, `obstacles[]` or the boundary wall. */
  readonly source: "elevation" | "obstacle" | "wall";
  /** The entry's AABB in metres. */
  readonly aabb: Aabb;
}

/**
 * The generated collider file for one region (`07` §3.1 point 3).
 *
 * `regionId` lets a consumer assert that a loaded collider file belongs to the
 * region it was loaded for — `07` §3.2's CI check is exactly that comparison, so
 * the field is what makes a swapped file detected rather than silently applied.
 */
export interface ColliderSet {
  /** The region these colliders were generated for. */
  readonly regionId: RegionKey;
  /** The AABB entries, in a deterministic order. */
  readonly entries: readonly ColliderEntry[];
}

export type { RegionId, HazardDef };
