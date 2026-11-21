/**
 * `leap` — the Warrior's dash style (`R-21.4`): `LEAP_DISTANCE_M` at constant speed over
 * `LEAP_DURATION_S`, invulnerable throughout, ending at a solid, with a landing strike on
 * its last tick.
 */

import { LEAP_DISTANCE_M, LEAP_DURATION_S } from "@/content/classes";
import { secondsToTicks } from "@/core/time";
import type { DashStyle } from "./types";

/** `R-21.4` — leap duration in ticks. */
export const LEAP_DURATION_TICKS = secondsToTicks(LEAP_DURATION_S);

export const leapStyle: DashStyle = {
  travelTicks: LEAP_DURATION_TICKS,
  speedMps: LEAP_DISTANCE_M / LEAP_DURATION_S,
  instantDistanceM: 0,
  iframeTicks: LEAP_DURATION_TICKS,
  endsAtContact: true,
  landingStrike: true,
  passesSolids: false,
  scalesWithDashDistance: false,
};
