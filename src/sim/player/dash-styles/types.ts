/**
 * `sim/player/dash-styles/types` — what a dash style tells the kinematic controller
 * (`R-21.2`). A style is data: the controller reads these numbers and flags and never
 * compares a style key.
 */

export interface DashStyle {
  /** Ticks the travel lasts after the start tick's move; `0` for a one-tick move. */
  readonly travelTicks: number;
  /** Horizontal speed while travelling, m/s. */
  readonly speedMps: number;
  /**
   * Distance of the start tick's through-solids move, metres; `0` for none. Only a style with
   * `passesSolids` may set it (`R-21.3`): the controller has no other instant move.
   */
  readonly instantDistanceM: number;
  /** `R-7.5` — the invulnerability window from the start tick, in ticks. */
  readonly iframeTicks: number;
  /** Whether the travel ends on the tick it meets a solid. */
  readonly endsAtContact: boolean;
  /** Whether a landing strike resolves on the travel's last tick (`R-21.4`). */
  readonly landingStrike: boolean;
  /**
   * Whether the start tick's `instantDistanceM` move ignores solids on the way and lands on
   * the first free point at or before that distance (`R-21.3`). A style without it makes no
   * instant move.
   */
  readonly passesSolids: boolean;
  /** Whether `dashDistancePct` (`R-3.18`) lengthens the style's speed and instant distance. */
  readonly scalesWithDashDistance: boolean;
}
