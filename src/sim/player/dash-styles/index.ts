/**
 * `sim/player/dash-styles` — the dash-style registry (`R-21.2`, `04` §15.2): the one place
 * a `DashStyleKey` is bound to its style. Adding a style is one file and one line here.
 */

import type { DashStyleKey } from "@/content/keys";
import { blinkStyle } from "./blink";
import { dashStyle } from "./dash";
import { leapStyle } from "./leap";
import type { DashStyle } from "./types";

export type { DashStyle } from "./types";
export { DASH_DURATION_TICKS, DASH_SPEED_MPS, dashStyle } from "./dash";
export { LEAP_DURATION_TICKS } from "./leap";

/** Total over `DashStyleKey`: a new key is a compile error until it has a style. */
export const DASH_STYLES: Readonly<Record<DashStyleKey, DashStyle>> = {
  dash: dashStyle,
  blink: blinkStyle,
  leap: leapStyle,
};
