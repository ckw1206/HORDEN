/**
 * `render/effects/status-looks` — the look of each status (`R-30.7`, `09` §6): a colour
 * multiplier for the afflicted body, a flicker, and the looping sprite drawn on it. L4, headless.
 *
 * Keyed by the status roster of `R-8.3` (`StatusKind`), so a status added to the roster without a
 * look fails to type-check. A sprite colour is a `render/models` palette token.
 */

import type { StatusKind } from "@/core/content-enums";
import type { PaletteToken } from "@/render/models";
import type { VfxSprite } from "./shapes";
import { STUN_ICON_SIZE_M, STUN_PULSE_DEPTH, STUN_TINT_MULT } from "./stun-look";

/** The statuses of `R-8.3`, in the bit order the tracker stores them. */
export const STATUS_KINDS: readonly StatusKind[] = [
  "Burn",
  "Slow",
  "Shock",
  "Poison",
  "Freeze",
  "Vulnerability",
];

/** One status's look. */
export interface StatusLook {
  /** The colour multiplier of the body at full (`R-30.7`), linear RGB. */
  readonly tint: readonly [number, number, number];
  /** How much the multiplier flickers, `[0, 1]`. */
  readonly pulse: number;
  /** The atlas cell of the looping sprite. */
  readonly sprite: VfxSprite;
  /** The sprite's colour. */
  readonly colour: PaletteToken;
  /** `true` lays the sprite flat on the ground instead of facing the camera. */
  readonly flat?: boolean;
  /** The sprite's size in metres. */
  readonly sizeM: number;
  /** Where the sprite sits, as a fraction of the body's height above its base. */
  readonly heightFrac: number;
  /** How far the sprite rises over one loop, in metres (0 for a sprite that stays put). */
  readonly riseM: number;
  /** The loop's length in seconds. */
  readonly loopS: number;
  /** Higher draws first when an entity has more statuses than `STATUS_FX_PER_ENTITY_MAX`. */
  readonly priority: number;
  /** The status's base duration in seconds (`R-8.3`); twice it is the longest a missed expiry is believed. */
  readonly baseDurationS: number;
}

/**
 * Every status's look, plus the player's `Stun` (`R-30.8`): a stun is `R-8.9`'s state, not a `StatusKind` of
 * `R-8.3`, so it has no tracker bit and is drawn from the snapshot's `player.stunned`.
 */
export const STATUS_LOOKS: Readonly<Record<StatusKind | "Stun", StatusLook>> = {
  Burn: {
    tint: [2.2, 0.75, 0.3],
    pulse: 1,
    sprite: "flame",
    colour: "status_burn",
    sizeM: 1.3,
    heightFrac: 0.45,
    riseM: 0.5,
    loopS: 0.7,
    priority: 5,
    baseDurationS: 4,
  },
  Slow: {
    tint: [0.7, 0.85, 1.3],
    pulse: 0,
    sprite: "ring",
    colour: "status_slow",
    flat: true,
    sizeM: 2.2,
    heightFrac: 0.04,
    riseM: 0,
    loopS: 1.4,
    priority: 1,
    baseDurationS: 3,
  },
  Shock: {
    tint: [1.7, 1.7, 0.55],
    pulse: 1,
    sprite: "lightning",
    colour: "status_shock",
    sizeM: 1.4,
    heightFrac: 0.75,
    riseM: 0,
    loopS: 0.25,
    priority: 4,
    baseDurationS: 3,
  },
  Poison: {
    tint: [0.6, 1.4, 0.5],
    pulse: 0.4,
    sprite: "wisp",
    colour: "status_poison",
    sizeM: 0.9,
    heightFrac: 0.55,
    riseM: 0.7,
    loopS: 1.1,
    priority: 3,
    baseDurationS: 6,
  },
  Freeze: {
    tint: [0.55, 1.15, 2.1],
    pulse: 0,
    sprite: "sparkle",
    colour: "status_freeze",
    sizeM: 1.5,
    heightFrac: 0.6,
    riseM: 0,
    loopS: 0.9,
    priority: 6,
    baseDurationS: 1.5,
  },
  Vulnerability: {
    tint: [1.5, 0.6, 1.6],
    pulse: 0.5,
    sprite: "halo",
    colour: "status_vulnerability",
    sizeM: 1.2,
    heightFrac: 1.2,
    riseM: 0,
    loopS: 1.0,
    priority: 2,
    baseDurationS: 6,
  },
  Stun: {
    tint: STUN_TINT_MULT,
    pulse: STUN_PULSE_DEPTH,
    sprite: "star",
    colour: "status_stun",
    sizeM: STUN_ICON_SIZE_M,
    heightFrac: 1.206,
    riseM: 0,
    loopS: 1,
    priority: 7,
    baseDurationS: 0.6,
  },
};

/** `R-30.7` `STATUS_FX_LIVE_MAX`: status sprites drawn at once. */
export const STATUS_FX_LIVE_MAX = 96;
/** `R-30.7` `STATUS_FX_RANGE_M`: an entity farther than this from the player draws no status sprite. */
export const STATUS_FX_RANGE_M = 24;
/** `R-30.7` `STATUS_FX_PER_ENTITY_MAX`: sprites one entity draws. */
export const STATUS_FX_PER_ENTITY_MAX = 2;
