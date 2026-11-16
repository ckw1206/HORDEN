/**
 * `render/feedback/rules` — the combat-feedback constants of `01` §24 (R-24.8) and the pure
 * rules built on them: the number format (R-24.4), the number styles (R-24.1–R-24.3) and the
 * XP orb tiers (R-24.5). L4, headless: no three.js, so every rule is unit-testable.
 */

import { PALETTE_HEX } from "@/render/models";

/** `R-24.8` `DMG_NUM_HEIGHT_M`: a normal glyph's height, metres. */
export const DMG_NUM_HEIGHT_M = 0.45;
/** `R-24.8` `DMG_NUM_RISE_M`: how far a number rises over its lifetime, metres. */
export const DMG_NUM_RISE_M = 0.9;
/** `R-24.8` `DMG_NUM_LIFETIME_S`: a normal number's lifetime, seconds. */
export const DMG_NUM_LIFETIME_S = 0.75;
/** `R-24.8` `DMG_NUM_FADE_FRACTION`: the closing fraction of the lifetime spent fading. */
export const DMG_NUM_FADE_FRACTION = 0.4;
/** `R-24.8` `DMG_NUM_JITTER_M`: the largest lateral offset, metres. */
export const DMG_NUM_JITTER_M = 0.3;
/** `R-24.8` `DMG_NUM_CRIT_SCALE`: a crit's size against a normal number. */
export const DMG_NUM_CRIT_SCALE = 1.7;
/** `R-24.8` `DMG_NUM_CRIT_OUTLINE_PX`: how much thicker a crit's outline is, pixels. */
export const DMG_NUM_CRIT_OUTLINE_PX = 2;
/** `R-24.8` `DMG_NUM_CRIT_POP_SCALE`: the crit pop's overshoot. */
export const DMG_NUM_CRIT_POP_SCALE = 1.3;
/** `R-24.8` `DMG_NUM_CRIT_POP_S`: the time to reach the overshoot, seconds. */
export const DMG_NUM_CRIT_POP_S = 0.08;
/** `R-24.8` `DMG_NUM_CRIT_LIFETIME_S`: a crit number's lifetime, seconds. */
export const DMG_NUM_CRIT_LIFETIME_S = 0.95;
/** `R-24.8` `CRIT_BURST_S`: a crit burst's lifetime, seconds (R-24.2). */
export const CRIT_BURST_S = 0.12;
/** `R-24.11` `PRES_DMG_NUM_AGGREGATE_S`: the window normal hits from one source merge in, seconds. */
export const PRES_DMG_NUM_AGGREGATE_S = 0.25;
/** `R-24.8` `ESSENCE_WISP_FLIGHT_S`: a wisp's flight, seconds (R-24.6). */
export const ESSENCE_WISP_FLIGHT_S = 0.5;
/** `R-24.8` `ESSENCE_WISP_TIER_MEDIUM` / `_LARGE`: Essence amounts (R-24.6). */
export const ESSENCE_WISP_TIER_MEDIUM = 3;
export const ESSENCE_WISP_TIER_LARGE = 15;
/** `R-24.8` `ESSENCE_WISP_LIVE_MAX`: live wisps (R-24.6). */
export const ESSENCE_WISP_LIVE_MAX = 32;
/** `R-24.8` `DMG_NUM_PLAYER_SCALE`: a player-side number's size against a normal one. */
export const DMG_NUM_PLAYER_SCALE = 0.9;
/** `R-24.8` `XP_ORB_TIER_MEDIUM` / `XP_ORB_TIER_LARGE`, XP. */
export const XP_ORB_TIER_MEDIUM = 5;
export const XP_ORB_TIER_LARGE = 25;
/** `R-24.8` `XP_ORB_SCALE` small / medium / large. */
export const XP_ORB_SCALE: readonly number[] = [1.0, 1.35, 1.8];

/** `13` §5.5 `POOL_DAMAGE_NUMBER_CAPACITY`: the damage-number pool. */
export const POOL_DAMAGE_NUMBER_CAPACITY = 128;
/**
 * `13` §3 row 8 `PERF_DAMAGE_NUMBERS_LIVE_MAX` per tier. The run renderer is fixed at High
 * until a tier selector exists (`render/scene` `PERF_TIERS`).
 */
export const PERF_DAMAGE_NUMBERS_LIVE_MAX = { high: 64, medium: 32, low: 16 } as const;

/**
 * Presentation choice (no rule ID): a normal number's glyph outline, pixels of the glyph atlas.
 * R-24.2 sets a crit's outline relative to it.
 */
export const DMG_NUM_OUTLINE_PX = 3;

/**
 * Number and XP orb colours, sRGB hex: `crit`, `hurt` and the three XP tiers are R-24.7's tokens.
 * `normal` is a presentation choice (no rule ID): white, the untinted colour until the hit path
 * carries an element for R-24.1's tint (`09` §10.8).
 */
export const FEEDBACK_COLORS = {
  normal: 0xffffff,
  crit: 0xff8a2a,
  hurt: 0xff5a4e,
  xpSmall: 0x7fe3ff,
  xpMedium: 0x4cf08a,
  xpLarge: 0xc07bff,
} as const;

/**
 * R-24.1 — the tint of a normal number by `DamageDealt.element`: the element's colour token of
 * `09` §10.8. `0` means no tint (an unknown element).
 */
const ELEMENT_TINT: Readonly<Record<string, number>> = Object.fromEntries(
  ["Physical", "Fire", "Water", "Lightning", "Earth", "Shadow"].map((element) => [
    element,
    parseInt(PALETTE_HEX[element.toLowerCase() as "fire"].slice(1), 16),
  ]),
);
export function elementTint(element: string): number {
  return ELEMENT_TINT[element] ?? 0;
}

/** The glyph cells of the atlas, in cell order (`09` §15.1). */
export const GLYPHS = "0123456789.km!EVAD";
/** Atlas cells across: a row of the atlas holds `GLYPHS` and the cells after it are unused. */
export const ATLAS_COLS = 20;
/** Atlas cell of `.`, `k`, `m` and `!`. */
export const GLYPH_DOT = 10;
export const GLYPH_K = 11;
export const GLYPH_M = 12;
export const GLYPH_BANG = 13;
/** Atlas cells of the word `EVADE` (R-24.3): `E`, `V`, `A`, `D`. */
export const GLYPH_E = 14;
export const GLYPH_V = 15;
export const GLYPH_A = 16;
export const GLYPH_D = 17;

/** R-24.3 — write the glyph cells of the word `EVADE` into `out` from `offset`; returns 5. */
export function writeEvadeGlyphs(out: Uint8Array, offset: number): number {
  out[offset] = GLYPH_E;
  out[offset + 1] = GLYPH_V;
  out[offset + 2] = GLYPH_A;
  out[offset + 3] = GLYPH_D;
  out[offset + 4] = GLYPH_E;
  return 5;
}
/** Most glyphs one number can hold: `1000.0m!` (R-24.4 plus R-24.2's `!`). */
export const MAX_GLYPHS = 8;

/**
 * R-24.4 — write the glyph cells of `amount` into `out` from `offset`; returns the count.
 * Below 1,000 `round(amount)`; from 1,000 one decimal and `k`; from 1,000,000 one decimal and
 * `m`. Allocation-free: no string is built.
 */
export function writeAmountGlyphs(amount: number, out: Uint8Array, offset: number): number {
  const a = Number.isFinite(amount) && amount > 0 ? amount : 0;
  let suffix = -1;
  let tenths: number;
  if (a >= 1_000_000) {
    suffix = GLYPH_M;
    tenths = Math.round(a / 100_000);
  } else if (a >= 1_000) {
    suffix = GLYPH_K;
    tenths = Math.round(a / 100);
  } else {
    tenths = Math.round(a) * 10;
  }
  // `999,950` rounds to `1000.0k`; carry it to `1.0m` as R-24.4's next band.
  if (suffix === GLYPH_K && tenths >= 10_000) {
    suffix = GLYPH_M;
    tenths = Math.round(a / 100_000);
  }
  let whole = Math.floor(tenths / 10);
  const frac = tenths % 10;
  let n = 0;
  // Digits of `whole`, most significant first, at most four so a suffixed crit fits
  // `MAX_GLYPHS`.
  let div = 1;
  while (whole >= div * 10 && div < 1000) div *= 10;
  if (whole >= div * 10) whole = div * 10 - 1;
  for (; div >= 1; div = Math.floor(div / 10)) {
    out[offset + n] = Math.floor(whole / div) % 10;
    n += 1;
    if (div === 1) break;
  }
  if (suffix >= 0) {
    out[offset + n] = GLYPH_DOT;
    out[offset + n + 1] = frac;
    out[offset + n + 2] = suffix;
    n += 3;
  }
  return n;
}

/** Which style a number is drawn in (R-24.1–R-24.3). */
export const NUMBER_KIND = { normal: 0, crit: 1, hurt: 2, evade: 3 } as const;
export type NumberKind = (typeof NUMBER_KIND)[keyof typeof NUMBER_KIND];

/** One style record, filled by {@link numberStyle}. */
export interface NumberStyle {
  /** Glyph height, metres. */
  height: number;
  /** sRGB colour. */
  color: number;
  lifetimeS: number;
  /** Atlas row: 0 the normal outline, 1 the crit outline (R-24.2). */
  outlineRow: number;
  /** Whether the `!` glyph follows the amount (R-24.2). */
  bang: boolean;
  /** Whether the pop runs (R-24.2). */
  pop: boolean;
}

/**
 * R-24.1–R-24.3 — fill `out` with the style of a `kind` number. A crit differs from a normal
 * hit of the same amount in size, colour, outline, glyph set and pop, so the read survives
 * colour blindness (R-24.2).
 */
export function numberStyle(kind: NumberKind, out: NumberStyle): NumberStyle {
  out.height = DMG_NUM_HEIGHT_M;
  out.color = FEEDBACK_COLORS.normal;
  out.lifetimeS = DMG_NUM_LIFETIME_S;
  out.outlineRow = 0;
  out.bang = false;
  out.pop = false;
  if (kind === NUMBER_KIND.crit) {
    out.height = DMG_NUM_HEIGHT_M * DMG_NUM_CRIT_SCALE;
    out.color = FEEDBACK_COLORS.crit;
    out.lifetimeS = DMG_NUM_CRIT_LIFETIME_S;
    out.outlineRow = 1;
    out.bang = true;
    out.pop = true;
  } else if (kind === NUMBER_KIND.hurt || kind === NUMBER_KIND.evade) {
    // R-24.3: an evaded hit shows `EVADE` "in the same style" as the damage the player takes.
    out.height = DMG_NUM_HEIGHT_M * DMG_NUM_PLAYER_SCALE;
    out.color = FEEDBACK_COLORS.hurt;
  }
  return out;
}

/**
 * R-24.2 — the crit pop's size factor at `ageS`: up to `DMG_NUM_CRIT_POP_SCALE` over
 * `DMG_NUM_CRIT_POP_S`, then back to 1 over the same span (presentation choice: the settle's
 * length has no rule ID).
 */
export function popFactor(ageS: number): number {
  const t = ageS / DMG_NUM_CRIT_POP_S;
  if (t <= 0) return 1;
  const peak = DMG_NUM_CRIT_POP_SCALE - 1;
  if (t < 1) return 1 + peak * t;
  if (t < 2) return 1 + peak * (2 - t);
  return 1;
}

/** R-24.1 — opacity at `ageS` of `lifetimeS`: full, then a linear fade over the last fraction. */
export function fadeAlpha(ageS: number, lifetimeS: number): number {
  const fadeStart = lifetimeS * (1 - DMG_NUM_FADE_FRACTION);
  if (ageS <= fadeStart) return 1;
  const a = 1 - (ageS - fadeStart) / (lifetimeS * DMG_NUM_FADE_FRACTION);
  return a > 0 ? a : 0;
}

/**
 * R-24.1 — the lateral offset in `[-DMG_NUM_JITTER_M, DMG_NUM_JITTER_M]`, derived from the
 * target's slot index and the tick only (an integer hash, no random stream).
 */
export function jitterM(targetIndex: number, tick: number): number {
  let h = Math.imul(targetIndex | 0, 0x9e3779b1) ^ Math.imul(tick | 0, 0x85ebca6b);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return ((h >>> 0) / 0xffffffff) * 2 * DMG_NUM_JITTER_M - DMG_NUM_JITTER_M;
}

/** R-24.5 — the tier of an XP orb of `value` at spawn: 0 small, 1 medium, 2 large. */
export function xpOrbTier(value: number): number {
  if (value < XP_ORB_TIER_MEDIUM) return 0;
  if (value < XP_ORB_TIER_LARGE) return 1;
  return 2;
}

/** R-24.5 — the colour of each tier, in tier order. */
export const XP_ORB_COLORS: readonly number[] = [
  FEEDBACK_COLORS.xpSmall,
  FEEDBACK_COLORS.xpMedium,
  FEEDBACK_COLORS.xpLarge,
];
