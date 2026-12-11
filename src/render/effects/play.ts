/**
 * `render/effects/play` — start a set's phases in the pool from the events that cue them
 * (`22` §2, R-25.1, R-25.3). L4, headless. The caller resolves positions; this module picks the
 * set by skill id from the registry and never branches on the id.
 */

import {
  DASH_CUE_S,
  DEATH_PUFF_S,
  MARK_S,
  LEVEL_UP_BURST_S,
  LOOT_COLLECT_S,
  PICKUP_SPARKLE_S,
  STATUS_BURST_S,
  PHASE_CAST,
  PHASE_IMPACT,
  PHASE_LINGER,
  PHASE_TRAVEL,
  VFX_COLOUR_TOKENS,
  type VfxColourToken,
} from "./constants";
import { ABILITY_DEFS } from "@/content/abilities";
import type { StatusKind } from "@/core/content-enums";
import { CRIT_BURST_S } from "@/render/feedback";
import { shapeIndex } from "./layout";
import type { EffectPool } from "./pool";
import { VFX_SETS, vfxSetIndex } from "./sets";

const SET_SHAPE = VFX_SETS.map((d) => shapeIndex(d.shape));
const SET_COLOUR = VFX_SETS.map((d) => VFX_COLOUR_TOKENS.indexOf(d.colour));
const CRIT_SHAPE = shapeIndex("crit_burst");
const DEATH_PUFF_SHAPE = shapeIndex("death_puff");
const DEATH_PUFF_COLOUR = VFX_COLOUR_TOKENS.indexOf("earth");
/**
 * `R-32.2`: `1` for the sets whose skill fires a real projectile (`deliveryKind` `projectile`)
 * and has a travel phase: their travel layers are drawn on the projectile each frame
 * (`layoutAttached`), so {@link playCast} does not fly them. Instant and melee skills keep the flight.
 */
export const SET_ATTACHED: Uint8Array = (() => {
  const out = new Uint8Array(VFX_SETS.length);
  for (const def of ABILITY_DEFS) {
    // The base set and its max-level set (D-652) both ride the projectile.
    VFX_SETS.forEach((set, i) => {
      if (
        (set.skillId === def.id || set.variantOf === def.id) &&
        def.deliveryKind === "projectile" &&
        set.travelS !== undefined
      ) {
        out[i] = 1;
      }
    });
  }
  return out;
})();

const MARK_SHAPE: Readonly<Record<string, number>> = {
  fire: shapeIndex("mark_scorch"),
  water: shapeIndex("mark_frost"),
  earth: shapeIndex("mark_crack"),
  physical: shapeIndex("mark_scuff"),
  lightning: shapeIndex("mark_bolt"),
  poison: shapeIndex("mark_puddle"),
  shadow: shapeIndex("mark_void"),
};

/**
 * R-32.5: the ground mark a hit of `skillId` leaves at `(x, y, z)`: a scorch from fire, frost from
 * water, cracks from earth, a scuff from physical, a blue scorch from lightning, a puddle from
 * poison and a void ring from shadow. Spawned into `marks`, the marks' own pool, so it never takes a skill
 * effect's slot. Returns whether a mark was started.
 */
export function playMark(
  marks: EffectPool,
  skillId: string,
  x: number,
  y: number,
  z: number,
  yaw: number,
): boolean {
  const i = vfxSetIndex(skillId);
  if (i < 0) return false;
  const shape = MARK_SHAPE[VFX_SETS[i]!.colour];
  if (shape === undefined) return false;
  return marks.spawn(
    i,
    shape,
    SET_COLOUR[i]!,
    PHASE_LINGER,
    MARK_S,
    x,
    y,
    z,
    0,
    0,
    yaw,
    1,
    -1,
    false,
  );
}

/** The set slot system effects count against: one past the last skill set. */
export const SYSTEM_SET = VFX_SETS.length;
/**
 * The set slots of the reward and dash cues, one each past `SYSTEM_SET`, so a crowd of death
 * puffs and critical bursts (which share `SYSTEM_SET`'s per-set cap) cannot recycle a level-up.
 */
export const LEVEL_UP_SET = SYSTEM_SET + 1;
export const PICKUP_SET = SYSTEM_SET + 2;
export const DASH_SET = SYSTEM_SET + 3;
export const STATUS_SET = SYSTEM_SET + 4;
const LEVEL_UP_SHAPE = shapeIndex("level_up_burst");
const SPARKLE_SHAPE = shapeIndex("pickup_sparkle");
const LOOT_COLLECT_SHAPE = shapeIndex("loot_collect");
const DASH_SHAPE = shapeIndex("dash_streaks");
const FIRE = VFX_COLOUR_TOKENS.indexOf("fire");
const WIND = VFX_COLOUR_TOKENS.indexOf("wind");
/** The sparkle's token by XP orb tier (`R-24.5`'s cyan, green and violet, as named tokens). */
const SPARKLE_TIER_COLOUR = [
  VFX_COLOUR_TOKENS.indexOf("water"),
  VFX_COLOUR_TOKENS.indexOf("poison"),
  VFX_COLOUR_TOKENS.indexOf("shadow"),
];

/**
 * `AbilityFired`: the set's cast at `(x, y, z)` and, when it has a travel phase, a flight from
 * there by `(dx, dz)`. `yaw` is the heading. Returns whether the skill has a set.
 */
export function playCast(
  pool: EffectPool,
  skillId: string,
  x: number,
  y: number,
  z: number,
  dx: number,
  dz: number,
  yaw: number,
  forceFlight = false,
): boolean {
  const i = vfxSetIndex(skillId);
  if (i < 0) return false;
  const def = VFX_SETS[i]!;
  // A staged ultimate draws its own cast and travel (R-25.14).
  if (def.staged === true) return true;
  if (def.castS !== undefined) {
    pool.spawn(
      i,
      SET_SHAPE[i]!,
      SET_COLOUR[i]!,
      PHASE_CAST,
      def.castS,
      x,
      y,
      z,
      0,
      0,
      yaw,
      1,
      -1,
      false,
    );
  }
  if (def.travelS !== undefined && (forceFlight || SET_ATTACHED[i] === 0)) {
    pool.spawn(
      i,
      SET_SHAPE[i]!,
      SET_COLOUR[i]!,
      PHASE_TRAVEL,
      def.travelS,
      x,
      y,
      z,
      dx,
      dz,
      yaw,
      1,
      -1,
      false,
    );
  }
  return true;
}

/** `DamageDealt` with a set: its impact on the target `key` at `(x, y, z)`, coalesced (R-25.4). */
export function playImpact(
  pool: EffectPool,
  skillId: string,
  key: number,
  x: number,
  y: number,
  z: number,
  yaw: number,
): boolean {
  const i = vfxSetIndex(skillId);
  if (i < 0) return false;
  const def = VFX_SETS[i]!;
  // A staged ultimate has one central impact of its own, not one per target (R-25.14).
  if (def.impactS === undefined || def.staged === true) return false;
  return pool.spawn(
    i,
    SET_SHAPE[i]!,
    SET_COLOUR[i]!,
    PHASE_IMPACT,
    def.impactS,
    x,
    y,
    z,
    0,
    0,
    yaw,
    1,
    key,
    true,
  );
}

/**
 * A set's linger at `(x, y, z)`. An authored linger plays its authored length; a zone's or
 * buff's linger plays `simLifetimeS`, the sim lifetime the caller read (R-25.3), and is not
 * started without one. `yaw` is the cast's heading (a cone's fissure follows it).
 */
export function playLinger(
  pool: EffectPool,
  skillId: string,
  x: number,
  y: number,
  z: number,
  simLifetimeS: number,
  yaw = 0,
): boolean {
  const i = vfxSetIndex(skillId);
  if (i < 0) return false;
  const linger = VFX_SETS[i]!.linger;
  if (linger === undefined || VFX_SETS[i]!.staged === true) return false;
  const life = linger.lifetimeFrom === "sim" ? simLifetimeS : linger.lifetimeS;
  if (!(life > 0)) return false;
  return pool.spawn(
    i,
    SET_SHAPE[i]!,
    SET_COLOUR[i]!,
    PHASE_LINGER,
    life,
    x,
    y,
    z,
    0,
    0,
    yaw,
    1,
    -1,
    false,
  );
}

/** R-24.2: the crit burst on a target, `CRIT_BURST_S` long, tinted by `colour`. */
export function playCritBurst(
  pool: EffectPool,
  colour: VfxColourToken,
  x: number,
  y: number,
  z: number,
): boolean {
  return pool.spawn(
    SYSTEM_SET,
    CRIT_SHAPE,
    VFX_COLOUR_TOKENS.indexOf(colour),
    PHASE_IMPACT,
    CRIT_BURST_S,
    x,
    y,
    z,
    0,
    0,
    0,
    1,
    -1,
    false,
  );
}

/** R-28.3: the puff of a killed enemy at `(x, y, z)`, `DEATH_PUFF_S` long. */
export function playDeathPuff(pool: EffectPool, x: number, y: number, z: number): boolean {
  return pool.spawn(
    SYSTEM_SET,
    DEATH_PUFF_SHAPE,
    DEATH_PUFF_COLOUR,
    PHASE_IMPACT,
    DEATH_PUFF_S,
    x,
    y,
    z,
    0,
    0,
    0,
    1,
    -1,
    false,
  );
}

/** `R-28.9`: the level-up ring-and-pillar at the player's feet `(x, y, z)`. */
export function playLevelUpBurst(pool: EffectPool, x: number, y: number, z: number): boolean {
  return pool.spawn(
    LEVEL_UP_SET,
    LEVEL_UP_SHAPE,
    FIRE,
    PHASE_IMPACT,
    LEVEL_UP_BURST_S,
    x,
    y,
    z,
    0,
    0,
    0,
    1,
    -1,
    false,
  );
}

/** `R-24.13`: the sparkle on the player as an XP orb of `tier` (`R-24.5`) is collected. */
export function playPickupSparkle(
  pool: EffectPool,
  tier: number,
  x: number,
  y: number,
  z: number,
): boolean {
  return pool.spawn(
    PICKUP_SET,
    SPARKLE_SHAPE,
    SPARKLE_TIER_COLOUR[tier < 0 ? 0 : tier > 2 ? 2 : tier]!,
    PHASE_IMPACT,
    PICKUP_SPARKLE_S,
    x,
    y,
    z,
    0,
    0,
    0,
    1,
    -1,
    false,
  );
}

/** `R-24.14`: the ring where a loot drop is collected. */
export function playLootCollect(pool: EffectPool, x: number, y: number, z: number): boolean {
  return pool.spawn(
    PICKUP_SET,
    LOOT_COLLECT_SHAPE,
    FIRE,
    PHASE_IMPACT,
    LOOT_COLLECT_S,
    x,
    y,
    z,
    0,
    0,
    0,
    1,
    -1,
    false,
  );
}

/** `R-28.10`: the dash streaks at `(x, y, z)`, fanned out behind the movement heading `yaw`. */
export function playDashCue(
  pool: EffectPool,
  x: number,
  y: number,
  z: number,
  yaw: number,
): boolean {
  return pool.spawn(
    DASH_SET,
    DASH_SHAPE,
    WIND,
    PHASE_IMPACT,
    DASH_CUE_S,
    x,
    y,
    z,
    0,
    0,
    yaw + Math.PI,
    1,
    -1,
    false,
  );
}

/** `R-30.9`: the burst of each status that has one, as a registry: its shape and colour token. */
const STATUS_BURSTS: Readonly<
  Partial<
    Record<StatusKind, { readonly shape: number; readonly colour: number; readonly key: number }>
  >
> = {
  Burn: { shape: shapeIndex("status_burn"), colour: FIRE, key: 0 },
  Poison: {
    shape: shapeIndex("status_poison"),
    colour: VFX_COLOUR_TOKENS.indexOf("poison"),
    key: 1,
  },
  Freeze: {
    shape: shapeIndex("status_freeze"),
    colour: VFX_COLOUR_TOKENS.indexOf("water"),
    key: 2,
  },
  Shock: {
    shape: shapeIndex("status_shock"),
    colour: VFX_COLOUR_TOKENS.indexOf("lightning"),
    key: 3,
  },
  Slow: { shape: shapeIndex("status_slow"), colour: VFX_COLOUR_TOKENS.indexOf("water"), key: 4 },
};

/**
 * `R-30.9`: the burst of `kind` landing on the entity `handle` at its feet `(x, y, z)`. All status
 * bursts share one set slot, so `R-25.7`'s per-set cap bounds them. `false` for a status with no
 * burst, or one dropped or coalesced by the pool.
 */
export function playStatusBurst(
  pool: EffectPool,
  kind: StatusKind,
  handle: number,
  x: number,
  y: number,
  z: number,
): boolean {
  const burst = STATUS_BURSTS[kind];
  if (burst === undefined) return false;
  return pool.spawn(
    STATUS_SET,
    burst.shape,
    burst.colour,
    PHASE_IMPACT,
    STATUS_BURST_S,
    x,
    y,
    z,
    0,
    0,
    0,
    1,
    handle * 8 + burst.key,
    true,
  );
}

/**
 * The sim lifetime of a zone's or buff's linger (R-25.3), read from the skill's content record:
 * the area duration of a zone or aura, else the buff duration. `0` for a skill with neither.
 */
const SIM_LINGER_S = new Map<string, number>();
const ZONE_SKILLS = new Set<string>();
for (const def of ABILITY_DEFS) {
  SIM_LINGER_S.set(def.id, def.areaDurationS > 0 ? def.areaDurationS : (def.buffDurationS ?? 0));
  if (def.deliveryKind === "ground_zone") ZONE_SKILLS.add(def.id);
}

/**
 * `AbilityFired`: start the set's linger. A ground zone lingers at the target `(tx, tz)` when one
 * is known; every other linger (an aura, a buff, an after-effect of a burst) at the origin.
 */
export function playLingerAtCast(
  pool: EffectPool,
  skillId: string,
  x: number,
  y: number,
  z: number,
  tx: number,
  tz: number,
  hasTarget: boolean,
  yaw = 0,
): boolean {
  const atTarget = hasTarget && ZONE_SKILLS.has(skillId);
  return playLinger(
    pool,
    skillId,
    atTarget ? tx : x,
    y,
    atTarget ? tz : z,
    SIM_LINGER_S.get(skillId) ?? 0,
    yaw,
  );
}
