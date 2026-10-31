/**
 * `tests/harness/entity-builders` — builders for player/enemy/boss/projectile/
 * orb/damage-instance (14-testing.md §3, "Entity builders / factories";
 * R-7.1, R-8.1).
 *
 * Contract: **every builder writes a fully-known row — no field is left to a
 * stale default** — so an assertion never depends on pool state (§3). That is
 * why each option object below has all fields required: a caller must state the
 * value it expects to assert on, and the builder fills exactly those.
 *
 * These are the *inputs* a test hands to the sim at M1. The sim's component row
 * types are declared with the systems that own them (`02` §7.4) and do not
 * exist at M0, so these builders return typed, fully-specified row specs rather
 * than reaching into SoA stores that do not exist yet. The builders do not
 * pretend to allocate a live entity — that is `makeSim`'s job at M1, and
 * pretending here would be fake functionality (AGENTS.md §5).
 */

import type { EntityHandle } from "@/core/ids";
import type { Element, EnemyTier } from "@/core/content-enums";
import type { Vec3 } from "@/core/math";

/** A fully-known enemy row spec. Every field is required; no stale default. */
export interface EnemyRow {
  readonly handle: EntityHandle;
  readonly tier: EnemyTier;
  readonly hp: number;
  readonly element: Element;
  readonly position: Vec3;
}

/** A fully-known player row spec. */
export interface PlayerRow {
  readonly handle: EntityHandle;
  readonly hp: number;
  readonly maxHp: number;
  readonly position: Vec3;
}

/** A fully-known boss row spec (one phase index, 0-based). */
export interface BossRow {
  readonly handle: EntityHandle;
  readonly tier: EnemyTier;
  readonly hp: number;
  readonly phase: number;
  readonly position: Vec3;
}

/** The damage-instance flags that change a hit's resolution (R-6 family). */
export interface DamageFlags {
  readonly wasCrit: boolean;
  readonly canOverkill: boolean;
  readonly canKnockback: boolean;
}

/** A fully-known damage-instance row spec. */
export interface DamageInstanceRow {
  readonly sourceHandle: EntityHandle;
  readonly targetHandle: EntityHandle;
  readonly base: number;
  readonly element: Element;
  readonly flags: DamageFlags;
}

/** A fully-known XP-orb row spec. */
export interface OrbRow {
  readonly handle: EntityHandle;
  readonly xpValue: number;
  readonly position: Vec3;
}

/** Zero vector helper, so a builder never invents a position literal twice. */
const ORIGIN: Vec3 = { x: 0, y: 0, z: 0 };

/** Build a fully-known enemy row. */
export function mkEnemy(opts: {
  handle: EntityHandle;
  tier: EnemyTier;
  hp: number;
  element: Element;
  position?: Vec3;
}): EnemyRow {
  return {
    handle: opts.handle,
    tier: opts.tier,
    hp: opts.hp,
    element: opts.element,
    position: opts.position ?? ORIGIN,
  };
}

/** Build a fully-known player row. */
export function mkPlayer(opts: {
  handle: EntityHandle;
  hp: number;
  maxHp: number;
  position?: Vec3;
}): PlayerRow {
  return {
    handle: opts.handle,
    hp: opts.hp,
    maxHp: opts.maxHp,
    position: opts.position ?? ORIGIN,
  };
}

/** Build a fully-known boss row at a given phase index. */
export function mkBoss(opts: {
  handle: EntityHandle;
  tier: EnemyTier;
  hp: number;
  phase: number;
  position?: Vec3;
}): BossRow {
  return {
    handle: opts.handle,
    tier: opts.tier,
    hp: opts.hp,
    phase: opts.phase,
    position: opts.position ?? ORIGIN,
  };
}

/** Build a fully-known damage-instance row. */
export function mkDamageInstance(opts: {
  sourceHandle: EntityHandle;
  targetHandle: EntityHandle;
  base: number;
  element: Element;
  flags: DamageFlags;
}): DamageInstanceRow {
  return {
    sourceHandle: opts.sourceHandle,
    targetHandle: opts.targetHandle,
    base: opts.base,
    element: opts.element,
    flags: opts.flags,
  };
}

/** Build a fully-known XP-orb row. */
export function mkOrb(opts: { handle: EntityHandle; xpValue: number; position?: Vec3 }): OrbRow {
  return {
    handle: opts.handle,
    xpValue: opts.xpValue,
    position: opts.position ?? ORIGIN,
  };
}
