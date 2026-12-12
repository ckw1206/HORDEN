/**
 * `render/effects/looks` — each skill's own cast and impact (`01` R-32.3, `22` §4). L4, headless.
 *
 * Before, a skill with no authored cast or impact drew its element's muzzle or burst, so two fire
 * skills ended in the same picture. A look here is a handful of numbers (which flipbook plays,
 * how big, what flies off); {@link castLayers} and {@link hitLayers} turn it into the layers a shape
 * draws, and {@link withLooks} lays them over a shape table without overriding a phase the shape
 * already authors. A look is data: nothing branches on a skill id.
 */

import { MAX_SHAPE_OF } from "./max-variants";
import { FLIP, FLIP_FRAMES, FULL_CIRCLE, L, type Layer, type VfxFlip, type VfxPrim } from "./layer";

/** The things a cast or impact throws off. */
type Bits = "orb" | "spike" | "crystal" | "streak" | "bolt" | "none";

/** One phase's look. */
interface Look {
  /** The flipbook sequence at the heart of it. */
  flip: VfxFlip;
  /** Its size, metres, at the start. */
  size: number;
  /** Playback speed, frames per second (the phase's length is 8 frames ÷ fps). */
  fps: number;
  /** What flies off, and how many. */
  bits: Bits;
  n: number;
  /** Rise (m) of the flipbook and the bits; gravity (m/s²) on the bits. */
  rise?: number;
  gravity?: number;
  /** A ring of this radius (m) marks the spot; 0 for none. */
  ring?: number;
  /** The flipbook tint: the element colour, its accent, or the shared smoke grey. */
  tint?: Layer["tint"];
  /** A flipbook that shrinks into the spot instead of growing out of it (an implosion). */
  implode?: boolean;
}

/** A skill's two phases. */
interface SkillLook {
  cast?: Look;
  hit?: Look;
}

const BIT_PRIM: Readonly<Record<Exclude<Bits, "none">, VfxPrim>> = {
  orb: "orb",
  spike: "spike",
  crystal: "crystal",
  streak: "streak",
  bolt: "bolt",
};

function bitsOf(look: Look, spread: number, r1: number): Layer[] {
  if (look.bits === "none" || look.n <= 0) return [];
  const prim = BIT_PRIM[look.bits];
  return [
    L({
      prim,
      parts: look.n,
      spread,
      angle0: look.n * 0.37,
      r0: 0.1,
      r1,
      y0: 0.5,
      rise: look.rise ?? 0.3,
      gravity: look.gravity ?? 0,
      size0: prim === "streak" || prim === "bolt" ? 0.08 : 0.14,
      size1: prim === "streak" || prim === "bolt" ? 0.04 : 0.06,
      aspect:
        prim === "streak" || prim === "bolt" ? 6 : prim === "spike" || prim === "crystal" ? 2.6 : 1,
      flicker: prim === "bolt" ? 1 : 0,
      alpha: 0.95,
      accentEvery: 2,
    }),
  ];
}

function flipLayer(look: Look, grow: number): Layer {
  return L({
    prim: "sprite",
    sprite: FLIP[look.flip],
    frames: FLIP_FRAMES,
    fps: look.fps,
    y0: 1,
    rise: look.rise ?? 0,
    size0: look.implode ? look.size * 1.6 : look.size * grow,
    size1: look.implode ? look.size * 0.3 : look.size,
    tint: look.tint ?? "primary",
    alpha: 0.95,
  });
}

/** The layers of a cast: a pop of light, the flipbook, and what the hand throws off. */
export function castLayers(look: Look): readonly Layer[] {
  return [
    L({ prim: "glow", size0: look.size * 0.9, size1: 0.2, tint: "accent", alpha: 0.85 }),
    flipLayer(look, 0.5),
    ...bitsOf(look, 1.2, 0.7 + look.size * 0.3),
    ...(look.ring === undefined || look.ring <= 0
      ? []
      : [L({ prim: "ring", r0: 0.2, r1: look.ring, y0: 0.1, alpha: 0.6, fadePow: 1.4 })]),
  ];
}

/** The layers of an impact: the flipbook at the target, what breaks off, and a mark on the ground. */
export function hitLayers(look: Look): readonly Layer[] {
  return [
    L({ prim: "glow", size0: look.size * 1.1, size1: 0.3, tint: "accent", alpha: 0.8 }),
    flipLayer(look, 0.6),
    ...bitsOf(look, FULL_CIRCLE, 0.6 + look.size * 0.5),
    ...(look.ring === undefined || look.ring <= 0
      ? []
      : [L({ prim: "ring", r0: 0.15, r1: look.ring, y0: 0.08, alpha: 0.7, fadePow: 1.2 })]),
  ];
}

const k = (
  flip: VfxFlip,
  size: number,
  fps: number,
  bits: Bits,
  n: number,
  more: Partial<Look> = {},
): Look => ({ flip, size, fps, bits, n, ...more });

/**
 * Every shape's own phases, by shape key. A shape that authors a phase itself keeps it; the
 * registry test (`tests/render/vfx`) holds that no two skills draw the same cast or impact.
 */
const BASE_LOOKS: Readonly<Record<string, SkillLook>> = {
  // --- Archer ---
  needle: { cast: k("glint", 0.9, 130, "streak", 3), hit: k("spark", 1.2, 66, "streak", 5) },
  spear: {
    cast: k("pulse", 1.2, 66, "orb", 4, { rise: 0.5 }),
    hit: k("pulse", 1.5, 32, "orb", 7, { gravity: 6, rise: 1.2, ring: 1.1 }),
  },
  dart_fan: {
    cast: k("smoke", 1.1, 80, "orb", 3, { tint: "smoke" }),
    hit: k("smoke", 1.4, 40, "none", 0, { tint: "smoke", implode: true }),
  },
  arrow_rain: { hit: k("explosion", 0.9, 40, "streak", 6, { tint: "accent", ring: 0.7 }) },
  afterimage: {
    cast: k("smoke", 1.0, 80, "none", 0, { tint: "smoke" }),
    hit: k("smoke", 1.2, 53, "orb", 4, { tint: "smoke", implode: true }),
  },
  // --- Mage ---
  ember_orb: {
    cast: k("flame", 0.8, 100, "orb", 3, { rise: 0.5 }),
    hit: k("explosion", 1.1, 53, "orb", 5, { rise: 1.4, ring: 0.6 }),
  },
  smoke_bolt: {
    cast: k("smoke", 1.0, 80, "orb", 3, { tint: "smoke", rise: 0.4 }),
    hit: k("explosion", 1.3, 26, "orb", 7, { rise: 1.6, ring: 0.9 }),
  },
  spin_shard: { cast: k("glint", 1.0, 53, "crystal", 4, { rise: 0.2 }) },
  chain_beam: {
    cast: k("spark", 1.0, 100, "streak", 3),
    hit: k("glint", 1.5, 80, "bolt", 6, { ring: 1.0 }),
  },
  sky_bolt: {
    cast: k("spark", 0.8, 100, "streak", 2),
    hit: k("glint", 1.6, 80, "bolt", 8, { ring: 1.4 }),
  },
  fire_ring: {
    cast: k("flame", 1.4, 40, "spike", 6, { ring: 1.8 }),
    hit: k("flame", 1.2, 53, "orb", 5, { rise: 1.4, ring: 0.7 }),
  },
  ice_flower: { cast: k("pulse", 1.2, 40, "crystal", 5, { ring: 1.4 }) },
  spore_tendril: {
    cast: k("smoke", 0.9, 80, "orb", 4, { rise: 0.5 }),
    hit: k("smoke", 1.1, 40, "orb", 6, { rise: 1.1, ring: 0.8 }),
  },
  fire_pillar: { hit: k("explosion", 2.0, 20, "orb", 8, { rise: 1.2, ring: 2.4 }) },
  implode_burst: {
    cast: k("magic", 1.0, 80, "orb", 5, { implode: true }),
    hit: k("magic", 1.5, 53, "streak", 6, { ring: 1.3, rise: 0.5 }),
  },
  // --- Warrior ---
  crescent: { hit: k("spark", 1.2, 80, "streak", 6, { ring: 0.8 }) },
  stone_spikes: {
    cast: k("smoke", 1.0, 53, "spike", 4, { tint: "smoke" }),
    hit: k("smoke", 1.2, 40, "spike", 5, { tint: "smoke", rise: 0.8, ring: 0.7 }),
  },
  shockwave: {
    cast: k("pulse", 1.4, 66, "orb", 5, { tint: "smoke", ring: 1.4 }),
    hit: k("pulse", 2.4, 26, "streak", 8, { ring: 2.8 }),
  },
  multi_crescent: { hit: k("spark", 1.0, 100, "streak", 5, { ring: 0.6 }) },
  ground_crescent: {
    cast: k("slash", 1.1, 100, "streak", 3),
    hit: k("slash", 1.5, 40, "streak", 2, { ring: 0.9 }),
  },
  spin_disc: { hit: k("spark", 1.1, 53, "orb", 6, { ring: 1.2 }) },
  line_spikes: {
    cast: k("smoke", 0.9, 66, "spike", 3, { tint: "smoke" }),
    hit: k("smoke", 1.2, 40, "spike", 5, { tint: "smoke", rise: 0.7 }),
  },
  fire_vortex: { hit: k("flame", 1.1, 53, "orb", 4, { rise: 1.2, ring: 0.65 }) },
  water_current: { hit: k("pulse", 1.1, 66, "orb", 5, { rise: 1.0, ring: 0.9 }) },
  root_web: { cast: k("smoke", 1.0, 40, "spike", 4, { rise: 0.5 }) },
  shadow_storm: {
    cast: k("magic", 1.0, 53, "orb", 4),
    // The storm's orbs break off as it implodes (R-32.3).
    hit: k("smoke", 1.3, 32, "orb", 6, { implode: true }),
  },
};

/** A max-level phase (D-652): the base flipbook 1.5× larger, in the accent, with more bits and a wider ring. */
function grandLook(look: Look | undefined): Look | undefined {
  if (look === undefined) return undefined;
  return {
    ...look,
    size: look.size * 1.5,
    tint: "accent",
    n: look.bits === "none" ? 0 : Math.min(look.n + 3, 8),
    ring: (look.ring ?? 0.6) * 1.6,
  };
}

/** Every shape's own phases, plus each max-level shape's grown copy of its base's. */
export const VFX_LOOKS: Readonly<Record<string, SkillLook>> = (() => {
  const out: Record<string, SkillLook> = { ...BASE_LOOKS };
  for (const [maxKey, baseKey] of Object.entries(MAX_SHAPE_OF)) {
    const base = BASE_LOOKS[baseKey];
    if (base === undefined) continue;
    const cast = grandLook(base.cast);
    const hit = grandLook(base.hit);
    out[maxKey] = {
      ...(cast === undefined ? {} : { cast }),
      ...(hit === undefined ? {} : { hit }),
    };
  }
  return out;
})();

/**
 * Lay {@link VFX_LOOKS} over a shape table: a shape's own `cast` or `hit` is kept, a missing one
 * is filled from its look, and a shape with no look is returned as it was.
 */
export function withLooks<
  T extends Record<
    string,
    { body: readonly Layer[]; cast?: readonly Layer[]; hit?: readonly Layer[] }
  >,
>(base: T): T {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(base)) {
    const def = base[key]!;
    const look = VFX_LOOKS[key];
    out[key] =
      look === undefined
        ? def
        : {
            ...def,
            ...(def.cast === undefined && look.cast !== undefined
              ? { cast: castLayers(look.cast) }
              : {}),
            ...(def.hit === undefined && look.hit !== undefined
              ? { hit: hitLayers(look.hit) }
              : {}),
          };
  }
  return out as T;
}
