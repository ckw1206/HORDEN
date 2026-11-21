/** `dash` — the Archer's dash style, `R-3.8` unchanged (`R-21.2`). */

import { DASH_DISTANCE_M, DASH_DURATION_S } from "@/content/player";
import { secondsToTicks } from "@/core/time";
import { DASH_IFRAME_WINDOW_TICKS } from "@/sim/combat";
import type { DashStyle } from "./types";

/** `R-3.8` — dash duration in ticks. */
export const DASH_DURATION_TICKS = secondsToTicks(DASH_DURATION_S);
/** `R-3.8` — base dash speed, m/s (`DASH_DISTANCE_M / DASH_DURATION_S`); `R-3.18` scales it at runtime. */
export const DASH_SPEED_MPS = DASH_DISTANCE_M / DASH_DURATION_S;

export const dashStyle: DashStyle = {
  travelTicks: DASH_DURATION_TICKS,
  speedMps: DASH_SPEED_MPS,
  instantDistanceM: 0,
  iframeTicks: DASH_IFRAME_WINDOW_TICKS,
  endsAtContact: false,
  landingStrike: false,
  passesSolids: false,
  scalesWithDashDistance: true,
};
