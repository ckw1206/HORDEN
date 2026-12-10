/**
 * `ui/hub/hub-scale` — how much the hub is zoomed (design system, CampScreen). The camp is drawn at
 * a 1440×900 design size and zoomed as one piece, so a large monitor shows a larger camp, not a
 * small camp in blank space: `clamp(0.8, min(width / 1440, height / 900), 2)`, times the player's
 * applied UI-scale step. Nothing in the hub is laid out in raw screen pixels.
 */

/** The width the hub is drawn at, CSS px. */
export const HUB_DESIGN_WIDTH_PX = 1440;
/** The height the hub is drawn at, CSS px. */
export const HUB_DESIGN_HEIGHT_PX = 900;
/** The smallest zoom, before the UI-scale step. */
export const HUB_SCALE_MIN = 0.8;
/** The largest zoom, before the UI-scale step. */
export const HUB_SCALE_MAX = 2;

/** Below this width the hub stacks into one column (a phone) and is not zoomed, so its text stays full size. */
export const HUB_STACKED_MAX_PX = 900;

/** The hub's zoom for a viewport of `width` × `height` CSS px and an applied UI-scale `step`. */
export function hubScale(width: number, height: number, step = 1): number {
  if (width < HUB_STACKED_MAX_PX) return step;
  const fit = Math.min(width / HUB_DESIGN_WIDTH_PX, height / HUB_DESIGN_HEIGHT_PX);
  const clamped = Math.min(HUB_SCALE_MAX, Math.max(HUB_SCALE_MIN, Number.isFinite(fit) ? fit : 1));
  return clamped * step;
}
