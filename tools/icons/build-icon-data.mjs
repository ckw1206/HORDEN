#!/usr/bin/env node
/**
 * Regenerate `src/ui/root/kit/icons/icon-data.ts` from two open-source icon sets (UI v3 §4.2):
 *
 * - game-icons.net (CC BY 3.0) for every content `iconId` and the status kinds, read from the
 *   `@iconify-json/game-icons` package's `icons.json`;
 * - Pixelarticons (MIT) for the interface glyphs, read from the `pixelarticons` package's `svg/`.
 *
 * Neither package is a dependency of the game: fetch them once with `npm pack`, unpack, and
 * point this script at them. The output is plain path data, so nothing ships but SVG paths.
 *
 *   npm pack @iconify-json/game-icons@1.2.4 pixelarticons@2.4.2
 *   tar xzf iconify-json-game-icons-1.2.4.tgz -C /tmp/gi && tar xzf pixelarticons-2.4.2.tgz -C /tmp/px
 *   node tools/icons/build-icon-data.mjs /tmp/gi/package/icons.json /tmp/px/package/svg
 *
 * The maps below are the only place an icon is chosen; change a row and rerun.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** Content `iconId` (and `status_<kind>`) → game-icons.net icon name. */
const GAME_ICONS = {
  // abilities (`AbilityDef.iconId`)
  ico_bramble_sweep: "vine-whip",
  ico_bulwark_tide: "shield-reflect",
  ico_cinder_bolt: "fireball",
  ico_cleave: "axe-swing",
  ico_cleaving_wave: "wave-strike",
  ico_creeping_blight: "poison-cloud",
  ico_deep_current: "big-wave",
  ico_ember_arrow: "flaming-arrow",
  ico_ember_mote: "spark-spirit",
  ico_flame_nova: "fire-ring",
  ico_frost_shard: "ice-spear",
  ico_glacial_bloom: "crystal-growth",
  ico_inferno_maelstrom: "flame-spin",
  ico_pyre_cataclysm: "meteor-impact",
  ico_quickening_gale: "whirlwind",
  ico_rime_arrow: "frozen-arrow",
  ico_root_network: "tree-roots",
  ico_skyfall_volley: "arrow-cluster",
  ico_stone_eruption: "earth-spit",
  ico_storm_arrow: "lightning-bow",
  ico_sundering_arc: "crescent-blade",
  ico_swiftshot: "arrow-flights",
  ico_thornline_eruption: "thorn-helix",
  ico_thornstorm_flurry: "thorned-arrow",
  ico_tide_lance: "water-bolt",
  ico_umbral_darts: "thrown-daggers",
  ico_umbral_tempest: "shadow-grasp",
  ico_venom_arrow: "barbed-arrow",
  ico_verdant_maw: "carnivorous-plant",
  ico_voltaic_arc: "chain-lightning",
  ico_wheeling_blade: "spinning-blades",
  // evolutions, attributes, passives and specials (`UpgradeDef.iconId`, `EvolutionDef.iconId`)
  ico_inferno: "flame-spin",
  ico_attr_area: "expanded-rays",
  ico_attr_crit: "bullseye",
  ico_attr_damage: "biceps",
  ico_attr_max_health: "heart-plus",
  ico_attr_move_speed: "running-shoe",
  ico_broodroot: "plant-roots",
  ico_flame_core: "fire-gem",
  ico_heal: "health-potion",
  ico_keen_edge: "sharp-axe",
  ico_stone_skin: "stone-block",
  ico_swift_stride: "boot-stomp",
  ico_windstep: "wind-slap",
  // permanent upgrades (`MetaUpgradeDef.iconId`)
  ico_meta_agility: "sprint",
  ico_meta_power: "fist",
  ico_meta_precision: "on-target",
  ico_meta_recovery: "heart-bottle",
  ico_meta_vitality: "heart-beats",
  // round events (`presentation.iconId`)
  icon_blessing: "angel-wings",
  icon_imp: "imp",
  icon_star: "star-formation",
  icon_surge: "upgrade",
  // status kinds (H13 chips), keyed `status_<StatusKind>`
  status_Burn: "flame",
  status_Slow: "snowflake-1",
  status_Shock: "lightning-tree",
  status_Poison: "poison-bottle",
  status_Freeze: "frozen-block",
  status_Vulnerability: "cracked-shield",
  // gear slots (loot toasts, Armory), keyed `gear_<slot>`
  gear_weapon: "crossed-swords",
  gear_hat: "pointy-hat",
  gear_top: "leather-armor",
  gear_robe: "robe",
  gear_pants: "trousers",
  gear_gloves: "gloves",
  gear_earring: "drop-earrings",
  gear_necklace: "gem-pendant",
};

/** Interface glyph name → Pixelarticons file stem (24px grid). */
const GLYPHS = {
  heart: "heart",
  shield: "shield",
  clock: "clock",
  coins: "coins",
  essence: "diamond-gem",
  skull: "skull",
  mapPin: "map-pin",
  lock: "lock",
  pause: "pause",
  play: "play",
  settings: "settings-cog",
  trophy: "trophy",
  backpack: "backpack",
  chart: "chart-bar-big",
};

const [giPath, pxDir] = process.argv.slice(2);
if (giPath === undefined || pxDir === undefined) {
  console.error("usage: build-icon-data.mjs <game-icons icons.json> <pixelarticons svg dir>");
  process.exit(2);
}

/** Every `d="…"` of an SVG fragment, joined into one path (all are filled with currentColor). */
function pathData(svg, source) {
  const ds = [...svg.matchAll(/\sd="([^"]+)"/g)].map((m) => m[1]);
  if (ds.length === 0) throw new Error(`no path data in ${source}`);
  if (/<(circle|rect|ellipse|polygon|g)\b/.test(svg)) throw new Error(`non-path shape in ${source}`);
  return ds.join(" ");
}

const gi = JSON.parse(readFileSync(giPath, "utf8"));
const gameEntries = Object.entries(GAME_ICONS).map(([id, name]) => {
  const icon = gi.icons[name];
  if (icon === undefined) throw new Error(`game-icons has no "${name}" (for ${id})`);
  return [id, name, pathData(icon.body, name)];
});
const glyphEntries = Object.entries(GLYPHS).map(([id, stem]) => [
  id,
  stem,
  pathData(readFileSync(join(pxDir, `${stem}.svg`), "utf8"), stem),
]);

const out = `/**
 * \`ui/root/kit/icons/icon-data\` — GENERATED by \`tools/icons/build-icon-data.mjs\`; do not edit.
 *
 * Game icons: game-icons.net, by Lorc, Delapouite and contributors, CC BY 3.0
 * (https://creativecommons.org/licenses/by/3.0/), via @iconify-json/game-icons 1.2.4.
 * Glyphs: Pixelarticons free set by Gerrit Halfmann, MIT, version 2.4.2.
 * Notices: \`src/ui/root/kit/icons/NOTICE.md\`. UI v3 §4.2.
 */

/** One icon: its 512-unit game-icons path, filled with \`currentColor\`. */
export const GAME_ICON_PATHS: Readonly<Record<string, string>> = {
${gameEntries.map(([id, name, d]) => `  // ${name}\n  ${id}: ${JSON.stringify(d)},`).join("\n")}
};

/** The interface glyphs, each a 24-unit Pixelarticons path filled with \`currentColor\`. */
export const GLYPH_PATHS = {
${glyphEntries.map(([id, stem, d]) => `  // ${stem}\n  ${id}: ${JSON.stringify(d)},`).join("\n")}
} as const;

/** A glyph's name. */
export type GlyphName = keyof typeof GLYPH_PATHS;
`;
const target = new URL("../../src/ui/root/kit/icons/icon-data.ts", import.meta.url);
writeFileSync(target, out);
console.log(`wrote ${gameEntries.length} game icons and ${glyphEntries.length} glyphs`);
