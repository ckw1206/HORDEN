/**
 * `render/effects/constants` — the constants of `01` §25 (R-25.7), the colour tokens of R-25.2. L4, headless: no three.js.
 */

/** `R-25.7` `VFX_CAST_MAX_S`: the longest cast phase, seconds. */
export const VFX_CAST_MAX_S = 0.25;
/** `R-25.7` `VFX_IMPACT_MAX_S`: the longest impact phase, seconds. */
export const VFX_IMPACT_MAX_S = 0.4;
/** `R-25.7` `VFX_LINGER_MAX_S`: the longest authored linger phase, seconds. */
export const VFX_LINGER_MAX_S = 0.6;
/** `R-28.3` `DEATH_PUFF_S`: the death puff's length, seconds (within `VFX_IMPACT_MAX_S`). */
export const DEATH_PUFF_S = 0.38;
/** `R-30.9` `STATUS_BURST_S`: the length of the burst a newly landed status plays, seconds. */
export const STATUS_BURST_S = 0.3;
/** `R-25.11` `VFX_ULT_CAST_MAX_S`: the longest cast phase of an ultimate's set, seconds. */
export const VFX_ULT_CAST_MAX_S = 0.5;
/** `R-25.11` `VFX_ULT_IMPACT_MAX_S`: the longest impact phase of an ultimate's set, seconds. */
export const VFX_ULT_IMPACT_MAX_S = 0.6;
/** `R-25.11` `VFX_ULT_LINGER_MAX_S`: the longest authored linger of an ultimate's set, seconds. */
export const VFX_ULT_LINGER_MAX_S = 1.4;
/** `R-25.11` `VFX_ULT_PARTS_MAX`: most parts one layer of an ultimate's set draws. */
export const VFX_ULT_PARTS_MAX = 16;
/** `R-25.11` `VFX_ULT_TRAVEL_MAX_S`: the longest authored travel phase of an ultimate's set, seconds. */
export const VFX_ULT_TRAVEL_MAX_S = 1.2;
/** `R-25.14` `VFX_ULT_DRAW_CALLS_MAX`: the draw calls one staged ultimate costs. */
export const VFX_ULT_DRAW_CALLS_MAX = 12;
/** `R-25.14` `VFX_ULT_LIGHTS_MAX`: pre-pooled point lights per staged ultimate, parked at intensity 0. */
export const VFX_ULT_LIGHTS_MAX = 1;
/** `R-25.14` `VFX_ULT_SHOCKWAVES_MAX`: shockwaves the shared distortion pass draws at once. */
export const VFX_ULT_SHOCKWAVES_MAX = 1;
/** `R-25.14` `VFX_ULT_STAGE_LINGER_MAX_S`: the longest aftermath of a staged ultimate, seconds. */
export const VFX_ULT_STAGE_LINGER_MAX_S = 4.5;
/** `R-25.14` `VFX_LOW_PARTICLE_FRAC`: the share of instanced particles the LOW tier keeps. */
export const VFX_LOW_PARTICLE_FRAC = 0.35;
/** `R-25.14` `VFX_DISTORT_SCALE`: the distortion pass's resolution, as a fraction of the canvas. */
export const VFX_DISTORT_SCALE = 0.5;
/**
 * Inner radius of the ring mesh, as a fraction of the outer: the band a ring layer with no `band`
 * draws (`22` §4). Presentation choice.
 */
export const RING_INNER = 0.7;
/** `R-25.7` `VFX_INSTANCES_PER_SET_MAX`: live instances of one set. */
export const VFX_INSTANCES_PER_SET_MAX = 16;
/** `R-25.7` `VFX_SKILL_LIVE_MAX`: live skill-effect instances in all. */
export const VFX_SKILL_LIVE_MAX = 128;
/** `R-25.7` `POOL_SKILL_VFX_CAPACITY`: the skill-effect pool (`13` §5.5). */
export const POOL_SKILL_VFX_CAPACITY = 160;
/** `R-25.7` `VFX_IMPACT_COALESCE_S`: impacts of one set on one target within it play once. */
export const VFX_IMPACT_COALESCE_S = 0.05;
/** `R-25.7` `VFX_SKILL_CPU_MS`: the skill effects' share of the VFX CPU budget, ms. */
export const VFX_SKILL_CPU_MS = 0.3;
/** `R-25.7` `VFX_SKILL_DRAW_CALLS_MAX`: the skill effects' draw calls. */
export const VFX_SKILL_DRAW_CALLS_MAX = 40;
/** `R-25.7` `VFX_REDUCED_FLASH_MULT`: the flash multiplier under reduced motion. */
export const VFX_REDUCED_FLASH_MULT = 0.3;

/** `R-25.7` `VFX_ATLAS_PX`: the sprite atlas, square, in pixels. */
export const VFX_ATLAS_PX = 512;
/** `R-25.10` `VFX_PARTS_MAX`: most parts one layer draws. */
export const VFX_PARTS_MAX = 8;
/** `R-25.10` `VFX_LAYERS_MAX`: most layers one phase draws. */
export const VFX_LAYERS_MAX = 4;
/** `R-25.10` `VFX_PRIM_INSTANCES_PER_EFFECT_MAX`: most parts one primitive holds per pooled effect. */
export const VFX_PRIM_INSTANCES_PER_EFFECT_MAX = 16;
/** `R-25.10` `VFX_PRIM_KINDS`: the primitive meshes, one draw call each. */
export const VFX_PRIM_KINDS = 14;

/** `R-24.13` `PICKUP_SPARKLE_S`, seconds: a collection sparkle's life. */
export const PICKUP_SPARKLE_S = 0.28;
/** `R-24.14` `LOOT_COLLECT_S`, seconds: a loot collection ring's life. */
export const LOOT_COLLECT_S = 0.4;
/** `R-28.9` `LEVEL_UP_BURST_S`, seconds: the ring-and-pillar's life. */
export const LEVEL_UP_BURST_S = 0.7;
/** `R-28.10` `DASH_CUE_S`, seconds: the dash streaks' life. */
export const DASH_CUE_S = 0.25;

/** R-25.2 colour tokens. */
export const VFX_COLOUR_TOKENS = [
  "physical",
  "fire",
  "water",
  "lightning",
  "earth",
  "poison",
  "shadow",
  "wind",
  "arcane",
] as const;
export type VfxColourToken = (typeof VFX_COLOUR_TOKENS)[number];

/** R-25.2: primary and accent colour of each token, sRGB hex, indexed like `VFX_COLOUR_TOKENS`. */
export const VFX_COLOURS: Readonly<Record<VfxColourToken, { primary: number; accent: number }>> = {
  physical: { primary: 0xd8dee6, accent: 0xfff3c4 },
  fire: { primary: 0xff6a1f, accent: 0xffd23f },
  water: { primary: 0x5fd3ff, accent: 0xe8fbff },
  lightning: { primary: 0xf5f06a, accent: 0x9fb8ff },
  earth: { primary: 0xa57a4a, accent: 0xd9c49a },
  poison: { primary: 0x7bd34a, accent: 0x3e7d2a },
  shadow: { primary: 0x8e5bff, accent: 0x2a1640 },
  wind: { primary: 0xbfffe8, accent: 0xffffff },
  arcane: { primary: 0xff7bea, accent: 0xffffff },
};

/** The four phases of a set (R-25.1). */
export const VFX_PHASES = ["cast", "travel", "impact", "linger"] as const;
export type VfxPhase = (typeof VFX_PHASES)[number];

/** Phase indices as the pool stores them, in `VFX_PHASES` order. */
export const PHASE_CAST = 0;
export const PHASE_TRAVEL = 1;
export const PHASE_IMPACT = 2;
export const PHASE_LINGER = 3;

/** `R-32.1` `FLIPBOOK_ATLAS_PX`: the flipbook atlas, square, in pixels. */
export const FLIPBOOK_ATLAS_PX = 2048;
/** `R-32.1` `FLIPBOOK_CELL_PX`: one flipbook frame's cell, in pixels. */
export const FLIPBOOK_CELL_PX = 256;
/** `R-32.1` `FLIPBOOK_PAD_PX`: the transparent gutter inside each cell, in pixels. */
export const FLIPBOOK_PAD_PX = 2;
/** `R-32.1` `FLIPBOOK_FRAMES_MAX`: the most frames one flipbook layer may play. */
export const FLIPBOOK_FRAMES_MAX = 15;
/** `R-32.1` `FLIPBOOK_FPS_MAX`: the fastest a flipbook layer may play, frames per second. */
export const FLIPBOOK_FPS_MAX = 63;

/** `R-32.4` `SOFT_FADE_M`: the height above the ground over which a glow or sprite fades in, metres. */
export const SOFT_FADE_M = 0.4;
/** `R-32.5` `MARK_LIVE_MAX`: live ground marks (their own pool, apart from the skill effects and the telegraph decals). */
export const MARK_LIVE_MAX = 24;
/** `R-32.5` `MARK_S`: how long a ground mark lasts, seconds. */
export const MARK_S = 2.5;

/**
 * `R-29.4` `FX_CORE_GAIN`: how far an effect's hot core exceeds 1 (the glow's centre, the flame's
 * hot core, a ribbon's centre line). The bodies of an effect are not scaled.
 */
export const FX_CORE_GAIN = 2.0;
/** `R-29.4` `FX_CORE_WHITE`: how far a flame's hot core is mixed toward white (a small hot core, not a pale body). */
export const FX_CORE_WHITE = 0.2;

/**
 * The share of the screen height one effect part may span before it fades (a presentation choice,
 * no rule ID): a part spanning more than this, in units of half the screen height, loses opacity
 * up to `1.6×` this value, so no effect covers the view.
 */
export const VFX_COVERAGE_CAP = 0.9;
