/**
 * `sim/ai/elite-skills` — the skills an elite fights with besides its melee hit (D-685;
 * content in `content/enemies/elites/skills`).
 *
 * An elite stands on a base archetype and, when its (elite, base) pair has a skill, uses it on a
 * cooldown: it stops, **telegraphs** for the whole wind-up, **moves** through the active window and
 * recovers, then goes back to fighting as its base does. Three kinds move the body:
 *
 * - `dash` — a line the elite locked through the second half of the wind-up; a player the swept
 *   body touches is hit once (a Gloomimp's Lunge, an Obsidian Brute's Shoulder Charge);
 * - `leap` — a jump onto the player's marked position, a circle slam where it lands (a Flitfiend's
 *   Pounce, Thunderhorn's Thunder Stomp);
 * - `hop` — a retreat away from the player that fights for range (a Bogcaster's Backstep).
 *
 * **State lives in what is already hashed.** The elite's `EnemyAiRecord` carries the whole
 * machine: `behaviourMemory` is `phase × 10⁷ + readyTick` (phase 0 idle, 1 wind-up, 2 active,
 * 3 recovery; an elite on a base whose module keeps no memory of its own, which is every base a
 * skill is assigned to), and the three committed-attack timers count the windows
 * (`fuseTicksLeft` the wind-up, `activeTicksLeft`, `recoveryTicksLeft`), so `isCommitted` roots the
 * elite for the whole skill and no melee wind-up can start inside it. The wind-up uses the fuse
 * timer rather than `windupTicksLeft` because the attack driver resolves a melee hit when that one
 * runs out. The locked line and landing are a pure function of positions at the lock, kept in a
 * per-world side table that every move rewrites; they are not hashed (the positions they move are).
 *
 * **Intent vs application.** This is not a behaviour module: a module returns intent on the think
 * cadence, and a dash needs per-tick control of the body. The system runs from `EnemyAttackSystem`
 * (order 210), after the AI's timers ticked and before the attack driver gates a melee wind-up, and
 * writes the transform through the same slide the AI uses.
 *
 * The skill kind is dispatched through {@link SKILL_KINDS}, a `kind`-keyed table (`AGENTS.md` §3).
 * Everything is tick-counted; there is no clock and no random draw.
 */

import { idx, type EntityHandle } from "@/core/ecs";
import { ARCHETYPE_STATS, ENEMY_DEFS } from "@/content/enemies";
import {
  eliteSkillFor,
  variantSkillFor,
  type EliteSkillDef,
  type EliteSkillKind,
} from "@/content/enemies/elites";
import { PLAYER_CAPSULE_RADIUS_M } from "@/content/player";
import { loadRegion } from "@/content/maps";
import type { Sim } from "../bootstrap";
import {
  baseArchetypeCode,
  eliteDamage,
  eliteDefForArchetypeCode,
  isActive,
  type HealthRecord,
  type StatusStore,
} from "../combat";
import {
  enemyMoveBackend,
  enemySolidsFor,
  slideXZ,
  type Bounds,
  type RegionGeometry,
  type SlideOut,
  type SolidSet,
} from "../world";
import { LIVING_PLAYER_SCRATCH, collectLivingPlayers } from "../player";
import { goddessAimPoint, hurtGoddessBySkill } from "../defense/pull";
import { isCommitted, secondsToTicks, type EnemyAiRecord } from "./enemy-ai-core";
import { aiRecordsFor } from "./enemy-ai-registry";
import { resolveMeleeAttack } from "./enemy-attack-executor";

/** The phase of a skill in flight, decoded from `behaviourMemory`. */
const IDLE = 0;
const WINDUP = 1;
const ACTIVE = 2;
const RECOVERY = 3;

/** `behaviourMemory = phase × STRIDE + readyTick`; a run is far shorter than `STRIDE` ticks. */
const STRIDE = 10_000_000;

/** The most living players a dash tests; one bit of the hit mask each. */
const MAX_PLAYERS = 30;

/** The elite codes start at the number of plain archetypes. */
const PLAIN_CODES = ENEMY_DEFS.length;

// ---------------------------------------------------------------------------
// The skill of an archetype code.
// ---------------------------------------------------------------------------

/**
 * D-686: a plain Breaker or Wisp of a defense run is told from the plain bulwark and skitter by its
 * spawn-anchor flag, not its code; the skill code adds this to the plain code to name it.
 */
export const VARIANT_CODE_BASE = 1_000_000;

/** The code a skill lookup uses for the enemy at `slot`: its own, or the variant's. */
export function skillCodeAt(sim: Sim, slot: number, code: number): number {
  if (sim.defense === undefined || !(code >= 0 && code < PLAIN_CODES)) return code;
  const store = sim.world.stores.byName.get("Enemy") as
    { get?(index: number): Record<string, number> | undefined } | undefined;
  return store?.get?.(slot)?.["spawnAnchorIdx"] === 1 ? VARIANT_CODE_BASE + code : code;
}

const SKILL_BY_CODE = new Map<number, EliteSkillDef | null>();

/** The skill the elite encoded in `code` uses on its base archetype, or `undefined`. */
export function eliteSkillOfCode(code: number): EliteSkillDef | undefined {
  if (code >= VARIANT_CODE_BASE) {
    const base = ENEMY_DEFS[code - VARIANT_CODE_BASE];
    return base === undefined ? undefined : variantSkillFor(base.id);
  }
  if (!(code >= PLAIN_CODES)) return undefined;
  const cached = SKILL_BY_CODE.get(code);
  if (cached !== undefined) return cached === null ? undefined : cached;
  const elite = eliteDefForArchetypeCode(code);
  const base = ENEMY_DEFS[baseArchetypeCode(code)];
  const skill =
    elite === undefined || base === undefined ? undefined : eliteSkillFor(elite.id, base.id);
  SKILL_BY_CODE.set(code, skill ?? null);
  return skill;
}

// ---------------------------------------------------------------------------
// Per-world side table: the locked line, the marked landing, who was hit.
// ---------------------------------------------------------------------------

interface SkillLocks {
  dirX: number[];
  dirZ: number[];
  landX: number[];
  landZ: number[];
  startX: number[];
  startZ: number[];
  hit: number[];
}

const LOCKS = new WeakMap<object, SkillLocks>();

function locksOf(world: object): SkillLocks {
  let locks = LOCKS.get(world);
  if (locks === undefined) {
    locks = { dirX: [], dirZ: [], landX: [], landZ: [], startX: [], startZ: [], hit: [] };
    LOCKS.set(world, locks);
  }
  return locks;
}

// ---------------------------------------------------------------------------
// Reads.
// ---------------------------------------------------------------------------

interface TransformView {
  get(index: number): Record<string, number> | undefined;
  moveTo?(index: number, x: number, z: number): void;
  setFacing?(index: number, facingX: number, facingZ: number): void;
}

interface EnemyMoveEnv {
  readonly solids: SolidSet;
  readonly bounds: Bounds;
  readonly region: RegionGeometry;
}

const envByRegion = new WeakMap<object, EnemyMoveEnv>();

function moveEnvOf(world: Sim["world"]): EnemyMoveEnv | undefined {
  const stage = world.stage as { readonly regionId?: string } | undefined;
  if (stage?.regionId === undefined) return undefined;
  const region = loadRegion(stage.regionId as Parameters<typeof loadRegion>[0]);
  if (region === undefined) return undefined;
  let env = envByRegion.get(region);
  if (env === undefined) {
    env = { solids: enemySolidsFor(region), bounds: region.bounds, region };
    envByRegion.set(region, env);
  }
  return env;
}

const slideOut: SlideOut = { x: 0, z: 0 };

/** Where an elite standing at `(fromX, fromZ)` ends a straight move to `(toX, toZ)`, into `slideOut`. */
function slideTo(
  env: EnemyMoveEnv | undefined,
  index: number,
  record: EnemyAiRecord,
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
): SlideOut {
  if (env === undefined) {
    slideOut.x = toX;
    slideOut.z = toZ;
    return slideOut;
  }
  const backend = enemyMoveBackend();
  if (backend !== null) {
    backend.move(
      index,
      env.region,
      env.bounds,
      fromX,
      fromZ,
      toX,
      toZ,
      record.capsuleRadiusM,
      record.capsuleHeightM,
      slideOut,
    );
  } else {
    slideXZ(
      env.solids,
      env.bounds,
      fromX,
      fromZ,
      toX,
      toZ,
      record.capsuleRadiusM,
      record.capsuleHeightM,
      slideOut,
    );
  }
  return slideOut;
}

// ---------------------------------------------------------------------------
// The kinds.
// ---------------------------------------------------------------------------

/** Everything one skill step reads; one reused object, fully rewritten per call. */
interface SkillCtx {
  sim: Sim;
  record: EnemyAiRecord;
  skill: EliteSkillDef;
  transform: TransformView;
  env: EnemyMoveEnv | undefined;
  locks: SkillLocks;
  slot: number;
  /** The elite's position now. */
  x: number;
  z: number;
  /** The nearest living player. */
  targetX: number;
  targetZ: number;
  /** The damage of one hit of this skill, already scaled. */
  damage: number;
  element: string;
  activeTicks: number;
}

interface SkillBehaviour {
  /** How high the body is drawn above the floor at the top of the active window; `0` for a flat move. */
  readonly peakM: number;
  /** `1` when the body faces the way it moves, `-1` when it faces the player while it backs away. */
  readonly faceSign: number;
  /** Every wind-up tick while the aim still tracks the player (the first half). */
  track(ctx: SkillCtx): void;
  /** The tick the wind-up ends: fix what the active window needs. */
  begin(ctx: SkillCtx): void;
  /** Each active tick, the first included. `index` counts from 0. */
  step(ctx: SkillCtx, index: number): void;
  /** The tick the active window has passed. */
  end(ctx: SkillCtx): void;
  /**
   * The telegraph of the wind-up: where it is drawn, its facing, reach and second size. Written
   * to `out`; a circle's `yaw` is not read.
   */
  telegraph(ctx: SkillCtx, out: SkillTelegraph): void;
}

/** One wind-up's telegraph geometry, as `fillAttackRows` publishes it. */
export interface SkillTelegraph {
  key: string;
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
  reachM: number;
  shape: number;
  startTick: number;
  endTick: number;
}

function aimToward(ctx: SkillCtx, away: boolean): void {
  const dx = ctx.targetX - ctx.x;
  const dz = ctx.targetZ - ctx.z;
  const len = Math.sqrt(dx * dx + dz * dz);
  const l = ctx.locks;
  if (len > 1e-6) {
    const s = away ? -1 : 1;
    l.dirX[ctx.slot] = (s * dx) / len;
    l.dirZ[ctx.slot] = (s * dz) / len;
  } else if (l.dirX[ctx.slot] === undefined) {
    l.dirX[ctx.slot] = 0;
    l.dirZ[ctx.slot] = 1;
  }
}

const goddessPoint = { x: 0, z: 0 };
/** The bit of the hit mask that stands for the goddess. */
const GODDESS_BIT = 1 << 30;

/** Hit every living player whose position satisfies `inside`; returns nothing, enqueues damage. */
function hitPlayers(
  ctx: SkillCtx,
  inside: (px: number, pz: number) => boolean,
  onceBit: boolean,
): void {
  if (!(ctx.damage > 0)) return;
  const world = ctx.sim.world;
  // D-686: in a defense run the goddess's body is one more thing the shape can cover, once.
  if (
    ctx.sim.defense !== undefined &&
    goddessAimPoint(world, ctx.x, ctx.z, goddessPoint) &&
    (!onceBit || ((ctx.locks.hit[ctx.slot] ?? 0) & GODDESS_BIT) === 0) &&
    inside(goddessPoint.x, goddessPoint.z)
  ) {
    if (onceBit) ctx.locks.hit[ctx.slot] = (ctx.locks.hit[ctx.slot] ?? 0) | GODDESS_BIT;
    hurtGoddessBySkill(world, ctx.damage);
  }
  const lead = leadHandle(ctx.sim);
  if (lead === undefined) return;
  const total = collectLivingPlayers(world, lead as number);
  for (let i = 0; i < total && i < MAX_PLAYERS; i += 1) {
    const view = LIVING_PLAYER_SCRATCH[i]!;
    if (onceBit && ((ctx.locks.hit[ctx.slot] ?? 0) & (1 << i)) !== 0) continue;
    if (!inside(view.x, view.z)) continue;
    if (onceBit) ctx.locks.hit[ctx.slot] = (ctx.locks.hit[ctx.slot] ?? 0) | (1 << i);
    resolveMeleeAttack(
      world,
      ctx.record.handle,
      view.handle as EntityHandle,
      ctx.damage,
      ctx.element,
    );
  }
}

const DASH: SkillBehaviour = {
  peakM: 0,
  faceSign: 1,
  track(ctx): void {
    aimToward(ctx, false);
  },
  begin(ctx): void {
    ctx.locks.hit[ctx.slot] = 0;
  },
  step(ctx): void {
    const l = ctx.locks;
    const dx = l.dirX[ctx.slot] ?? 0;
    const dz = l.dirZ[ctx.slot] ?? 1;
    const step = ctx.skill.travelM / ctx.activeTicks;
    const fromX = ctx.x;
    const fromZ = ctx.z;
    const out = slideTo(
      ctx.env,
      ctx.slot,
      ctx.record,
      fromX,
      fromZ,
      fromX + dx * step,
      fromZ + dz * step,
    );
    const moved = Math.sqrt((out.x - fromX) * (out.x - fromX) + (out.z - fromZ) * (out.z - fromZ));
    ctx.transform.moveTo?.(ctx.slot, out.x, out.z);
    ctx.x = out.x;
    ctx.z = out.z;
    const half = ctx.skill.widthM / 2 + PLAYER_CAPSULE_RADIUS_M;
    hitPlayers(
      ctx,
      (px, pz) => {
        let along = (px - fromX) * dx + (pz - fromZ) * dz;
        if (along < 0) along = 0;
        if (along > moved) along = moved;
        const ex = px - (fromX + dx * along);
        const ez = pz - (fromZ + dz * along);
        return ex * ex + ez * ez <= half * half;
      },
      true,
    );
  },
  end(): void {},
  telegraph(ctx, out): void {
    out.x = ctx.x;
    out.z = ctx.z;
    out.dirX = ctx.locks.dirX[ctx.slot] ?? 0;
    out.dirZ = ctx.locks.dirZ[ctx.slot] ?? 1;
    out.reachM = ctx.skill.travelM;
    out.shape = ctx.skill.widthM;
  },
};

const LEAP: SkillBehaviour = {
  peakM: 2.2,
  faceSign: 1,
  track(ctx): void {
    aimToward(ctx, false);
    const l = ctx.locks;
    const dx = ctx.targetX - ctx.x;
    const dz = ctx.targetZ - ctx.z;
    const dist = Math.sqrt(dx * dx + dz * dz);
    const reach = dist < ctx.skill.travelM ? dist : ctx.skill.travelM;
    const dirX = l.dirX[ctx.slot] ?? 0;
    const dirZ = l.dirZ[ctx.slot] ?? 1;
    const out = slideTo(
      ctx.env,
      ctx.slot,
      ctx.record,
      ctx.x,
      ctx.z,
      ctx.x + dirX * reach,
      ctx.z + dirZ * reach,
    );
    l.landX[ctx.slot] = out.x;
    l.landZ[ctx.slot] = out.z;
  },
  begin(ctx): void {
    ctx.locks.startX[ctx.slot] = ctx.x;
    ctx.locks.startZ[ctx.slot] = ctx.z;
  },
  step(ctx, index): void {
    const l = ctx.locks;
    const t = (index + 1) / ctx.activeTicks;
    const sx = l.startX[ctx.slot] ?? ctx.x;
    const sz = l.startZ[ctx.slot] ?? ctx.z;
    const x = sx + ((l.landX[ctx.slot] ?? sx) - sx) * t;
    const z = sz + ((l.landZ[ctx.slot] ?? sz) - sz) * t;
    ctx.transform.moveTo?.(ctx.slot, x, z);
    ctx.x = x;
    ctx.z = z;
  },
  end(ctx): void {
    const reach = ctx.skill.radiusM + PLAYER_CAPSULE_RADIUS_M;
    hitPlayers(
      ctx,
      (px, pz) => {
        const dx = px - ctx.x;
        const dz = pz - ctx.z;
        return dx * dx + dz * dz <= reach * reach;
      },
      false,
    );
  },
  telegraph(ctx, out): void {
    out.x = ctx.locks.landX[ctx.slot] ?? ctx.x;
    out.z = ctx.locks.landZ[ctx.slot] ?? ctx.z;
    out.dirX = ctx.locks.dirX[ctx.slot] ?? 0;
    out.dirZ = ctx.locks.dirZ[ctx.slot] ?? 1;
    out.reachM = ctx.skill.radiusM;
    out.shape = 0;
  },
};

const HOP: SkillBehaviour = {
  peakM: 0,
  faceSign: -1,
  track(ctx): void {
    aimToward(ctx, true);
  },
  begin(): void {},
  step(ctx): void {
    const l = ctx.locks;
    const dx = l.dirX[ctx.slot] ?? 0;
    const dz = l.dirZ[ctx.slot] ?? 1;
    const step = ctx.skill.travelM / ctx.activeTicks;
    const out = slideTo(
      ctx.env,
      ctx.slot,
      ctx.record,
      ctx.x,
      ctx.z,
      ctx.x + dx * step,
      ctx.z + dz * step,
    );
    ctx.transform.moveTo?.(ctx.slot, out.x, out.z);
    ctx.x = out.x;
    ctx.z = out.z;
  },
  end(): void {},
  telegraph(ctx, out): void {
    out.x = ctx.x;
    out.z = ctx.z;
    out.dirX = ctx.locks.dirX[ctx.slot] ?? 0;
    out.dirZ = ctx.locks.dirZ[ctx.slot] ?? 1;
    out.reachM = ctx.skill.travelM;
    out.shape = 1.0;
  },
};

/** The skill kinds, by kind. Only looked up, never iterated. */
export const SKILL_KINDS: ReadonlyMap<EliteSkillKind, SkillBehaviour> = new Map<
  EliteSkillKind,
  SkillBehaviour
>([
  ["dash", DASH],
  ["leap", LEAP],
  ["hop", HOP],
]);

// ---------------------------------------------------------------------------
// The system body.
// ---------------------------------------------------------------------------

function phaseOf(memory: number): number {
  return Math.floor(memory / STRIDE);
}

function encode(phase: number, readyTick: number): number {
  return phase * STRIDE + readyTick;
}

function leadHandle(sim: Sim): EntityHandle | undefined {
  const store = sim.world.stores.byName.get("Player") as
    { forEachRow(fn: (index: number) => void): void } | undefined;
  if (store === undefined) return undefined;
  let found: EntityHandle | undefined;
  store.forEachRow((index) => {
    if (found === undefined) found = index as EntityHandle;
  });
  return found;
}

const ctxScratch: SkillCtx = {
  sim: undefined as unknown as Sim,
  record: undefined as unknown as EnemyAiRecord,
  skill: undefined as unknown as EliteSkillDef,
  transform: undefined as unknown as TransformView,
  env: undefined,
  locks: undefined as unknown as SkillLocks,
  slot: 0,
  x: 0,
  z: 0,
  targetX: 0,
  targetZ: 0,
  damage: 0,
  element: "Physical",
  activeTicks: 1,
};

/**
 * Drive every elite's skill one tick. Called by `EnemyAttackSystem` before it gates a melee
 * wind-up, so an elite that starts a skill this tick cannot also start a melee swing.
 */
export function runEliteSkills(sim: Sim): void {
  const world = sim.world;
  const enemyStore = world.stores.byName.get("Enemy") as
    { archetypeCodeAt?(index: number): number | undefined } | undefined;
  if (enemyStore?.archetypeCodeAt === undefined) return;
  const records = aiRecordsFor(world);
  const transform = world.stores.byName.get("Transform") as TransformView | undefined;
  if (transform === undefined) return;
  const lead = leadHandle(sim);
  if (lead === undefined) return;
  const health = world.stores.byName.get("Health") as
    { peek(handle: EntityHandle): HealthRecord | undefined } | undefined;
  const statuses = world.stores.byName.get("StatusEffects") as StatusStore | undefined;
  const tick = world.tick;
  let env: EnemyMoveEnv | undefined;
  let envResolved = false;
  let locks: SkillLocks | undefined;

  for (let slot = 0; slot < records.length; slot += 1) {
    const record = records[slot];
    if (record === undefined || idx(record.handle) !== slot) continue;
    const plainCode = enemyStore.archetypeCodeAt(slot);
    if (plainCode === undefined) continue;
    const code = skillCodeAt(sim, slot, plainCode);
    const skill = eliteSkillOfCode(code);
    if (skill === undefined) continue;
    const self = health?.peek(record.handle);
    if (self !== undefined && !isActive(self, tick)) {
      record.behaviourMemory = 0;
      continue;
    }
    const row = transform.get(slot);
    if (row === undefined) continue;
    const behaviour = SKILL_KINDS.get(skill.kind);
    if (behaviour === undefined) continue;

    if (!envResolved) {
      env = moveEnvOf(world);
      envResolved = true;
    }
    locks ??= locksOf(world);

    const memory = record.behaviourMemory;
    const phase = phaseOf(memory);
    const ready = memory - phase * STRIDE;
    const locked = statuses !== undefined && statuses.isActionLocked(record.handle, tick);

    // Where the elite is and whom it fights.
    const total = collectLivingPlayers(world, lead as number);
    if (total === 0) continue;
    let best = Infinity;
    let tx = 0;
    let tz = 0;
    const ex = row["x"] ?? 0;
    const ez = row["z"] ?? 0;
    for (let i = 0; i < total; i += 1) {
      const v = LIVING_PLAYER_SCRATCH[i]!;
      const d = (v.x - ex) * (v.x - ex) + (v.z - ez) * (v.z - ez);
      if (d < best) {
        best = d;
        tx = v.x;
        tz = v.z;
      }
    }

    // D-686: in a defense run the goddess is a target too, and the nearer one is fought.
    if (goddessAimPoint(world, ex, ez, goddessPoint)) {
      const gd =
        (goddessPoint.x - ex) * (goddessPoint.x - ex) +
        (goddessPoint.z - ez) * (goddessPoint.z - ez);
      if (gd < best) {
        best = gd;
        tx = goddessPoint.x;
        tz = goddessPoint.z;
      }
    }

    // A skill in flight is dropped by a stun or a freeze; the cooldown stands.
    if (phase !== IDLE && locked) {
      record.fuseTicksLeft = 0;
      record.activeTicksLeft = 0;
      record.recoveryTicksLeft = 0;
      record.windupTicksTotal = 0;
      if (record.aggro === "ATTACK") record.aggro = "CHASE";
      record.behaviourMemory = encode(IDLE, tick + secondsToTicks(skill.cooldownS));
      continue;
    }

    const ctx = ctxScratch;
    ctx.sim = sim;
    ctx.record = record;
    ctx.skill = skill;
    ctx.transform = transform;
    ctx.env = env;
    ctx.locks = locks;
    ctx.slot = slot;
    ctx.x = ex;
    ctx.z = ez;
    ctx.targetX = tx;
    ctx.targetZ = tz;
    ctx.activeTicks = Math.max(1, secondsToTicks(skill.activeS));

    if (phase === IDLE) {
      if (memory === 0) {
        // First sight: the opening delay, staggered by slot so a pack does not open together.
        record.behaviourMemory = tick + secondsToTicks(skill.initialDelayS) + (slot % 7);
        continue;
      }
      if (tick < ready || locked || isCommitted(record)) continue;
      if (record.aggro !== "CHASE" && record.aggro !== "RANGED_KITE" && record.aggro !== "ATTACK") {
        continue;
      }
      const dist = Math.sqrt(best);
      if (dist < skill.minRangeM || dist > skill.maxRangeM) continue;
      // Begin the wind-up.
      const windup = Math.max(1, secondsToTicks(skill.windupS));
      record.fuseTicksLeft = windup;
      record.windupTicksTotal = windup;
      record.aggro = "ATTACK";
      record.behaviourMemory = encode(WINDUP, ready);
      behaviour.track(ctx);
      faceAlong(ctx);
      continue;
    }

    if (phase === WINDUP) {
      if (record.fuseTicksLeft > 0) {
        // The aim tracks through the first half and holds through the second.
        if (record.fuseTicksLeft * 2 > record.windupTicksTotal) behaviour.track(ctx);
        faceAlong(ctx);
        continue;
      }
      // The wind-up is over: the active window opens this tick.
      stampDamage(ctx, code);
      behaviour.begin(ctx);
      record.activeTicksLeft = ctx.activeTicks;
      record.windupTicksTotal = 0;
      record.behaviourMemory = encode(ACTIVE, ready);
      behaviour.step(ctx, 0);
      faceAlong(ctx);
      continue;
    }

    if (phase === ACTIVE) {
      stampDamage(ctx, code);
      if (record.activeTicksLeft > 0) {
        behaviour.step(ctx, ctx.activeTicks - record.activeTicksLeft);
        faceAlong(ctx);
        continue;
      }
      // The window has passed: land, then recover.
      behaviour.end(ctx);
      record.recoveryTicksLeft = Math.max(1, secondsToTicks(skill.recoveryS));
      record.behaviourMemory = encode(RECOVERY, ready);
      continue;
    }

    // RECOVERY
    if (record.recoveryTicksLeft > 0) continue;
    if (record.aggro === "ATTACK") record.aggro = "CHASE";
    record.behaviourMemory = encode(IDLE, tick + secondsToTicks(skill.cooldownS));
  }
}

/** Face the way the skill is aimed: the transform's facing is what the model turns by. */
function faceAlong(ctx: SkillCtx): void {
  const dx = ctx.locks.dirX[ctx.slot];
  const dz = ctx.locks.dirZ[ctx.slot];
  if (dx === undefined || dz === undefined) return;
  // A hop faces the player while it moves away from them.
  const sign = SKILL_KINDS.get(ctx.skill.kind)?.faceSign ?? 1;
  ctx.transform.setFacing?.(ctx.slot, sign * dx, sign * dz);
}

/** The damage of one hit of the skill: `damageMult` of the elite's own per-hit damage. */
function stampDamage(ctx: SkillCtx, code: number): void {
  const variant = code >= VARIANT_CODE_BASE;
  const base = ENEMY_DEFS[variant ? code - VARIANT_CODE_BASE : baseArchetypeCode(code)];
  const elite = variant ? undefined : eliteDefForArchetypeCode(code);
  const stat = base === undefined ? undefined : ARCHETYPE_STATS.get(base.id);
  const own =
    ctx.record.damage ??
    (elite === undefined || stat === undefined
      ? (stat?.damage ?? 0)
      : eliteDamage(elite, stat.damage));
  ctx.damage = own * ctx.skill.damageMult;
  ctx.element = stat?.element ?? "Physical";
}

const telegraphCtx: SkillCtx = { ...ctxScratch };

/**
 * The telegraph of the wind-up an elite is in, or `false` when it is not winding a skill up.
 * Read by the snapshot publisher; changes no state.
 */
export function eliteSkillTelegraph(
  sim: Sim,
  record: EnemyAiRecord,
  code: number,
  x: number,
  z: number,
  out: SkillTelegraph,
): boolean {
  if (phaseOf(record.behaviourMemory) !== WINDUP || record.fuseTicksLeft <= 0) return false;
  const skill = eliteSkillOfCode(code);
  if (skill === undefined) return false;
  const behaviour = SKILL_KINDS.get(skill.kind);
  if (behaviour === undefined) return false;
  const ctx = telegraphCtx;
  ctx.sim = sim;
  ctx.record = record;
  ctx.skill = skill;
  ctx.locks = locksOf(sim.world);
  ctx.slot = idx(record.handle);
  ctx.x = x;
  ctx.z = z;
  behaviour.telegraph(ctx, out);
  out.key = skill.telegraphKey;
  out.endTick = sim.world.tick + record.fuseTicksLeft;
  out.startTick = out.endTick - record.windupTicksTotal;
  return true;
}

/** A reusable telegraph record for a caller that walks many elites. */
export function createSkillTelegraph(): SkillTelegraph {
  return {
    key: "",
    x: 0,
    z: 0,
    dirX: 0,
    dirZ: 1,
    reachM: 0,
    shape: 0,
    startTick: 0,
    endTick: 0,
  };
}

/** The height an elite in the active window of a jumping skill is drawn above the floor, or `0`. Publish-only. */
export function eliteLeapLift(record: EnemyAiRecord, code: number): number {
  if (phaseOf(record.behaviourMemory) !== ACTIVE) return 0;
  const skill = eliteSkillOfCode(code);
  const behaviour = skill === undefined ? undefined : SKILL_KINDS.get(skill.kind);
  if (skill === undefined || behaviour === undefined || !(behaviour.peakM > 0)) return 0;
  const total = Math.max(1, secondsToTicks(skill.activeS));
  const t = 1 - record.activeTicksLeft / total;
  return 4 * t * (1 - t) * behaviour.peakM;
}
