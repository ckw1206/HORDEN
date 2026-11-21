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

/** `R-21.2`, `R-21.3`: an instant move exists only as a through-solids move; reject any other. */
export function validateDashStyle(key: string, style: DashStyle): void {
  if (style.instantDistanceM > 0 && !style.passesSolids) {
    throw new Error(
      `dash style "${key}": instantDistanceM ${style.instantDistanceM} > 0 requires passesSolids (R-21.2, R-21.3)`,
    );
  }
}

for (const key of Object.keys(DASH_STYLES) as DashStyleKey[]) {
  validateDashStyle(key, DASH_STYLES[key]);
}
