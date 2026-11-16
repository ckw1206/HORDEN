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
  /** Distance covered by one swept move on the start tick, metres; `0` for none. */
  readonly instantDistanceM: number;
  /** `R-7.5` — the invulnerability window from the start tick, in ticks. */
  readonly iframeTicks: number;
  /** Whether the travel ends on the tick it meets a solid. */
  readonly endsAtContact: boolean;
  /** Whether a landing strike resolves on the travel's last tick (`R-21.4`). */
  readonly landingStrike: boolean;
}
