/**
 * `render/world/config` — the numbers and tables the static world reads. L4, headless.
 *
 * Rulebook values are imported from their content declaration sites, never re-declared
 * (`AGENTS.md` §1). Values no document fixes are presentation choices, labelled at the field.
 */

import { PORTAL_ACTIVATION_RADIUS_M } from "@/content/hazards";
import type { RegionKey } from "@/content/maps/verdant_wilds";
import type { PaletteToken } from "@/render/models";

/** A region's three ground tokens, dark to light (`09` §10.8, §10.9). */
export interface GroundTokens {
  readonly dark: PaletteToken;
  readonly mid: PaletteToken;
  readonly light: PaletteToken;
}

/** The look of one region's static geometry: a keyed table, the registry of `AGENTS.md` §3. */
export interface RegionLook {
  readonly ground: GroundTokens;
  /** The top face of a platform. */
  readonly platformTop: PaletteToken;
  /** The side faces of a platform or a ramp. */
  readonly platformSide: PaletteToken;
  /** The top face of a ramp. */
  readonly rampTop: PaletteToken;
  /** An obstacle's faces. */
  readonly obstacle: PaletteToken;
  /** The boundary walls' faces. */
  readonly wall: PaletteToken;
}

/** Region 1 `grass_*`, region 2 `grove_*`, region 3 `sanctum_*` (`09` §10.9). */
export const REGION_LOOKS: Readonly<Record<RegionKey, RegionLook>> = {
  region_verdant_outer: {
    ground: { dark: "grass_dark", mid: "grass_mid", light: "grass_light" },
    platformTop: "grass_light",
    platformSide: "grass_dark",
    rampTop: "path_sand",
    obstacle: "stone",
    wall: "ridge",
  },
  region_verdant_deep: {
    ground: { dark: "grove_dark", mid: "grove_mid", light: "grove_light" },
    platformTop: "grove_light",
    platformSide: "grove_dark",
    rampTop: "path_sand",
    obstacle: "stone",
    wall: "ridge",
  },
  region_rootheart_sanctum: {
    ground: { dark: "sanctum_dark", mid: "sanctum_mid", light: "sanctum_light" },
    platformTop: "sanctum_light",
    platformSide: "sanctum_dark",
    rampTop: "path_sand",
    obstacle: "stone",
    wall: "ridge",
  }, // Ashen Highlands (`07b` §6): ash, basalt, cinder.
  region_ashen_foothills: {
    ground: { dark: "ash_dark", mid: "ash_mid", light: "ash_light" },
    platformTop: "ash_light",
    platformSide: "ash_dark",
    rampTop: "path_sand",
    obstacle: "stone",
    wall: "ridge",
  },
  region_ashen_caldera: {
    ground: { dark: "basalt_dark", mid: "basalt_mid", light: "basalt_light" },
    platformTop: "basalt_light",
    platformSide: "basalt_dark",
    rampTop: "path_sand",
    obstacle: "stone",
    wall: "ridge",
  },
  region_cinder_throne: {
    ground: { dark: "cinder_dark", mid: "cinder_mid", light: "cinder_light" },
    platformTop: "cinder_light",
    platformSide: "cinder_dark",
    rampTop: "path_sand",
    obstacle: "stone",
    wall: "ridge",
  },
};

/** The ground's patch thresholds on the noise value: below the first is dark, below the second mid. */
export const FLOOR_PATCH_THRESHOLDS = [0.38, 0.68] as const;

/**
 * Presentation choices (no rule IDs) for the telegraph and hazard decals (`09` §8.2, `13` §7.3).
 */
export const DECAL_CONFIG = {
  /** A telegraph fill's opacity: bounded, never covers the scene (`13` §7.3). */
  telegraphFillOpacity: 0.45,
  /** A telegraph outline ring's opacity. */
  telegraphRingOpacity: 0.9,
  /** Width of a telegraph outline as a fraction of its radius. */
  ringWidthFraction: 0.08,
  /** Hazard decal opacity range, swept by the pulse. */
  hazardOpacityMin: 0.35,
  hazardOpacityMax: 0.6,
  /** Lift above the surface a decal sits at, metres, to avoid depth fighting. */
  liftM: 0.05,
  /** Radial segments of a circular decal. */
  segments: 48,
} as const;

/** Floats per packed telegraph row: `[x, z, radius, startTick, endTick]` (`09` §8.1). */
export const TELEGRAPH_ROW_FLOATS = 5;

/** The portal's activation radius, metres (`R-1.9`); the ring's radius. */
export const PORTAL_RING_RADIUS_M = PORTAL_ACTIVATION_RADIUS_M;

/** Presentation choice (no rule ID): the portal model's spin, radians per tick. */
export const PORTAL_SPIN_RAD_PER_TICK = 0.02;

/** The portal's sky beam: a soft additive shaft, readable from afar without hiding the horde. */
export const PORTAL_BEAM_CONFIG = {
  heightM: 60,
  baseRadiusM: 0.9,
  topRadiusM: 0.45,
  segments: 12,
  opacity: 0.3,
} as const;
