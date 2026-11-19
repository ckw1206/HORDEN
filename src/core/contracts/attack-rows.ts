/**
 * `core/contracts/attack-rows` — the layout of `RenderSnapshot.attackRows` (`02` §9.1, `09` §8.1,
 * `R-30.1`). `sim` writes one row per attack in its wind-up and `render` draws the telegraph
 * from it, so the offsets live here, below both (`AGENTS.md` §3).
 *
 * A row is a read-only projection of state the sim already holds (an enemy's wind-up timer, a
 * boss move's phase). It feeds no sim state and is not in the `R-16.5` fold.
 */

/** Floats per attack row. */
export const ATTACK_ROW_FLOATS = 8;

/** Offsets within one attack row. */
export const ATTACK_ROW = {
  /** Index of the attacker's row in `RenderSnapshot.entities`. */
  ENTITY_ROW: 0,
  /** The tick the wind-up began. */
  START_TICK: 1,
  /** The tick the attack lands. */
  END_TICK: 2,
  /** Ground position the shape is drawn from (the attacker's). */
  X: 3,
  Z: 4,
  /** Facing, radians about +Y, `(sin yaw, cos yaw)` forward; NaN faces the player (an enemy's committed wind-up). */
  YAW: 5,
  /**
   * The attack's primary reach in metres: a circle's radius, a cone's or line's length, a
   * ring's outer radius. `0` means the registry's default.
   */
  REACH_M: 6,
  /**
   * The attack's secondary size: the cosine of a cone's half angle or a line's width in metres,
   * as the shape reads it. `0` means the registry's default.
   */
  SHAPE: 7,
} as const;
