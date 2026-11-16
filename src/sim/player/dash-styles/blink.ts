/**
 * `blink` — the Mage's dash style (`R-21.3`): one swept move of up to `DASH_DISTANCE_M` on
 * the start tick, stopping at the first solid contact, with a short invulnerability window.
 */

import { BLINK_IFRAME_S } from "@/content/classes";
import { DASH_DISTANCE_M } from "@/content/player";
import { secondsToTicks } from "@/core/time";
import type { DashStyle } from "./types";

export const blinkStyle: DashStyle = {
  travelTicks: 0,
  speedMps: 0,
  instantDistanceM: DASH_DISTANCE_M,
  iframeTicks: secondsToTicks(BLINK_IFRAME_S),
  endsAtContact: true,
  landingStrike: false,
};
