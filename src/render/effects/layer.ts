/**
 * `render/effects/layer` — the layer row every look is built from (`22` §4, R-25.8), its
 * constructor and the flipbook rows (R-32.1). L4, headless. Split from `shapes` so the per-skill
 * looks (`looks`) and the shape table can both build layers without importing each other.
 */

/**
 * The primitive meshes, one instanced draw each (R-25.5, R-25.9). The first is the orb: wisps
 * draw into it.
 */
export const VFX_PRIMS = [
  "orb",
  "bar",
  "ring",
  "crescent",
  "spike",
  "arrow",
  "glow",
  "streak",
  "bolt",
  "flame",
  "comet",
  "crystal",
  "saw",
  "sprite",
] as const;
export type VfxPrim = (typeof VFX_PRIMS)[number];

/**
 * The rows of the flipbook atlas (`assets/flipbook/flipbook.png`, 8 × 8 cells, one eight-frame
 * sequence per row): the base cell of a sequence is its row × 8. A sprite layer with `frames`
 * plays one.
 */
export const VFX_FLIPS = [
  "smoke",
  "flame",
  "explosion",
  "spark",
  "magic",
  "slash",
  "pulse",
  "glint",
] as const;
export type VfxFlip = (typeof VFX_FLIPS)[number];
export const FLIP = Object.fromEntries(VFX_FLIPS.map((n, i) => [n, i * 8])) as Record<
  VfxFlip,
  number
>;
/** Frames in each flipbook sequence. */
export const FLIP_FRAMES = 8;

/** One layer's arrangement. Angles are radians about the heading, lengths metres. */
export interface Layer {
  prim: VfxPrim;
  /** Parts, 1..`VFX_PARTS_MAX` (R-25.8). */
  parts: number;
  /** Heading offset of the first part, and the total fan the parts spread over (≥ 6.2 is a full circle). */
  angle0: number;
  spread: number;
  /** Distance from the anchor at the start and the end of the life; a flat part's radius. */
  r0: number;
  r1: number;
  /** Length the parts line up behind the head in flight (a trail), or ahead of the anchor otherwise. */
  along: number;
  /** Height at the start, the rise over the life, and the downward pull in m/s² (a negative one lifts). */
  y0: number;
  rise: number;
  gravity: number;
  /** Angular speed of the arrangement, radians per second. */
  spin: number;
  /** Part size at the start and the end of the life; the width of a ribbon or arrow. */
  size0: number;
  size1: number;
  /** Stretch: length (or height) is size × aspect. */
  aspect: number;
  /** Fraction of the life over which later parts start late. */
  stagger: number;
  /** Every n-th part takes the accent colour; 0 for none. */
  accentEvery: number;
  /** Which colour the layer draws in; `smoke` is the shared grey. */
  tint: "primary" | "accent" | "smoke" | "dark" | "steel";
  /** Fade exponent: higher holds brightness longer. */
  fadePow: number;
  /** Size wobble and shader flicker, 0..1. */
  flicker: number;
  /** Peak opacity, 0..1. */
  alpha: number;
  /** Nose-down tilt of the part's length axis, radians (negative points it up). */
  pitch: number;
  /** Extra turn of the part about the vertical, radians (π/2 faces a ribbon along its orbit). */
  face: number;
  /** Seconds one cycle takes for a part that repeats (rain, vortex); 0 plays the life once. */
  loop: number;
  /** Seconds the layer takes to reach full size; 0 starts full. */
  grow: number;
  /** The atlas cell a `sprite` layer draws (an index into {@link VFX_SPRITES}), or the first flipbook cell when `frames` is set. */
  sprite: number;
  /** Frames of a flipbook sequence the layer plays from cell `sprite` (R-32.1); 0 draws the single cell. */
  frames: number;
  /** Flipbook playback speed, frames per second (R-32.1). */
  fps: number;
  /** Height added to every odd part, metres: one layer drawn at two heights. */
  yAlt: number;
  /**
   * R-25.12: the layer spans the skill's reach. Its `r0`, `r1`, `along` and flat radii are true
   * metres at the shape's `refM` and scale by the skill's reach over `refM`; it stays at the cast
   * origin (a flight does not carry it) and its flat parts all span the full radius. Part sizes
   * do not scale.
   */
  reach: boolean;
  /**
   * Drawn width of a ring's band, metres, held as the ring grows (R-25.11's perimeter rings);
   * 0 keeps the mesh's band, `RING_INNER` of the outer radius. Only a `ring` reads it.
   */
  band: number;
}

/** A full circle, radians (a layer with `spread` at or past 6.2 spreads its parts all round). */
export const FULL_CIRCLE = 6.28;

export function L(o: Partial<Layer> & Pick<Layer, "prim">): Layer {
  return {
    parts: 1,
    angle0: 0,
    spread: 0,
    r0: 0,
    r1: 0,
    along: 0,
    y0: 1,
    rise: 0,
    gravity: 0,
    spin: 0,
    size0: 0.2,
    size1: 0.2,
    aspect: 1,
    stagger: 0,
    accentEvery: 0,
    tint: "primary",
    fadePow: 1,
    flicker: 0,
    alpha: 1,
    pitch: 0,
    face: 0,
    loop: 0,
    grow: 0,
    sprite: 0,
    frames: 0,
    fps: 0,
    yAlt: 0,
    reach: false,
    band: 0,
    ...o,
  };
}
