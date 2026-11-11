/**
 * `ui/root/kit/roc-sun` — the white sun of the Republic of China flag, the one the `zh-Hant-TW`
 * language badge must show (UI v2 C17). The identity requirement is the sun's twelve rays,
 * one every 30 degrees (DECISIONS.md D-444, Q12). `spec-v2.md` 11.1 forbids raster assets, so
 * the badge's tiny pixel-art sprite is generated here instead: a 120x80 cell grid on which both
 * C17 badge sizes land on exact integer cell multiples (120/30 = 80/20 = 4 cells per CSS pixel,
 * 120/24 = 80/16 = 5). The trig that places the rays runs once at module init in the render
 * layer -- no core state, no per-frame work. This file holds no colour; the fills come from
 * `./flag-colors`.
 */

/** The sprite grid in cells; the blue canton is the flag's top-left half (UI v2 C17). */
export const ROC_GRID = { w: 120, h: 80, cantonW: 60, cantonH: 40 } as const;

/** One white ray: the direction it points and the pixel runs that draw it. */
export interface RocSunRay {
  readonly index: number;
  /** The ray's direction in degrees (0 through 330, 30 apart), +x axis, y pointing down. */
  readonly angleDeg: number;
  readonly d: string;
}

/** The generated sun: centre and radii in cells, the disc's pixel path and the twelve rays'. */
export interface RocSun {
  readonly cx: number;
  readonly cy: number;
  readonly rDisc: number;
  readonly rTip: number;
  readonly discD: string;
  readonly rays: readonly RocSunRay[];
}

const RAY_COUNT = 12;
const RAY_STEP_DEG = 360 / RAY_COUNT;
/** A ray is a tapering spike: 8 degrees of half-angle at the disc rim, 1.5 at its tip. */
const RAY_HALF_BASE_DEG = 8;
const RAY_HALF_TIP_DEG = 1.5;
/** The sun sits in the canton: a radius-9 disc with ray tips reaching radius 17 of 20. */
const R_DISC = 9;
const R_TIP = 17;

/** The four sub-sample points per cell; a group needs two of them to own the cell. */
const SUB = [0.25, 0.75] as const;

/** Fold any degree value into [0, 360). */
function mod360(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

/** Fold a degree difference into [-180, 180). */
function angleDelta(deg: number): number {
  return mod360(deg + 180) - 180;
}

/**
 * One sub-sample's vote: 0 the disc, 1 through 12 ray k = vote - 1, RAY_COUNT + 1 the plain
 * field. A point belongs to a ray between the disc rim and the tip circle when its direction
 * is inside the ray's tapered half-angle around the ray's declared angle.
 */
function sunVote(px: number, py: number, cx: number, cy: number): number {
  const dx = px - cx;
  const dy = py - cy;
  const r = Math.hypot(dx, dy);
  if (r <= R_DISC) return 0;
  if (r > R_TIP) return RAY_COUNT + 1;
  const deg = (Math.atan2(dy, dx) * 180) / Math.PI;
  const k = Math.round(mod360(deg) / RAY_STEP_DEG) % RAY_COUNT;
  const half =
    RAY_HALF_BASE_DEG + (RAY_HALF_TIP_DEG - RAY_HALF_BASE_DEG) * ((r - R_DISC) / (R_TIP - R_DISC));
  return Math.abs(angleDelta(deg - k * RAY_STEP_DEG)) <= half ? k + 1 : RAY_COUNT + 1;
}

/** Which sun group owns the cell: 0 the disc, k + 1 the ray, -1 none. */
function classifyCell(x: number, y: number, cx: number, cy: number): number {
  const votes = new Int16Array(RAY_COUNT + 2);
  for (const oy of SUB) {
    for (const ox of SUB) {
      const vote = sunVote(x + ox, y + oy, cx, cy);
      votes[vote] = (votes[vote] ?? 0) + 1;
    }
  }
  if ((votes[0] ?? 0) >= 2) return 0;
  let bestK = -1;
  let bestVotes = 1;
  for (let k = 0; k < RAY_COUNT; k++) {
    const v = votes[k + 1] ?? 0;
    if (v > bestVotes) {
      bestVotes = v;
      bestK = k;
    }
  }
  return bestK < 0 ? -1 : bestK + 1;
}

/** One path for a group: `M x y h len v1 h-len z` per horizontal run of its pixels. */
function runsPath(mask: Uint8Array): string {
  const w = ROC_GRID.w;
  const parts: string[] = [];
  for (let y = 0; y < ROC_GRID.h; y++) {
    let x = 0;
    while (x < w) {
      if (mask[y * w + x] !== 1) {
        x += 1;
        continue;
      }
      const start = x;
      while (x < w && mask[y * w + x] === 1) x += 1;
      parts.push(`M${start} ${y}h${x - start}v1h-${x - start}z`);
    }
  }
  return parts.join("");
}

function buildSun(): RocSun {
  const cx = ROC_GRID.cantonW / 2;
  const cy = ROC_GRID.cantonH / 2;
  const groups: Uint8Array[] = [];
  for (let g = 0; g <= RAY_COUNT; g++) groups.push(new Uint8Array(ROC_GRID.w * ROC_GRID.h));
  for (let y = 0; y < ROC_GRID.h; y++) {
    for (let x = 0; x < ROC_GRID.w; x++) {
      const mask = groups[classifyCell(x, y, cx, cy)];
      if (mask !== undefined) mask[y * ROC_GRID.w + x] = 1;
    }
  }
  const rays: RocSunRay[] = [];
  for (let k = 0; k < RAY_COUNT; k++) {
    rays.push({
      index: k,
      angleDeg: k * RAY_STEP_DEG,
      d: runsPath(groups[k + 1] ?? new Uint8Array()),
    });
  }
  return Object.freeze({
    cx,
    cy,
    rDisc: R_DISC,
    rTip: R_TIP,
    discD: runsPath(groups[0] ?? new Uint8Array()),
    rays: Object.freeze(rays),
  });
}

/** The white sun, computed once at module load and never recomputed. */
export const ROC_SUN: RocSun = buildSun();
