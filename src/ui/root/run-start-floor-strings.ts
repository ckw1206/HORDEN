/**
 * `ui/root/run-start-floor-strings` — the line the player is shown when a run start is refused
 * below the run-start floor (`R-1.22`, `08` §13): the required minimum, read from the rulebook
 * constants, and the window size that was measured, in the player's locale (UI v2 F9).
 */

import { defineCatalog, fill, resolveStrings, type Locale } from "./kit";
import { VIEWPORT_FLOOR_H_PX, VIEWPORT_FLOOR_W_PX, type ViewportSize } from "./ui-tokens";

/** The refusal copy, per locale. */
export const RUN_START_FLOOR_CATALOG = defineCatalog(
  {
    refused:
      "A run needs a window of at least {minWidth} × {minHeight}. This window is {width} × {height}.",
  },
  {
    refused: "開始冒險需要至少 {minWidth} × {minHeight} 的視窗。目前的視窗是 {width} × {height}。",
  },
);

/** The refusal line in `locale` for a window of `viewport`; a missing key falls back to English. */
export function runStartFloorNotice(locale: Locale, viewport: ViewportSize): string {
  return fill(resolveStrings(RUN_START_FLOOR_CATALOG, locale).refused, {
    minWidth: VIEWPORT_FLOOR_W_PX,
    minHeight: VIEWPORT_FLOOR_H_PX,
    width: viewport.width,
    height: viewport.height,
  });
}
