/**
 * `app/fallback-colors` — the colours of the shell's pre-UI fallback surfaces (the pause
 * notice, the start failure and the dev save lab). Each is a palette token or a mix or
 * alpha of one, so no hex literal sits outside `palette.ts` (`09` §10.8).
 */

import { PALETTE_HEX, type PaletteToken } from "@/render/models";

/** An `rgba()` of a palette token. */
function rgba(token: PaletteToken, alpha: number): string {
  const value = Number.parseInt(PALETTE_HEX[token].slice(1), 16);
  return `rgba(${(value >> 16) & 0xff},${(value >> 8) & 0xff},${value & 0xff},${alpha})`;
}

/** A CSS mix of `percent` of palette token `a` with the rest `b`. */
function mix(a: PaletteToken, percent: number, b: PaletteToken): string {
  return `color-mix(in srgb,${PALETTE_HEX[a]} ${percent}%,${PALETTE_HEX[b]})`;
}

/** The fallback surfaces' colours. */
export const FALLBACK_COLORS = {
  /** Text on a dark scrim. */
  text: PALETTE_HEX.flower_white,
  /** A dark scrim over the canvas. */
  scrim: rgba("ink", 0.72),
  /** A dark panel. */
  panel: rgba("ink", 0.92),
  /** A recessed well inside a panel. */
  well: rgba("ink", 1),
  /** A control's fill. */
  control: mix("leaf_dark", 40, "ink"),
  /** A border. */
  border: mix("ink", 60, "flower_white"),
  /** A button border. */
  buttonBorder: mix("leaf_dark", 30, "ink"),
  /** Secondary text. */
  textSoft: mix("flower_white", 85, "aqua_fin"),
} as const;
