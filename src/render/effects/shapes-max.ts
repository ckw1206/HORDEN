/**
 * `render/effects/shapes-max` — the max-level looks (D-652). L4, headless. Each is the skill's
 * base shape grown by a factor, with one golden accent layer on top (a shockwave ring, a halo, a
 * second volley), so a maxed skill reads as the same skill at a larger scale, not a new one. The
 * layer, part and primitive caps of R-25.10 hold: an accent replaces a layer when the base has four.
 */

import { FULL_CIRCLE, L, type Layer } from "./layer";
/** The fields of `shapes`' `ShapeDef` this file reads (declared here: `shapes` imports this file). */
interface ShapeDef {
  body: readonly Layer[];
  cast?: readonly Layer[];
  hit?: readonly Layer[];
  linger?: readonly Layer[];
  refM?: number;
}

/** `base` with every layer's size and (non-reach) distances grown by `k`, `drop`ped layers removed, `extra` added. */
function grown(
  base: ShapeDef,
  k: number,
  extra: readonly Layer[],
  drop: readonly number[] = [],
): ShapeDef {
  const grow = (l: Layer): Layer =>
    l.reach
      ? { ...l, size0: l.size0 * k, size1: l.size1 * k }
      : {
          ...l,
          size0: l.size0 * k,
          size1: l.size1 * k,
          r0: l.r0 * k,
          r1: l.r1 * k,
          along: l.along * k,
        };
  const body = base.body.filter((_, i) => !drop.includes(i)).map(grow);
  // A phase the base authors itself is grown too, so the max look never repeats it (R-32.3).
  const phase = (layers: readonly Layer[] | undefined): readonly Layer[] | undefined =>
    layers?.map(grow);
  const cast = phase(base.cast);
  const hit = phase(base.hit);
  const linger = phase(base.linger);
  return {
    ...base,
    body: [...body, ...extra],
    ...(cast === undefined ? {} : { cast }),
    ...(hit === undefined ? {} : { hit }),
    ...(linger === undefined ? {} : { linger }),
  };
}

/** The shapes a max look needs; passed the base table so this file never imports `shapes`' values. */
export function maxShapes(base: {
  needle: ShapeDef;
  arrow_rain: ShapeDef;
  crescent: ShapeDef;
  multi_crescent: ShapeDef;
  ground_crescent: ShapeDef;
  spin_disc: ShapeDef;
  line_spikes: ShapeDef;
  smoke_bolt: ShapeDef;
  spin_shard: ShapeDef;
  spore_tendril: ShapeDef;
}): {
  needle_max: ShapeDef;
  arrow_rain_max: ShapeDef;
  crescent_max: ShapeDef;
  multi_crescent_max: ShapeDef;
  ground_crescent_max: ShapeDef;
  spin_disc_max: ShapeDef;
  line_spikes_max: ShapeDef;
  smoke_bolt_max: ShapeDef;
  spin_shard_max: ShapeDef;
  spore_tendril_max: ShapeDef;
} {
  return {
    // Swiftshot: a thicker arrow and a long golden comet tail.
    needle_max: grown(base.needle, 1.5, [
      L({
        prim: "streak",
        size0: 0.22,
        size1: 0.04,
        aspect: 26,
        along: 0.4,
        alpha: 0.55,
        tint: "accent",
      }),
    ]),
    // Skyfall Volley: a second, denser golden volley over the same zone.
    arrow_rain_max: grown(base.arrow_rain, 1.2, [
      L({
        prim: "arrow",
        parts: 8,
        spread: FULL_CIRCLE,
        angle0: 0.6,
        r0: 1.6,
        r1: 1.6,
        y0: 3.4,
        reach: true,
        rise: -3.4,
        size0: 0.055,
        aspect: 9,
        pitch: 1.35,
        loop: 0.4,
        tint: "accent",
        fadePow: 0.3,
      }),
    ]),
    // Cleave: a bigger crescent trailing a ground shockwave ring.
    crescent_max: grown(base.crescent, 1.35, [
      L({
        prim: "ring",
        r0: 0.8,
        r1: 3.4,
        y0: 0.08,
        alpha: 0.6,
        tint: "accent",
        fadePow: 1.5,
        band: 0.3,
      }),
    ]),
    // Thornstorm Flurry: a spinning ring of golden thorns after each cut.
    multi_crescent_max: grown(base.multi_crescent, 1.3, [
      L({
        prim: "spike",
        parts: 8,
        spread: FULL_CIRCLE,
        r0: 1.8,
        r1: 2.6,
        y0: 0.2,
        rise: 0.6,
        spin: -6,
        size0: 0.12,
        aspect: 3,
        tint: "accent",
      }),
      L({ prim: "ring", r0: 0.9, r1: 2.8, y0: 0.08, alpha: 0.5, tint: "accent", band: 0.25 }),
    ]),
    // Cleaving Wave: giant crescents with a shockwave scar behind them.
    ground_crescent_max: grown(base.ground_crescent, 1.5, [
      L({
        prim: "ring",
        r0: 0.6,
        r1: 2.6,
        along: 2.2,
        y0: 0.07,
        alpha: 0.55,
        tint: "accent",
        fadePow: 1.4,
        band: 0.3,
      }),
    ]),
    // Wheeling Blade: a golden halo ring replaces the plain one.
    spin_disc_max: grown(
      base.spin_disc,
      1.35,
      [L({ prim: "ring", r0: 1.0, r1: 1.0, y0: 0.9, alpha: 0.7, tint: "accent", band: 0.12 })],
      [1],
    ),
    // Thornline Eruption: a second, taller layer of golden thorns on the same line.
    line_spikes_max: grown(base.line_spikes, 1.2, [
      L({
        prim: "spike",
        parts: 7,
        r0: 0.3,
        r1: 0.3,
        along: 11.5,
        y0: -0.1,
        reach: true,
        rise: 0.7,
        size0: 0.18,
        size1: 0.14,
        aspect: 6,
        stagger: 0.8,
        tint: "accent",
        alpha: 0.85,
        fadePow: 1.3,
      }),
    ]),
    // Cinder Bolt (Pyre Lance): the smoke trail gives way to a long golden flame lance.
    smoke_bolt_max: grown(
      base.smoke_bolt,
      1.4,
      [
        L({
          prim: "streak",
          size0: 0.2,
          size1: 0.05,
          aspect: 22,
          along: 0.5,
          alpha: 0.7,
          tint: "accent",
          flicker: 1,
        }),
        L({
          prim: "flame",
          parts: 4,
          along: 2.2,
          rise: 0.5,
          size0: 0.22,
          size1: 0.08,
          aspect: 2.4,
          stagger: 0.7,
          tint: "accent",
          flicker: 1,
          alpha: 0.8,
        }),
      ],
      [0, 2],
    ),
    // Frost Shard (Glacial Ricochet): a ring of golden ice crystals circles the shard.
    spin_shard_max: grown(
      base.spin_shard,
      1.3,
      [
        L({
          prim: "crystal",
          parts: 5,
          spread: FULL_CIRCLE,
          r0: 0.5,
          r1: 0.5,
          spin: -9,
          size0: 0.1,
          size1: 0.08,
          aspect: 3,
          tint: "accent",
          alpha: 0.9,
        }),
      ],
      [3],
    ),
    // Creeping Blight (Plague Bloom): a halo of golden pollen blooms around the spore.
    spore_tendril_max: grown(base.spore_tendril, 1.35, [
      L({
        prim: "orb",
        parts: 7,
        spread: FULL_CIRCLE,
        r0: 0.35,
        r1: 1.0,
        y0: 0.1,
        rise: 0.5,
        spin: 5,
        size0: 0.07,
        size1: 0.03,
        tint: "accent",
        flicker: 1,
        alpha: 0.85,
      }),
    ]),
  };
}
