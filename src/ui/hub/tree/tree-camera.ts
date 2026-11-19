/**
 * `ui/hub/tree/tree-camera` — zoom and pan of the Tree screen (`21` §8, R-22.11). The camera
 * maps world px to screen px as `screen = world × scale + (x, y)`. Every function returns a
 * clamped camera, so the tree can be neither lost off screen nor zoomed out of reach. Pure maths.
 */

import type { Rect } from "./tree-layout";

export interface Camera {
  readonly scale: number;
  readonly x: number;
  readonly y: number;
}
export interface Size {
  readonly w: number;
  readonly h: number;
}

/** R-22.11 — the smallest zoom. */
export const TREE_ZOOM_MIN = 0.25;
/** R-22.11 — the largest zoom. */
export const TREE_ZOOM_MAX = 2.5;
/** R-22.11 — the factor of one zoom button press or key press. */
export const TREE_ZOOM_STEP = 1.25;
/** R-22.11 — the zoom factor of one wheel pixel, as an exponent of e. */
export const TREE_WHEEL_RATE = 0.0015;
/** R-22.11 — how far the tree may be dragged past a viewport edge, screen px. */
export const TREE_PAN_SLACK = 80;
/** R-22.11 — the opening zoom is at most this, so a roomy view does not blow the tree up. */
export const TREE_OPEN_ZOOM_MAX = 1;
/** R-22.11 — the opening zoom is at least this, so a narrow view opens readable and the player pans. */
export const TREE_OPEN_ZOOM_MIN = 0.75;

/** The gap between the view's start edge and the start node's box at opening, screen px. */
const OPEN_MARGIN = 12;

export function clampScale(scale: number): number {
  return Math.min(TREE_ZOOM_MAX, Math.max(TREE_ZOOM_MIN, scale));
}

/** One axis: keep `[min, max]` world span, at `scale`, inside a `view` px window. */
function clampAxis(offset: number, min: number, max: number, scale: number, view: number): number {
  const lo = min * scale;
  const hi = max * scale;
  if (hi - lo <= view) {
    // Smaller than the window: keep it wholly inside.
    return Math.min(view - hi, Math.max(-lo, offset));
  }
  return Math.min(TREE_PAN_SLACK - lo, Math.max(view - hi - TREE_PAN_SLACK, offset));
}

export function clampCamera(cam: Camera, view: Size, bounds: Rect): Camera {
  const scale = clampScale(cam.scale);
  return {
    scale,
    x: clampAxis(cam.x, bounds.x, bounds.x + bounds.w, scale, view.w),
    y: clampAxis(cam.y, bounds.y, bounds.y + bounds.h, scale, view.h),
  };
}

/** The camera that shows all of `bounds`, centred. */
export function fitCamera(view: Size, bounds: Rect): Camera {
  const scale = clampScale(Math.min(view.w / bounds.w, view.h / bounds.h));
  return clampCamera(
    {
      scale,
      x: (view.w - bounds.w * scale) / 2 - bounds.x * scale,
      y: (view.h - bounds.h * scale) / 2 - bounds.y * scale,
    },
    view,
    bounds,
  );
}

/** Whether `rect` is partly but not wholly inside the `view` at `cam`: a box cut by an edge. */
export function isCut(rect: Rect, cam: Camera, view: Size): boolean {
  const x0 = rect.x * cam.scale + cam.x;
  const y0 = rect.y * cam.scale + cam.y;
  const x1 = x0 + rect.w * cam.scale;
  const y1 = y0 + rect.h * cam.scale;
  const touches = x1 > 0 && y1 > 0 && x0 < view.w && y0 < view.h;
  return touches && !(x0 >= 0 && y0 >= 0 && x1 <= view.w && y1 <= view.h);
}

/**
 * The opening camera: all lanes across the view when the readable-zoom floor allows, the start
 * node's end of the tree in view. `across` is true when depth runs left to right. Given the
 * `boxes` of every node (ring, rank counter, name), it settles on the nearest zoom and offset
 * that leave no box cut by an edge (when the names make that impossible, `bodies`, the rings and counters alone), so each node is wholly shown or wholly off screen.
 */
export function openCamera(
  view: Size,
  bounds: Rect,
  across: boolean,
  boxes: readonly Rect[] = [],
  bodies: readonly Rect[] = boxes,
): Camera {
  const crossFit = across ? view.h / bounds.h : view.w / bounds.w;
  const base = clampScale(Math.max(TREE_OPEN_ZOOM_MIN, Math.min(TREE_OPEN_ZOOM_MAX, crossFit)));
  const at = (scale: number, shift: number): Camera => {
    const x = across
      ? TREE_PAN_SLACK / 2 - bounds.x * scale + (across ? shift : 0)
      : (view.w - bounds.w * scale) / 2 - bounds.x * scale;
    const y = across
      ? (view.h - bounds.h * scale) / 2 - bounds.y * scale
      : (boxes[0] === undefined
          ? TREE_PAN_SLACK / 2 - bounds.y * scale
          : OPEN_MARGIN - boxes[0].y * scale) + shift;
    return clampCamera({ scale, x, y }, view, bounds);
  };
  const first = at(base, 0);
  if (boxes.length === 0 || !boxes.some((r) => isCut(r, first, view))) return first;
  const lists = bodies === boxes ? [boxes] : [boxes, bodies];
  // The first box is the start node's; it stays wholly in view.
  const start = boxes[0] as Rect;
  const startShown = (cam: Camera): boolean => rectInView(start, cam, view);
  const shifts: number[] = [];
  for (let d = 4; d <= 160; d += 4) shifts.push(-d, d);
  for (const list of lists) {
    for (let scale = base; scale >= TREE_OPEN_ZOOM_MIN - 1e-9; scale -= 0.01) {
      const sc = Math.max(TREE_OPEN_ZOOM_MIN, scale);
      for (const shift of [0, ...shifts]) {
        const cam = at(sc, shift);
        if (!list.some((r) => isCut(r, cam, view)) && startShown(cam)) return cam;
      }
    }
  }
  return first;
}

/** Zoom by `factor` keeping the world point under screen point `(px, py)` fixed. */
export function zoomAbout(
  cam: Camera,
  factor: number,
  px: number,
  py: number,
  view: Size,
  bounds: Rect,
): Camera {
  const scale = clampScale(cam.scale * factor);
  const ratio = scale / cam.scale;
  return clampCamera(
    { scale, x: px - (px - cam.x) * ratio, y: py - (py - cam.y) * ratio },
    view,
    bounds,
  );
}

export function panBy(cam: Camera, dx: number, dy: number, view: Size, bounds: Rect): Camera {
  return clampCamera({ ...cam, x: cam.x + dx, y: cam.y + dy }, view, bounds);
}

/**
 * Pan the least distance that brings the world disc `(cx, cy, r)` fully inside the view, with
 * `margin` px to spare; the zoom is unchanged.
 */
export function ensureVisible(
  cam: Camera,
  cx: number,
  cy: number,
  r: number,
  view: Size,
  bounds: Rect,
  margin = 24,
): Camera {
  const sx = cx * cam.scale + cam.x;
  const sy = cy * cam.scale + cam.y;
  const sr = r * cam.scale + margin;
  const shift = (pos: number, size: number): number =>
    pos - sr < 0 ? sr - pos : pos + sr > size ? size - sr - pos : 0;
  return panBy(cam, shift(sx, view.w), shift(sy, view.h), view, bounds);
}

/** Pan the least distance that brings the world rectangle `rect` wholly inside the view; the zoom is unchanged. */
export function ensureRectVisible(
  cam: Camera,
  rect: Rect,
  view: Size,
  bounds: Rect,
  margin = 12,
): Camera {
  const lo = (pos: number): number => margin - pos;
  const hi = (pos: number, size: number): number => size - margin - pos;
  const x0 = rect.x * cam.scale + cam.x;
  const y0 = rect.y * cam.scale + cam.y;
  const x1 = x0 + rect.w * cam.scale;
  const y1 = y0 + rect.h * cam.scale;
  const shift = (a: number, b: number, size: number): number =>
    a < margin ? lo(a) : b > size - margin ? hi(b, size) : 0;
  return panBy(cam, shift(x0, x1, view.w), shift(y0, y1, view.h), view, bounds);
}

/** Whether the world rectangle `rect` lies wholly inside the `view` at `cam`; a label that does not is not drawn. */
export function rectInView(rect: Rect, cam: Camera, view: Size): boolean {
  const x0 = rect.x * cam.scale + cam.x;
  const y0 = rect.y * cam.scale + cam.y;
  return (
    x0 >= 0 && y0 >= 0 && x0 + rect.w * cam.scale <= view.w && y0 + rect.h * cam.scale <= view.h
  );
}
