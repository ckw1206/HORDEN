/**
 * `render/scene/palette` — the tint lane's colour table (`09` §10.3, `16` §5.3
 * placeholder art). L4, headless.
 *
 * The snapshot's `tint` lane indexes this table. Lane 0 is the "no tint assigned"
 * grey, which is what the sim publishes for a slot without a `RenderReference` row.
 * Lanes 1–6 are archetype tints. Warm hues are reserved for threats (`09` §10.3), so
 * only enemy lanes use them.
 *
 * Authored in sRGB, converted once to linear at module load: three.js treats
 * per-instance colour as linear working space, so raw sRGB values would draw washed out.
 */

/** The tint colours, sRGB `0..1` per channel. Index = tint lane. */
export const TINT_PALETTE_SRGB: readonly (readonly [number, number, number])[] = [
  [0.75, 0.75, 0.78], // 0 unassigned grey
  [0.86, 0.42, 0.26], // 1 ember
  [0.3, 0.62, 0.86], // 2 aqua
  [0.46, 0.74, 0.36], // 3 thorn
  [0.88, 0.82, 0.34], // 4 shock
  [0.66, 0.44, 0.86], // 5 shadow
  [0.9, 0.36, 0.52], // 6 crit
];

/** How many tint lanes the table defines. */
export const TINT_COUNT = TINT_PALETTE_SRGB.length;

/** One sRGB channel to linear light (IEC 61966-2-1). */
export function srgbToLinear(channel: number): number {
  if (channel <= 0.04045) return channel / 12.92;
  return Math.pow((channel + 0.055) / 1.055, 2.4);
}

/** The table in linear light, three floats per lane, built once. */
export const TINT_PALETTE_LINEAR: Float32Array = (() => {
  const out = new Float32Array(TINT_COUNT * 3);
  for (let i = 0; i < TINT_COUNT; i += 1) {
    const rgb = TINT_PALETTE_SRGB[i]!;
    out[i * 3] = srgbToLinear(rgb[0]);
    out[i * 3 + 1] = srgbToLinear(rgb[1]);
    out[i * 3 + 2] = srgbToLinear(rgb[2]);
  }
  return out;
})();

/**
 * The table index for a tint lane value. A lane past the table wraps; a non-finite
 * lane is index 0, the honest "unassigned" colour.
 */
export function tintIndex(tint: number): number {
  if (!Number.isFinite(tint)) return 0;
  const whole = Math.trunc(tint);
  return ((whole % TINT_COUNT) + TINT_COUNT) % TINT_COUNT;
}

/** Write the linear colour for `tint` into `out[offset..offset+2]`. Allocation-free. */
export function writeTintColor(out: Float32Array, offset: number, tint: number): void {
  const base = tintIndex(tint) * 3;
  out[offset] = TINT_PALETTE_LINEAR[base]!;
  out[offset + 1] = TINT_PALETTE_LINEAR[base + 1]!;
  out[offset + 2] = TINT_PALETTE_LINEAR[base + 2]!;
}
