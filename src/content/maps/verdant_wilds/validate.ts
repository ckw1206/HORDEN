/**
 * `content/maps/verdant_wilds/validate` — the load-time region and map validator
 * (`11` §2, `11` §5.11/§5.17, `07` §3.2/§9.2, `AGENTS.md` §4: *data is validated
 * at load, then trusted*). L1.
 *
 * **Why this file exists.** `07` §9.2 makes one of these checks a rule:
 *
 * > Portal spawn is validated at content load: the anchor must lie inside
 * > `bounds`, on walkable ground … and its distance to every spawn anchor must
 * > satisfy `R-13.4`.
 *
 * and `07` §3.2 adds a second load-time obligation (*"A second CI check asserts
 * every obstacle AABB lies within `bounds` and every walkable platform top is
 * `≤ MAX_ELEVATION_M`"*). `11` §2 (11.2.4)'s table puts *"Profile/scene preconditions (a
 * `portalAnchor` is on walkable ground, a spawn anchor lies inside `bounds`)"* at
 * **load**, owned by *"L1 registry builder + `07`'s collider generator"*. This
 * module is that check, at the lowest layer that can express it.
 *
 * The rules it holds, each with the ID a failure names:
 * - `R-13.4` — a portal anchor is `>= PORTAL_MIN_ENEMY_CLEAR_M` from **every**
 *   spawn anchor, and there is **exactly one** portal for a wave region.
 * - `R-1.4` — the final-boss region has **no** portal.
 * - `R-1.5` — the region kind is one of the three, and `bossArena` exists exactly
 *   when the kind is `final_boss`.
 * - `R-2.3` — the region's footprint is the arena extent its index selects, and
 *   the map's own bounds contain every region's.
 * - `R-2.4` — every AABB lies inside `bounds`; `wallHeightM` is positive.
 * - `R-2.5` — `floorY` is 0, every platform top is `<= MAX_ELEVATION_M`, and the
 *   `blocking`/`step` split follows `07` §5.1's height classifier.
 * - `R-13.1` — `regionOrder` is exactly the three region ids, in index order.
 * - `R-13.8` — a region places the hazard set its kind is mapped to (region 1
 *   none, region 2 lava, region 3 spikes).
 * - `R-13.6` — the final arena's `triggerRadiusM` is `BOSS_TRIGGER_RADIUS_M`.
 * - `07` §4.4 — every platform is `enemyReachable` in the MVP.
 *
 * **Diagnostics are the product** (`AGENTS.md` §4): every failure names the
 * **content file**, the **field** and the **rule ID**. The functions return *all*
 * issues rather than throwing on the first, so one load reports every problem.
 *
 * **This is L1 and imports nothing from `sim`**: validation is a pure function of
 * the records, callable from a test with no world constructed.
 */

import {
  ARENA_EXTENT_BOSS_M,
  ARENA_EXTENT_MAIN_M,
  BOSS_TRIGGER_RADIUS_M,
  MAX_ELEVATION_M,
  MAX_STEP_HEIGHT_M,
  PORTAL_MIN_ENEMY_CLEAR_M,
  PORTAL_ACTIVATION_RADIUS_M,
} from "@/content/hazards";
import type { MapDef, RegionDef, RegionKey, RegionKind } from "./types";
import { VERDANT_REGION_ORDER } from "./types";

/**
 * One content-validation failure, in the shape `AGENTS.md` §4 fixes and
 * `content/hazards/validate`'s `HazardContentIssue` already establishes: file,
 * field, rule, message. Deliberately the **same shape** rather than a second
 * dialect, so one load report can carry both modules' findings.
 */
export interface RegionContentIssue {
  /** The authored file the bad record came from. */
  readonly file: string;
  /** The offending field path, e.g. `portalAnchors[0]`. */
  readonly field: string;
  /** The rule ID the record violates. */
  readonly ruleId: string;
  /** Human-readable explanation, naming the offending value. */
  readonly message: string;
}

/** A region record paired with the file it was authored in, for diagnostics. */
export interface RegionSource {
  /** The `content/maps/verdant_wilds/**` file the record was authored in. */
  readonly file: string;
  /** The record itself. */
  readonly def: RegionDef;
}

/** Squared XZ distance, so a comparison needs no `sqrt` (`R-16.6` allows it, but avoids it). */
function distSqXZ(a: { x: number; z: number }, b: { x: number; z: number }): number {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return dx * dx + dz * dz;
}

/** Whether `y` is a finite number. */
function finite(y: number): boolean {
  return typeof y === "number" && Number.isFinite(y);
}

/**
 * The `R-2.3` arena extent a region index selects, as a keyed lookup.
 *
 * A **lookup, not a branch**: `10` §9 NS-1 forbids comparing a content
 * discriminator outside its registry, and while `regionIndex` is not literally
 * `.kind`, the same reasoning applies — this file is not a registry, so the
 * index-to-extent mapping is a keyed `Map` get.
 */
const ARENA_EXTENT_BY_INDEX: ReadonlyMap<number, number> = new Map<number, number>([
  [1, ARENA_EXTENT_MAIN_M],
  [2, ARENA_EXTENT_MAIN_M],
  [3, ARENA_EXTENT_BOSS_M],
]);

/** The three region kinds as a membership set (`Set.has` is a lookup, not a branch). */
const REGION_KINDS: ReadonlySet<string> = new Set<string>(["wave", "wave_gate", "final_boss"]);

/**
 * `R-13.8`'s region-to-hazard mapping, as a keyed lookup: for each classic region
 * index, the hazard kinds it may place, how many, and the phrase a diagnostic
 * uses to describe it.
 *
 * `R-13.8`: *"Region 1 uses no hazards; region 2 places `lava` patches (Fire);
 * region 3 places `spikes` clusters (Physical)."* Expressed as data rather than
 * as a conditional, per `10` §9 NS-1. **Kind membership is a `Set`**, so the
 * per-hazard check is `Set.has` — a lookup — rather than a comparison against the
 * record's own `kind`.
 */
interface HazardExpectation {
  /** The hazard kinds this region may place; empty means "none". */
  readonly kinds: ReadonlySet<string>;
  /** How many hazards `R-13.8` places in this region. */
  readonly count: number;
  /** The phrase a failure uses, e.g. ``5 `lava` `` or `none`. */
  readonly description: string;
}

const HAZARD_EXPECTATION_BY_REGION_INDEX: ReadonlyMap<number, HazardExpectation> = new Map<
  number,
  HazardExpectation
>([
  [1, { kinds: new Set<string>(), count: 0, description: "none" }],
  [2, { kinds: new Set<string>(["lava"]), count: 5, description: "5 `lava`" }],
  [3, { kinds: new Set<string>(["spikes"]), count: 6, description: "6 `spikes`" }],
]);

/**
 * `R-13.4` / `R-1.4` — **is this region kind portal-bearing?**
 *
 * A **keyed lookup, not a branch on `def.kind`**. `10` §9 NS-1 forbids a
 * comparison against a content `kind` discriminator outside a registry's own
 * entry, and `tests/architecture/no-switch.test.ts` enforces it — this file is a
 * validator, not a registry, so `def.kind === "wave"` is exactly the construct
 * the rule bans. `Record<RegionKind, boolean>` is also **exhaustive**: adding a
 * fourth kind to `RegionKind` fails to compile here until this table is updated,
 * which is the compile-time totality `10` §9 E2 wants.
 *
 * `R-1.4`: region 3 is the final region, so only the two wave kinds bear a portal.
 */
const KIND_BEARS_PORTAL: Readonly<Record<RegionKind, boolean>> = {
  wave: true,
  wave_gate: true,
  final_boss: false,
};

/**
 * `R-1.5`/`R-13.6` — **does this region kind carry a boss arena?**
 *
 * Same keyed-lookup reasoning as {@link KIND_BEARS_PORTAL}: `07` §2.2 marks
 * `bossArena` *"final_boss kind only"*, and that fact is data keyed by the kind
 * rather than a comparison against it.
 */
const KIND_HAS_BOSS_ARENA: Readonly<Record<RegionKind, boolean>> = {
  wave: false,
  wave_gate: false,
  final_boss: true,
};

/**
 * Validate one region record against every rule this module owns.
 *
 * @param source the record and the file it came from, so a diagnostic can name
 *   both (`AGENTS.md` §4).
 * @param issues the accumulator, so a catalogue check reports every region at once.
 */
export function validateRegion(source: RegionSource, issues: RegionContentIssue[]): void {
  const { file, def } = source;
  const at = (field: string): string => `${def.id}.${field}`;

  // `R-1.5` — the kind is one of the three.
  if (!REGION_KINDS.has(def.kind)) {
    issues.push({
      file,
      field: at("kind"),
      ruleId: "R-1.5",
      message: `region "${def.id}" declares kind "${def.kind}", which is not one of R-1.5's three region kinds (wave, wave_gate, final_boss) — the stage machine has no path for an unknown kind, so the region could never complete.`,
    });
    return;
  }

  // `R-13.1` — the index matches the id's position in the classic order.
  const orderedIndex = (VERDANT_REGION_ORDER as readonly RegionKey[]).indexOf(def.id);
  if (orderedIndex >= 0 && orderedIndex + 1 !== def.regionIndex) {
    issues.push({
      file,
      field: at("regionIndex"),
      ruleId: "R-13.1",
      message: `region "${def.id}" declares regionIndex ${def.regionIndex} but sits at position ${orderedIndex + 1} in R-13.1's classic order — the index drives the R-11.5 difficulty step and the R-9.1 XP multiplier, so a mismatch silently scales the wrong region.`,
    });
  }

  // `R-2.3` — the footprint is the extent its index selects, centred on origin.
  const extent = ARENA_EXTENT_BY_INDEX.get(def.regionIndex);
  if (extent !== undefined) {
    const half = extent / 2;
    const expected = { minX: -half, maxX: half, minZ: -half, maxZ: half };
    const b = def.bounds;
    if (
      b.minX !== expected.minX ||
      b.maxX !== expected.maxX ||
      b.minZ !== expected.minZ ||
      b.maxZ !== expected.maxZ
    ) {
      issues.push({
        file,
        field: at("bounds"),
        ruleId: "R-2.3",
        message: `region "${def.id}" declares bounds [${b.minX}..${b.maxX}] x [${b.minZ}..${b.maxZ}] but R-2.3 fixes region ${def.regionIndex} to the ${extent} x ${extent} m extent centred on origin (${expected.minX}..${expected.maxX}) — a different footprint is a different arena, not a content choice.`,
      });
    }
  }

  // `R-2.5` — the MVP ground plane is 0.
  if (def.floorY !== 0) {
    issues.push({
      file,
      field: at("floorY"),
      ruleId: "R-2.5",
      message: `region "${def.id}" declares floorY ${def.floorY}; R-2.5 fixes the MVP ground plane at 0, and 07 §2.2 marks floorY "always 0 in MVP".`,
    });
  }

  // `R-2.4` — the wall must be positive; a zero-height wall blocks nothing.
  if (!finite(def.wallHeightM) || !(def.wallHeightM > 0)) {
    issues.push({
      file,
      field: at("wallHeightM"),
      ruleId: "R-2.4",
      message: `region "${def.id}" declares wallHeightM ${def.wallHeightM}; R-2.4's boundary is a hard wall, so a non-positive height means no unit is ever stopped at the arena edge.`,
    });
  }

  // `R-2.5` / 07 §4.4 — platform tops, elevation ceiling and enemy reachability.
  for (let i = 0; i < def.elevation.length; i += 1) {
    const platform = def.elevation[i]!;
    const a = platform.aabb;
    if (a.maxY > MAX_ELEVATION_M) {
      issues.push({
        file,
        field: at(`elevation[${i}].aabb.maxY`),
        ruleId: "R-2.5",
        message: `platform "${platform.id}" tops out at ${a.maxY}m, above MAX_ELEVATION_M (${MAX_ELEVATION_M}m) — R-2.5 bounds the world's vertical range there, so a surface above it is unreachable by construction.`,
      });
    }
    if (!(a.minX < a.maxX) || !(a.minZ < a.maxZ) || !(a.minY < a.maxY)) {
      issues.push({
        file,
        field: at(`elevation[${i}].aabb`),
        ruleId: "R-2.5",
        message: `platform "${platform.id}" has a degenerate AABB (min not strictly below max on every axis) — a zero-thickness platform has no walkable footprint, so sampleGroundHeight could never return its top.`,
      });
    }
    if (
      a.minX < def.bounds.minX ||
      a.maxX > def.bounds.maxX ||
      a.minZ < def.bounds.minZ ||
      a.maxZ > def.bounds.maxZ
    ) {
      issues.push({
        file,
        field: at(`elevation[${i}].aabb`),
        ruleId: "R-2.4",
        message: `platform "${platform.id}" extends outside the region bounds ([${def.bounds.minX}..${def.bounds.maxX}] x [${def.bounds.minZ}..${def.bounds.maxZ}]) — 07 §3.2 requires every AABB within bounds, and a platform beyond the wall is geometry the player can never legally occupy.`,
      });
    }
    // D-133 / 07 §3.2 — a ramp names the direction it rises toward; a flat platform
    // names none, so the field cannot disagree with `isRamp`.
    if (platform.isRamp !== (platform.riseAxis !== undefined)) {
      issues.push({
        file,
        field: at(`elevation[${i}].riseAxis`),
        ruleId: "R-2.5",
        message: platform.isRamp
          ? `ramp "${platform.id}" declares no riseAxis — sampleGroundHeight needs the direction the slope rises toward (+x, -x, +z or -z) and will not guess it from the footprint.`
          : `platform "${platform.id}" is flat but declares riseAxis "${platform.riseAxis}" — only a ramp has a rise direction.`,
      });
    }
    if (!platform.enemyReachable) {
      issues.push({
        file,
        field: at(`elevation[${i}].enemyReachable`),
        ruleId: "R-11.8",
        message: `platform "${platform.id}" declares enemyReachable: false, but 07 §4.4's MVP rule is that every walkable surface is enemy-reachable — a false flag here would silently enable the anti-cheese spawn bias without the region author having made that design decision (07 §Deferred item 1).`,
      });
    }
  }

  // `R-2.5` / 07 §5.1 — the blocking/step classifier, held from both sides.
  for (let i = 0; i < def.obstacles.length; i += 1) {
    const obstacle = def.obstacles[i]!;
    const a = obstacle.aabb;
    const height = a.maxY - a.minY;
    if (!(a.minX < a.maxX) || !(a.minZ < a.maxZ) || !(a.minY < a.maxY)) {
      issues.push({
        file,
        field: at(`obstacles[${i}].aabb`),
        ruleId: "R-2.7",
        message: `obstacle "${obstacle.id}" has a degenerate AABB (min not strictly below max on every axis) — R-2.7's collision primitive is a real box, and a zero-thickness one can never be intersected.`,
      });
      continue;
    }
    if (
      a.minX < def.bounds.minX ||
      a.maxX > def.bounds.maxX ||
      a.minZ < def.bounds.minZ ||
      a.maxZ > def.bounds.maxZ
    ) {
      issues.push({
        file,
        field: at(`obstacles[${i}].aabb`),
        ruleId: "R-2.4",
        message: `obstacle "${obstacle.id}" extends outside the region bounds — 07 §3.2's check requires every obstacle AABB within bounds, and geometry past the wall is unreachable by the player.`,
      });
    }
    // `07` §5.1: blocking = taller than MAX_STEP_HEIGHT_M; step = at or below it.
    const isBlocking = height > MAX_STEP_HEIGHT_M;
    if (isBlocking && !obstacle.blocksMovement) {
      issues.push({
        file,
        field: at(`obstacles[${i}].blocksMovement`),
        ruleId: "R-2.5",
        message: `obstacle "${obstacle.id}" is ${height}m tall (above MAX_STEP_HEIGHT_M ${MAX_STEP_HEIGHT_M}m) so 07 §5.1 classifies it a blocking obstacle, but it declares blocksMovement: false — the player cannot auto-step a barrier that tall, so it would be indistinguishable from open ground while still occupying space.`,
      });
    }
    if (!isBlocking && obstacle.blocksMovement) {
      issues.push({
        file,
        field: at(`obstacles[${i}].blocksMovement`),
        ruleId: "R-2.5",
        message: `obstacle "${obstacle.id}" is ${height}m tall (at or below MAX_STEP_HEIGHT_M ${MAX_STEP_HEIGHT_M}m) so 07 §5.1 classifies it a step obstacle, but it declares blocksMovement: true — R-2.5 says the player auto-steps at that height, so the flag contradicts the rule and one of the two is wrong.`,
      });
    }
    // `07` §5.1's defaults: LoS and projectile blocking follow the same split.
    if (
      isBlocking &&
      !obstacle.id.startsWith("pond_") &&
      !(obstacle.blocksLineOfSight && obstacle.blocksProjectiles)
    ) {
      issues.push({
        file,
        field: at(`obstacles[${i}].blocksLineOfSight`),
        ruleId: "R-5.7",
        message: `obstacle "${obstacle.id}" is a blocking obstacle (${height}m) but declares blocksLineOfSight ${obstacle.blocksLineOfSight} / blocksProjectiles ${obstacle.blocksProjectiles}; 07 §5.1 defaults both to true on a blocking obstacle, and a solid rock that stops movement while letting shots and sight through is not what the region intends.`,
      });
    }
  }

  // `R-13.8` — the region places the hazard set its index is mapped to.
  // The expectation is a single keyed record (kind + count together), so neither
  // the count nor the kind is derived by comparing the record's own values.
  // `R-13.8` is Verdant Wilds' mapping; another map checks its own (`R-26.3`).
  const expectation =
    def.mapId === "map_verdant_wilds"
      ? HAZARD_EXPECTATION_BY_REGION_INDEX.get(def.regionIndex)
      : undefined;
  if (expectation !== undefined) {
    const actualCount = def.hazards.length;
    if (actualCount !== expectation.count) {
      issues.push({
        file,
        field: at("hazards"),
        ruleId: "R-13.8",
        message: `region "${def.id}" places ${actualCount} hazard(s); R-13.8's mapping gives region ${def.regionIndex} ${expectation.description} — placement is pure data, so a different set means the region's authored hazards have drifted from the rule.`,
      });
    }
    for (let i = 0; i < def.hazards.length; i += 1) {
      const hazard = def.hazards[i]!;
      // Membership via a keyed set, not a comparison against `hazard.kind`
      // (`10` §9 NS-1: no discriminator branch outside a registry).
      if (!expectation.kinds.has(hazard.kind)) {
        issues.push({
          file,
          field: at(`hazards[${i}].kind`),
          ruleId: "R-13.8",
          message: `region "${def.id}" places hazard "${hazard.id}" of kind "${hazard.kind}"; R-13.8 gives region ${def.regionIndex} ${expectation.description} — 07 §6.6 fixes the region-to-hazard mapping and no system may contain a region check to correct it.`,
        });
      }
      if (hazard.mapId !== def.mapId) {
        issues.push({
          file,
          field: at(`hazards[${i}].mapId`),
          ruleId: "R-13.8",
          message: `region "${def.id}" places hazard "${hazard.id}" whose mapId is "${hazard.mapId}", not the region's own "${def.mapId}" — 11 §5.13 requires a hazard referenced by a region to carry that region's map, so a cross-map reference would load geometry authored for another arena.`,
        });
      }
    }
  }

  // `R-13.4` / `R-1.4` — portal count, clearance and reachability. Whether a
  // kind bears a portal is a keyed lookup, never a comparison on `kind` (NS-1).
  const isWaveRegion = KIND_BEARS_PORTAL[def.kind];
  if (isWaveRegion) {
    if (def.portalAnchors.length !== 1) {
      issues.push({
        file,
        field: at("portalAnchors"),
        ruleId: "R-13.4",
        message: `region "${def.id}" is a ${def.kind} region and declares ${def.portalAnchors.length} portal anchor(s); R-13.4 allows exactly one active portal per region, so a wave region must author exactly one anchor.`,
      });
    }
  } else if (def.portalAnchors.length !== 0) {
    issues.push({
      file,
      field: at("portalAnchors"),
      ruleId: "R-1.4",
      message: `region "${def.id}" is the final-boss region and declares ${def.portalAnchors.length} portal anchor(s); R-1.4 makes region 3 the final region, so it has no portal and 07 §9.1 states "Region 3 has no portal".`,
    });
  }

  // `R-13.4` — the clearance floor, from EVERY spawn anchor. The rule is the
  // reason this validator exists (`07` §9.2 makes it a load-time obligation).
  const minClearSq = PORTAL_MIN_ENEMY_CLEAR_M * PORTAL_MIN_ENEMY_CLEAR_M;
  for (let p = 0; p < def.portalAnchors.length; p += 1) {
    const portal = def.portalAnchors[p]!;
    if (
      portal.x < def.bounds.minX ||
      portal.x > def.bounds.maxX ||
      portal.z < def.bounds.minZ ||
      portal.z > def.bounds.maxZ
    ) {
      issues.push({
        file,
        field: at(`portalAnchors[${p}]`),
        ruleId: "R-13.4",
        message: `portal anchor (${portal.x}, ${portal.z}) lies outside the region bounds ([${def.bounds.minX}..${def.bounds.maxX}] x [${def.bounds.minZ}..${def.bounds.maxZ}]) — 07 §9.2 requires the anchor inside bounds and on walkable ground, and a portal beyond the wall can never be reached.`,
      });
    }
    for (let s = 0; s < def.spawnAnchors.length; s += 1) {
      const spawn = def.spawnAnchors[s]!;
      // Compare squared distances so the check needs no sqrt and cannot be
      // affected by a floating-point square root (`AGENTS.md` §4).
      if (distSqXZ(portal, spawn) < minClearSq) {
        const dx = portal.x - spawn.x;
        const dz = portal.z - spawn.z;
        const d = Math.sqrt(dx * dx + dz * dz);
        issues.push({
          file,
          field: at(`portalAnchors[${p}]`),
          ruleId: "R-13.4",
          message: `portal anchor (${portal.x}, ${portal.z}) is ${d.toFixed(3)}m from spawn anchor ${s} (${spawn.x}, ${spawn.z}), below PORTAL_MIN_ENEMY_CLEAR_M (${PORTAL_MIN_ENEMY_CLEAR_M}m) — R-13.4 requires the anchor at least that far from ANY spawn anchor, so the portal could spawn on top of an enemy spawn point.`,
        });
      }
    }
  }

  // `R-11.15` — anchors inside the arena; an anchor outside bounds is unreachable.
  for (let s = 0; s < def.spawnAnchors.length; s += 1) {
    const spawn = def.spawnAnchors[s]!;
    if (
      spawn.x < def.bounds.minX ||
      spawn.x > def.bounds.maxX ||
      spawn.z < def.bounds.minZ ||
      spawn.z > def.bounds.maxZ
    ) {
      issues.push({
        file,
        field: at(`spawnAnchors[${s}]`),
        ruleId: "R-11.15",
        message: `spawn anchor (${spawn.x}, ${spawn.z}) lies outside the region bounds — R-11.15 makes anchors a fallback spawn position, and the anchor fallback can never legally place a unit beyond the wall (07 §3, profile validator).`,
      });
    }
  }

  // `R-13.5` — the player start is inside the arena.
  if (
    def.playerStart.x < def.bounds.minX ||
    def.playerStart.x > def.bounds.maxX ||
    def.playerStart.z < def.bounds.minZ ||
    def.playerStart.z > def.bounds.maxZ
  ) {
    issues.push({
      file,
      field: at("playerStart"),
      ruleId: "R-13.5",
      message: `playerStart (${def.playerStart.x}, ${def.playerStart.z}) lies outside the region bounds — R-13.5 places the player here on entry, so an out-of-bounds start would drop the player through the boundary wall.`,
    });
  }

  // `R-13.6` / `R-1.5` — bossArena exists exactly for the final-boss region.
  // Keyed lookup, never a comparison on `kind` (NS-1).
  const isFinalBoss = KIND_HAS_BOSS_ARENA[def.kind];
  if (isFinalBoss && def.bossArena === undefined) {
    issues.push({
      file,
      field: at("bossArena"),
      ruleId: "R-13.6",
      message: `region "${def.id}" is kind final_boss but declares no bossArena — R-13.6's trigger radius has nowhere to live, so the final boss encounter could never be entered and the run could not reach victory.`,
    });
  }
  if (!isFinalBoss && def.bossArena !== undefined) {
    issues.push({
      file,
      field: at("bossArena"),
      ruleId: "R-1.5",
      message: `region "${def.id}" is kind "${def.kind}" but declares a bossArena; 07 §2.2 marks the field "final_boss kind only", and a boss arena on a wave region would arm a trigger the stage machine never reads.`,
    });
  }
  if (def.bossArena !== undefined) {
    if (def.bossArena.triggerRadiusM !== BOSS_TRIGGER_RADIUS_M) {
      issues.push({
        file,
        field: at("bossArena.triggerRadiusM"),
        ruleId: "R-13.6",
        message: `region "${def.id}" declares bossArena.triggerRadiusM ${def.bossArena.triggerRadiusM}m, but R-13.6 fixes BOSS_TRIGGER_RADIUS_M at ${BOSS_TRIGGER_RADIUS_M}m — the trigger distance is a rulebook number, so a per-region override is a balance change, not content.`,
      });
    }
    if (!(def.bossArena.triggerRadiusM > PORTAL_ACTIVATION_RADIUS_M)) {
      issues.push({
        file,
        field: at("bossArena.triggerRadiusM"),
        ruleId: "R-13.6",
        message: `region "${def.id}" declares a boss trigger radius (${def.bossArena.triggerRadiusM}m) no larger than the portal activation radius (${PORTAL_ACTIVATION_RADIUS_M}m) — a trigger that tight would fire before the player could react on entry.`,
      });
    }
  }
}

/**
 * Validate the map and all three regions as one set.
 *
 * The set-level half carries the checks no single record can see:
 * `R-13.1`'s `regionOrder`, each region's containment in the map's bounds, the
 * region↔map back-reference, and the hazard super-set.
 *
 * @param map the `MapDef`.
 * @param regions the three region records, each paired with its file.
 */
/** What differs between maps in {@link validateMapAndRegions}: the order it is held to and where it is authored. */
export interface MapProfile {
  readonly mapFile: string;
  readonly orderRuleId: string;
  readonly expectedOrder: readonly RegionKey[];
}

const VERDANT_PROFILE: MapProfile = {
  mapFile: "content/maps/verdant_wilds/map.ts",
  orderRuleId: "R-13.1",
  expectedOrder: VERDANT_REGION_ORDER,
};

export function validateMapAndRegions(
  map: MapDef,
  regions: readonly RegionSource[],
  profile: MapProfile = VERDANT_PROFILE,
): RegionContentIssue[] {
  const issues: RegionContentIssue[] = [];
  const mapFile = profile.mapFile;
  const orderRuleId = profile.orderRuleId;
  const expectedOrder = profile.expectedOrder;

  for (const source of regions) {
    validateRegion(source, issues);
  }

  // `R-13.1` — the order is exactly the three ids, in classic order.
  if (map.regionOrder.length !== expectedOrder.length) {
    issues.push({
      file: mapFile,
      field: "regionOrder",
      ruleId: orderRuleId,
      message: `map declares ${map.regionOrder.length} region(s) in regionOrder; R-13.1 fixes the MVP at exactly three (${expectedOrder.join(", ")}).`,
    });
  }
  for (let i = 0; i < expectedOrder.length; i += 1) {
    const expected = expectedOrder[i]!;
    if (map.regionOrder[i] !== expected) {
      issues.push({
        file: mapFile,
        field: `regionOrder[${i}]`,
        ruleId: orderRuleId,
        message: `regionOrder[${i}] is "${String(map.regionOrder[i])}"; R-13.1's classic order puts "${expected}" at position ${i + 1} — 07 §2.1 makes regionOrder the only field the sim reads for progression, so a wrong order runs the regions out of sequence.`,
      });
    }
  }

  // `R-13.1` — every ordered id resolves to a record, and every record is listed.
  for (const id of map.regionOrder) {
    if (!map.regions.has(id)) {
      issues.push({
        file: mapFile,
        field: `regions["${id}"]`,
        ruleId: "R-13.1",
        message: `regionOrder names "${id}" but the region map has no entry for it — the run would fail to load its own start region.`,
      });
    }
  }
  for (const source of regions) {
    if (!map.regionOrder.includes(source.def.id)) {
      issues.push({
        file: source.file,
        field: `${source.def.id}`,
        ruleId: "R-13.1",
        message: `region "${source.def.id}" is authored but absent from the map's regionOrder — an orphan region is unreachable in a Classic run (11 §5.17's "no orphan regions" clause).`,
      });
    }
  }

  // `R-13.1` / `R-2.3` — each region's bounds lie within the map's own bounds.
  for (const source of regions) {
    const r = source.def.bounds;
    const m = map.bounds;
    if (r.minX < m.minX || r.maxX > m.maxX || r.minZ < m.minZ || r.maxZ > m.maxZ) {
      issues.push({
        file: source.file,
        field: `${source.def.id}.bounds`,
        ruleId: "R-2.3",
        message: `region "${source.def.id}" bounds ([${r.minX}..${r.maxX}] x [${r.minZ}..${r.maxZ}]) are not contained in the map's bounds ([${m.minX}..${m.maxX}] x [${m.minZ}..${m.maxZ}]) — 11 §5.17 requires every region inside the map footprint.`,
      });
    }
    if (source.def.mapId !== map.id) {
      issues.push({
        file: source.file,
        field: `${source.def.id}.mapId`,
        ruleId: "R-13.1",
        message: `region "${source.def.id}" declares mapId "${source.def.mapId}" but is loaded against map "${map.id}" — a region from another map would bring geometry authored for a different arena.`,
      });
    }
  }

  // `R-13.1` — `startRegionId` is a real region on this map.
  if (!map.regions.has(map.startRegionId)) {
    issues.push({
      file: mapFile,
      field: "startRegionId",
      ruleId: "R-13.1",
      message: `map declares startRegionId "${map.startRegionId}" which is not among its regions — a Classic run would have no region to enter.`,
    });
  }

  // `R-13.8` — every hazard a region places is in the map's declared super-set.
  for (const source of regions) {
    for (let i = 0; i < source.def.hazards.length; i += 1) {
      const hazard = source.def.hazards[i]!;
      let declared = false;
      for (const m of map.hazards) {
        if (m.id === hazard.id) {
          declared = true;
          break;
        }
      }
      if (!declared) {
        issues.push({
          file: source.file,
          field: `${source.def.id}.hazards[${i}]`,
          ruleId: "R-13.8",
          message: `region "${source.def.id}" places hazard "${hazard.id}" which the map does not declare in its hazardIds super-set — 11 §5.17 makes the map's list the super-set of every region's, so an undeclared hazard is a dangling reference.`,
        });
      }
    }
  }

  return issues;
}

/**
 * Assert a map and its regions are valid, throwing a named multi-line diagnostic
 * listing every failure (`11` §2 (11.2.2): *"Invalid content fails fast and loudly"*).
 */
export function assertValidMapAndRegions(map: MapDef, regions: readonly RegionSource[]): void {
  const issues = validateMapAndRegions(map, regions);
  if (issues.length === 0) return;
  const lines = issues.map(
    (issue) => `  ${issue.file}: "${issue.field}" violates ${issue.ruleId} — ${issue.message}`,
  );
  throw new Error(
    `content/maps/verdant_wilds: ${issues.length} validation failure(s) (AGENTS.md §4: a failure names the file, the field and the rule ID):\n${lines.join("\n")}`,
  );
}

export type { RegionKind };
