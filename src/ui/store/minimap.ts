/**
 * `ui/store/minimap` — the HUD minimap's view-model (`08` §6.10, `R-28.16`): a circle centred on
 * the player, turned with the camera so its top is the way the camera looks, holding the region's
 * walls, the nearest enemies, the elites, the boss and the portal. L5, headless. The run owner
 * (`app/run`) builds it from the snapshot it already has and publishes it only when a pin moves a
 * whole step, so the HUD is never driven per frame (`08` §6.3).
 */

/** `R-28.16` `MINIMAP_RANGE_M`, metres: the world distance from the player to the minimap's rim. */
export const MINIMAP_RANGE_M = 36;
/** `R-28.16` `MINIMAP_ENEMY_PINS_MAX`: ordinary enemy pins shown at once (the nearest in range). */
export const MINIMAP_ENEMY_PINS_MAX = 40;
/** `R-28.16` `MINIMAP_MARK_PINS_MAX`: elite, portal and boss pins shown at once (bosses first, then the portal, then the nearest elites). */
export const MINIMAP_MARK_PINS_MAX = 8;
/** `R-28.16` `MINIMAP_QUANTUM_PCT`: a pin's position is published in steps of this share of the face. */
export const MINIMAP_QUANTUM_PCT = 2;
/** `R-28.16` `MINIMAP_ANGLE_QUANTUM_DEG`, degrees: the player arrow and the north mark turn in steps of this. */
export const MINIMAP_ANGLE_QUANTUM_DEG = 3;
/** `R-28.16` `MINIMAP_PUBLISH_S`, seconds: the minimap is published at most this often. */
export const MINIMAP_PUBLISH_S = 0.1;
/** `R-28.16` `MINIMAP_RIM_PCT`: a boss or portal beyond the range is pinned at this radius, on the rim. */
export const MINIMAP_RIM_PCT = 46;

/** A pin's kind; the order is the draw order, so a boss is never hidden under an enemy. */
export type MinimapPinKind = "enemy" | "elite" | "objective" | "boss";

/** One pin, on a face whose centre is `(50, 50)` and whose rim is at radius 50 (percent). */
export interface MinimapPin {
  readonly kind: MinimapPinKind;
  readonly xPct: number;
  readonly yPct: number;
}

/** The minimap view-model. Replaced, never mutated. */
export interface MinimapView {
  /** The player's facing, clockwise from the top of the face, degrees `[0, 360)`. */
  readonly headingDeg: number;
  /** Where world north (`+z`) lies on the rim, clockwise from the top, degrees `[0, 360)`. */
  readonly northDeg: number;
  /** The region's four wall corners as `x0, y0, … x3, y3` in face percent, or `null` with no region. */
  readonly walls: readonly number[] | null;
  /** The pins, enemies first and the boss last. */
  readonly pins: readonly MinimapPin[];
}

/** A region's walls, in world metres (`RegionDef.bounds`, `07` §2). */
export interface MinimapBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/** `R-28.16`: a face percentage snapped to `MINIMAP_QUANTUM_PCT`. */
export function quantizePct(pct: number): number {
  return Math.round(pct / MINIMAP_QUANTUM_PCT) * MINIMAP_QUANTUM_PCT;
}

/** `R-28.16`: an angle snapped to `MINIMAP_ANGLE_QUANTUM_DEG`, in `[0, 360)`. */
export function quantizeAngleDeg(deg: number): number {
  const wrapped = ((deg % 360) + 360) % 360;
  const q = Math.round(wrapped / MINIMAP_ANGLE_QUANTUM_DEG) * MINIMAP_ANGLE_QUANTUM_DEG;
  return q >= 360 ? q - 360 : q;
}

/**
 * `R-28.16`: the face position of a world offset `(dx, dz)` from the player, for a camera looking
 * along `(sin yaw, cos yaw)` (`R-4.1`): ahead is up and right is right, `MINIMAP_RANGE_M` maps to
 * the rim. Written into `out` as `[xPct, yPct, radiusPct]`; nothing is allocated.
 */
export function minimapPoint(dx: number, dz: number, yaw: number, out: number[]): void {
  const ahead = dx * Math.sin(yaw) + dz * Math.cos(yaw);
  const right = -dx * Math.cos(yaw) + dz * Math.sin(yaw);
  const scale = 50 / MINIMAP_RANGE_M;
  out[0] = 50 + right * scale;
  out[1] = 50 - ahead * scale;
  out[2] = Math.sqrt(ahead * ahead + right * right) * scale;
}

/** `R-28.16`: whether two views draw the same picture. */
export function sameMinimap(a: MinimapView | null, b: MinimapView | null): boolean {
  if (a === b) return true;
  if (a === null || b === null) return false;
  if (a.headingDeg !== b.headingDeg || a.northDeg !== b.northDeg) return false;
  if ((a.walls === null) !== (b.walls === null)) return false;
  if (a.walls !== null && b.walls !== null) {
    if (a.walls.length !== b.walls.length) return false;
    for (let i = 0; i < a.walls.length; i += 1) if (a.walls[i] !== b.walls[i]) return false;
  }
  if (a.pins.length !== b.pins.length) return false;
  for (let i = 0; i < a.pins.length; i += 1) {
    const p = a.pins[i]!;
    const q = b.pins[i]!;
    if (p.kind !== q.kind || p.xPct !== q.xPct || p.yPct !== q.yPct) return false;
  }
  return true;
}
