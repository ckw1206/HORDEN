/**
 * `render/models/palette` — the colour-token table (`09` §10.8). L4, headless.
 *
 * This table is the only place a hex colour appears in code. A recipe, the sky, the
 * ground and the lights name a {@link PaletteToken}; they never carry a hex of their
 * own. The type of the table makes a token without a colour a compile error.
 *
 * Hexes are sRGB. {@link PALETTE_LINEAR} holds the same colours in linear light, which is
 * the working space three.js shades in, so a vertex colour written from it draws as the
 * hex does.
 */

import type { PaletteToken } from "./types";

/** Each token's sRGB hex (`09` §10.8). */
export const PALETTE_HEX: Readonly<Record<PaletteToken, string>> = {
  ink: "#14122b",
  sky_top: "#2f3d7a",
  sky_mid: "#6f78b8",
  sky_horizon: "#f1d8b6",
  ridge: "#2c3a5e",
  rim: "#b4aee8",
  sun_warm: "#fff1cf",
  grass_light: "#a6d67d",
  grass_mid: "#7abf6c",
  grass_dark: "#4d9358",
  grove_light: "#8bcaa3",
  grove_mid: "#4f9e82",
  grove_dark: "#316c63",
  sanctum_light: "#cbc0e8",
  sanctum_mid: "#9588c4",
  sanctum_dark: "#615692",
  ash_light: "#dbcec2",
  ash_mid: "#aea096",
  ash_dark: "#7a6d67",
  basalt_light: "#848c9e",
  basalt_mid: "#5a6175",
  basalt_dark: "#3b4052",
  cinder_light: "#cd7f6d",
  cinder_mid: "#995149",
  cinder_dark: "#573133",
  path_sand: "#e3d5b4",
  flower_pink: "#ff8fc2",
  hero_mage_robe: "#5d5ecd",
  hero_mage_tunic: "#39b09b",
  hero_mage_trim: "#fcd792",
  hero_mage_fabric: "#f5d8ea",
  hero_mage_hood: "#8046b4",
  hero_warrior_tabard: "#2d69d5",
  hero_warrior_trim: "#fbd57e",
  hero_warrior_plate: "#f5eae0",
  hero_warrior_skin: "#fcdfd2",
  hero_warrior_steel: "#494864",
  hero_archer_cloak: "#4c9b72",
  hero_archer_leather: "#5f5d47",
  hero_archer_copper: "#cf8158",
  hero_archer_hair: "#fad7aa",
  hero_archer_slate: "#3b4b59",
  flower_gold: "#ffd45e",
  flower_white: "#fff6ee",
  bark: "#a9783f",
  leaf_light: "#7fe07a",
  leaf_dark: "#43b05b",
  stone: "#b8b2c7",
  ember_body: "#ff9d63",
  ember_flame: "#ffd36e",
  ember_cream: "#fff0d6",
  aqua_body: "#63c9ff",
  aqua_fin: "#a58bff",
  aqua_pale: "#d2f4ff",
  thorn_body: "#8fd36e",
  thorn_shell: "#c99a5b",
  thorn_belly: "#f3e6b8",
  demon_imp: "#b878e0",
  demon_fast: "#f08ac0",
  demon_tank: "#7d74d6",
  demon_ranged: "#6fd1c0",
  demon_blast: "#9a7ae8",
  demon_horn: "#f7efe0",
  demon_glow: "#fff3a0",
  demon_dark: "#5b4390",
  demon_pale: "#e6d2f2",
  demon_fast_dark: "#a94a82",
  demon_ranged_dark: "#3b8a82",
  demon_gold_dark: "#b8892c",
  demon_storm: "#5b82d6",
  elite_gold: "#ffd45e",
  boss_main: "#6a52c2",
  boss_dark: "#3a2d78",
  boss_glow: "#ffe27a",
  boss_bark: "#8a5f3a",
  boss_moss: "#6aa84a",
  boss_heart: "#ff6fb4",
  tint_imp_gold: "#ffcf4d",
  orb_xp: "#59e0ff",
  orb_heal: "#7dffb0",
  // R-24.7 — the loot pickup colours, under the rule's own token names.
  "drop.common": "#e8e4da",
  "drop.rare": "#4da3ff",
  "drop.epic": "#b45cff",
  "drop.ultimate": "#ffb21e",
  "drop.shard": "#3fd6c4",
  "drop.core": "#e05bb5",
  "gold.small": "#e0a040",
  "gold.medium": "#ffc83d",
  "gold.large": "#ffe680",
  fire: "#ff9040",
  water: "#4fb9ff",
  lightning: "#ffe84d",
  earth: "#d1ac60",
  shadow: "#a070ff",
  physical: "#f6f2ea",
  warning: "#ff4a2e",
  // The interface chrome (`09` §10.8): the health red, the dark plum of the HUD glass, the soft
  // inks and the keyboard-focus green. UI only: a model never uses them.
  hp_red: "#e23a4a",
  hp_light: "#ff7a80",
  plum_900: "#1f1730",
  plum_700: "#3d3058",
  plum_500: "#6a5a8c",
  ink_soft: "#5c5270",
  ink_faint: "#8a7f99",
  on_dark_soft: "#cfc6e0",
  focus_green: "#2e8a42",
  // The status sprites (`R-30.7`, `R-30.8`). Effects only: a model never uses them.
  status_burn: "#ff7a2a",
  status_slow: "#dbe8ff",
  status_shock: "#f5f06a",
  status_poison: "#7bd34a",
  status_freeze: "#b8ecff",
  status_vulnerability: "#d35bff",
  status_stun: "#cfd4ff",
};

/** One sRGB channel to linear light (IEC 61966-2-1). */
export function srgbToLinear(channel: number): number {
  if (channel <= 0.04045) return channel / 12.92;
  return Math.pow((channel + 0.055) / 1.055, 2.4);
}

/** A colour as three linear-light floats, `0..1`. */
export type LinearRgb = readonly [number, number, number];

/** Parse `#rrggbb` into linear light. */
function hexToLinear(hex: string): LinearRgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return [
    srgbToLinear(((value >> 16) & 0xff) / 255),
    srgbToLinear(((value >> 8) & 0xff) / 255),
    srgbToLinear((value & 0xff) / 255),
  ];
}

/** Every token, in table order. */
export const PALETTE_TOKENS: readonly PaletteToken[] = Object.keys(PALETTE_HEX) as PaletteToken[];

/** Each token in linear light, built once at load. */
export const PALETTE_LINEAR: Readonly<Record<PaletteToken, LinearRgb>> = (() => {
  const out = {} as Record<PaletteToken, LinearRgb>;
  for (let i = 0; i < PALETTE_TOKENS.length; i += 1) {
    const token = PALETTE_TOKENS[i]!;
    out[token] = hexToLinear(PALETTE_HEX[token]);
  }
  return out;
})();
