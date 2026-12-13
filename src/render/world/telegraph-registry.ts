/**
 * `render/world/telegraph-registry` — the telegraph registry (`R-30.3`, `09` §8.2): one entry per
 * key, giving an attack's shape, severity and the sizes a row leaves to the default. L4,
 * headless. Adding an attack is one entry here; nothing branches on a key.
 *
 * The keys are the enemy records' `telegraphStyle` ids, the boss move ids of every phase, and the
 * keys the publisher writes for the ground rows and the phase transition (`R-30.1`). A test walks
 * the content so a new enemy or boss move without an entry fails.
 */

import {
  TELEGRAPH_AIM_WIDTH_M,
  TELEGRAPH_MELEE_ARC_HALF_DEG,
  TELEGRAPH_TRANSITION_RADIUS_M,
  type TelegraphSeverity,
} from "./telegraph-config";

/** The four shapes a telegraph draws. */
export type TelegraphShape = "circle" | "cone" | "line" | "ring";

/** One registry entry. */
export interface TelegraphStyle {
  readonly shape: TelegraphShape;
  readonly severity: TelegraphSeverity;
  /** Drawn on the ground; `false` for a move whose ground row draws it and whose entry only drives the tell. */
  readonly decal: boolean;
  /** Metres, used when a row's reach is 0. */
  readonly defaultReachM: number;
  /** The shape's secondary size when a row's is 0: a cone's `arcCosHalf`, a line's width in metres. */
  readonly defaultShape: number;
}

const COS_MELEE_ARC = Math.cos((TELEGRAPH_MELEE_ARC_HALF_DEG * Math.PI) / 180);

const entry = (
  shape: TelegraphShape,
  severity: TelegraphSeverity,
  extra: Partial<Pick<TelegraphStyle, "decal" | "defaultReachM" | "defaultShape">> = {},
): TelegraphStyle => ({
  shape,
  severity,
  decal: true,
  defaultReachM: 3,
  defaultShape: 0,
  ...extra,
});

/** Every telegraph, by key. */
export const TELEGRAPH_STYLES: Readonly<Record<string, TelegraphStyle>> = {
  // Enemy `telegraphStyle` ids (`06` §2.1).
  tlg_melee_arc: entry("cone", "ordinary", { defaultShape: COS_MELEE_ARC }),
  tlg_melee_slam: entry("circle", "ordinary"),
  tlg_ranged_aim: entry("line", "ordinary", {
    defaultReachM: 8,
    defaultShape: TELEGRAPH_AIM_WIDTH_M,
  }),
  tlg_detonate_bloom: entry("circle", "unavoidable"),
  // D-685: elite skills (`content/enemies/elites/skills`). A dash draws its line from the elite, a
  // leap its circle at the landing, a hop a thin line behind it.
  elk_lunge: entry("line", "ordinary", { defaultReachM: 6.5, defaultShape: 1.6 }),
  elk_pounce: entry("circle", "ordinary", { defaultReachM: 2.2 }),
  elk_charge: entry("line", "heavy", { defaultReachM: 9, defaultShape: 2.4 }),
  elk_backstep: entry("line", "ordinary", { defaultReachM: 6.5, defaultShape: 1 }),
  elk_stomp: entry("circle", "heavy", { defaultReachM: 4 }),
  elk_breaker: entry("line", "heavy", { defaultReachM: 10, defaultShape: 2.6 }),
  elk_wisp: entry("circle", "ordinary", { defaultReachM: 2 }),
  // Boss moves (`06` §10.5, §11): the shape and size come from the move's effect record.
  rb_swipe: entry("cone", "heavy"),
  rb_slam: entry("circle", "unavoidable", { decal: false }),
  rb_rootquake: entry("circle", "heavy"),
  rb_seedpack: entry("ring", "heavy"),
  // D-685: the moving moves. A dash draws its line from the boss; a leap its circle at the landing.
  rb_charge: entry("line", "heavy", { defaultReachM: 11, defaultShape: 2.8 }),
  rb_leap: entry("circle", "heavy", { defaultReachM: 4.6 }),
  rh_rush: entry("line", "heavy", { defaultReachM: 13, defaultShape: 2.4 }),
  rh_heartfall: entry("circle", "heavy", { defaultReachM: 5.5 }),
  rh_cleave: entry("cone", "heavy"),
  rh_lash: entry("line", "heavy"),
  rh_heartburst: entry("circle", "heavy"),
  rh_riftpulse: entry("ring", "heavy"),
  // Keys the publisher writes (`R-30.1`).
  boss_phase_transition: entry("ring", "unavoidable", {
    defaultReachM: TELEGRAPH_TRANSITION_RADIUS_M,
  }),
  slam_zone: entry("circle", "unavoidable"),
  starfall: entry("circle", "unavoidable"),
  // `BossDef.telegraphStyle` (`06` §9.1).
  ground_ring: entry("circle", "unavoidable"),
};

/** The registry keys in a fixed order; a decal stores its key's index. */
export const TELEGRAPH_KEYS: readonly string[] = Object.keys(TELEGRAPH_STYLES);

const INDEX_OF = new Map<string, number>();
TELEGRAPH_KEYS.forEach((key, i) => INDEX_OF.set(key, i));

/** The index of `key` in {@link TELEGRAPH_KEYS}, or `-1` for a key with no entry. */
export function telegraphIndex(key: string): number {
  return INDEX_OF.get(key) ?? -1;
}

/** The entry at `index` of {@link TELEGRAPH_KEYS}. */
export function telegraphStyleAt(index: number): TelegraphStyle {
  return TELEGRAPH_STYLES[TELEGRAPH_KEYS[index]!]!;
}
