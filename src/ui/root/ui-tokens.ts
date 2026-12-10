/**
 * `ui/root/ui-tokens` — the run UI's custom properties, generated from the palette
 * (`09` §10.8). The palette module is the only place a hex colour appears in code, so the UI
 * names palette tokens here and the stylesheet reads the resulting `--hz-*` properties; a
 * colour that has no token is a mix of tokens, never a literal.
 */

import { PALETTE_HEX, type PaletteToken } from "@/render/models";

/**
 * The UI's local name for each palette token it draws with. The HORDEN design system's colour
 * names map onto these (`09` §10.8): its `on-dark` is `cream`, `parchment` is `warm`,
 * `green-light`/`green`/`green-dark` are `meadow`/`go`/`meadow-edge` and `essence` is
 * `accent`; every other design name is the same name here.
 */
export const UI_COLOR_TOKENS: Readonly<Record<string, PaletteToken>> = {
  ink: "ink",
  "ink-soft": "ink_soft",
  "ink-faint": "ink_faint",
  cream: "flower_white",
  // The dusk sky and ridges of the camp stage diorama (design system, world).
  "sky-top": "sky_top",
  "sky-mid": "sky_mid",
  "sky-horizon": "sky_horizon",
  ridge: "ridge",
  "on-dark-soft": "on_dark_soft",
  // The navy wells (design system `navy-900/700/500`): slots, the HP frame, keycaps and unlit pips.
  "navy-900": "ink",
  "navy-700": "ridge",
  "navy-500": "sky_mid",
  hp: "hp_red",
  "hp-light": "hp_light",
  "hp-deep": "cinder_mid",
  focus: "focus_green",
  "gold-light": "gold.large",
  "gold-deep": "gold.small",
  earth: "earth",
  shield: "aqua_body",
  xp: "orb_xp",
  gold: "flower_gold",
  accent: "aqua_fin",
  warm: "ember_cream",
  sand: "path_sand",
  bark: "bark",
  go: "grass_mid",
  boss: "boss_main",
  danger: "warning",
  ember: "ember_body",
  ground: "sun_warm",
  meadow: "grass_light",
  "meadow-edge": "grass_dark",
  // R-24.7 — the gold currency and the four gear rarities, under the rule's token names.
  coin: "gold.medium",
  "rarity-common": "drop.common",
  "rarity-rare": "drop.rare",
  "rarity-epic": "drop.epic",
  "rarity-ultimate": "drop.ultimate",
  // Design system: the hero palettes (`hero-<class>-*`), for the roster card frames and the hero models.
  "hero-mage-robe": "hero_mage_robe",
  "hero-mage-tunic": "hero_mage_tunic",
  "hero-mage-trim": "hero_mage_trim",
  "hero-mage-fabric": "hero_mage_fabric",
  "hero-mage-hood": "hero_mage_hood",
  "hero-warrior-tabard": "hero_warrior_tabard",
  "hero-warrior-trim": "hero_warrior_trim",
  "hero-warrior-plate": "hero_warrior_plate",
  "hero-warrior-skin": "hero_warrior_skin",
  "hero-warrior-steel": "hero_warrior_steel",
  "hero-archer-cloak": "hero_archer_cloak",
  "hero-archer-leather": "hero_archer_leather",
  "hero-archer-copper": "hero_archer_copper",
  "hero-archer-hair": "hero_archer_hair",
  "hero-archer-slate": "hero_archer_slate",
  // UI v3 §3.1 — the element colours, for status icon tiles (and only behind an icon, never text).
  "el-fire": "fire",
  "el-water": "water",
  "el-lightning": "lightning",
  "el-shadow": "shadow",
  "el-earth": "earth",
};

/** The corner radii, as `--hz-radius-<name>` (design system, radius). */
export const UI_RADII: Readonly<Record<string, number>> = {
  xs: 2,
  sm: 4,
  md: 6,
  lg: 10,
  round: 999,
};

/** The skill slot's outer size in CSS px, as `--hz-slot`; never below the 44px hit target. */
export const UI_SLOT_PX = 56;

/** The minimap's diameter in CSS px, its gold rim included, as `--hz-minimap`. */
export const UI_MINIMAP_PX = 136;

/**
 * The spacing steps of the v2 interface, on a 4px base, as `--hz-space-1` … `--hz-space-7`
 * (`docs/design/ui-v2` foundations, space).
 */
export const UI_SPACE: readonly number[] = [4, 8, 12, 16, 24, 32, 48];

/** The HUD's safe margin at 1× UI scale, as `--hz-safe`. */
export const UI_SAFE_MARGIN_PX = 24;

/**
 * The hub's top bar height in CSS px, its bottom border included (`.hz-topbar` in the hub
 * stylesheet). The app's notices strip starts below it, so a standing notice never covers the
 * tabs (`08` §13, D-602). A presentation tunable, not a rulebook value.
 */
export const HUB_TOPBAR_HEIGHT_PX = 52;

/** `R-1.22` `VIEWPORT_FLOOR_W_PX`, CSS px: a window narrower than this refuses a guarded run start (`08` §13). */
export const VIEWPORT_FLOOR_W_PX = 960;
/** `R-1.22` `VIEWPORT_FLOOR_H_PX`, CSS px: a window shorter than this refuses a guarded run start (`08` §13). */
export const VIEWPORT_FLOOR_H_PX = 540;

/** A window size in CSS px, as the run-start floor reads it (`R-1.22`). */
export interface ViewportSize {
  readonly width: number;
  readonly height: number;
}

/**
 * `R-1.22`: whether a guarded run start is refused at `viewport`: strictly below the floor
 * width or strictly below the floor height refuses; at or above both, the run starts.
 */
export function refusesRunStart(viewport: ViewportSize): boolean {
  return viewport.width < VIEWPORT_FLOOR_W_PX || viewport.height < VIEWPORT_FLOOR_H_PX;
}

/**
 * The type sizes, each as `--hz-fs-<px>`. The design system's scale is 12 (caption, HUD
 * small, keycap), 14 (label, body, HUD label), 16 (tab, HUD title), 18 (heading), 20 (HUD
 * value, fantasy title), 24 (call to action) and 26 (wordmark); 11, 13, 22, 32 and 56 serve
 * the screens drawn before it. Effect text is never below 16.
 */
export const UI_TYPE_SIZES: readonly number[] = [11, 12, 13, 14, 16, 18, 20, 22, 24, 26, 32, 56];

/**
 * The font stacks. The faces are self-hosted under `public/fonts/` and declared by the kit's
 * `FONT_FACE_CSS`. Noto Sans TC sets every interface word in both locales; Cubic 11 catches a
 * character the subset lacks. Cinzel is Latin only (the wordmark and fantasy titles), and
 * Pixelify Sans draws the keycaps.
 */
export const UI_FONT_STACKS = {
  ui: '"Noto Sans TC","Cubic 11",system-ui,sans-serif',
  display: '"Cinzel","Noto Sans TC",Georgia,serif',
  key: '"Pixelify Sans","Cubic 11",ui-monospace,monospace',
} as const;

/** `#rrggbb` as `r,g,b`, for an `rgba()` with an alpha. */
function rgbTriplet(hex: string): string {
  const value = Number.parseInt(hex.slice(1), 16);
  return `${(value >> 16) & 0xff},${(value >> 8) & 0xff},${value & 0xff}`;
}

/** An `rgba()` of a palette token. */
function rgba(token: PaletteToken, alpha: number): string {
  return `rgba(${rgbTriplet(PALETTE_HEX[token])},${alpha})`;
}

/** White at `alpha`: the top-edge highlight of a bevel (no palette token is pure white). */
function sheen(alpha: number): string {
  return `color-mix(in srgb,white ${alpha * 100}%,transparent)`;
}

/** Black at `alpha`: the bottom lip of a bevel on the dark HUD glass. */
function shade(alpha: number): string {
  return `color-mix(in srgb,black ${alpha * 100}%,transparent)`;
}

/**
 * The custom properties of the `.hz-root` rule, as `--name:value;` declarations. Direct
 * tokens come from {@link UI_COLOR_TOKENS}; the rest are mixes or alpha variants of them.
 */
export function buildUiCustomProperties(): string {
  const declarations: string[] = [];
  for (const [name, token] of Object.entries(UI_COLOR_TOKENS)) {
    declarations.push(`--hz-${name}:${PALETTE_HEX[token]}`);
  }
  declarations.push(
    "--hz-gold-pale:color-mix(in srgb,var(--hz-gold) 60%,var(--hz-cream))",
    "--hz-hover:color-mix(in srgb,var(--hz-accent) 14%,var(--hz-cream))",
    "--hz-white:color-mix(in srgb,var(--hz-cream) 40%,white)",
    `--hz-panel:${rgba("flower_white", 0.94)}`,
    `--hz-scrim:${rgba("ink", 0.55)}`,
    `--hz-track:${rgba("ink", 0.18)}`,
    "--hz-edge:var(--hz-ink)",
    "--hz-essence:var(--hz-accent)",
    "--hz-hud-card:var(--hz-cream)",
    `--hz-shadow-panel:0 2px 0 ${rgba("ink", 0.35)},0 6px 14px ${rgba("ink", 0.22)}`,
    `--hz-bevel-raised:inset 0 1px 0 ${sheen(0.7)},inset 0 -2px 0 ${rgba("ink", 0.18)}`,
    "--hz-bevel-gold:inset 0 2px 0 var(--hz-gold-light),inset 0 -3px 0 var(--hz-bark)",
    `--hz-bevel-sunken:inset 0 2px 3px ${rgba("ink", 0.28)}`,
    `--hz-bevel-dark:inset 0 1px 0 ${sheen(0.14)},inset 0 -2px 0 ${shade(0.35)}`,
    `--hz-glow-gold:0 0 0 2px var(--hz-gold),0 0 12px ${rgba("flower_gold", 0.75)}`,
    `--hz-glow-green:0 0 0 3px var(--hz-meadow),0 0 10px ${rgba("grass_mid", 0.6)}`,
    `--hz-glow-hp:0 0 0 2px var(--hz-hp),0 0 12px ${rgba("hp_red", 0.6)}`,
    `--hz-sheen:${sheen(0.45)}`,
    ...Object.entries(UI_RADII).map(([name, px]) => `--hz-radius-${name}:${px}px`),
    "--hz-line-1:1px",
    "--hz-line-2:2px",
    `--hz-slot:${UI_SLOT_PX}px`,
    `--hz-minimap:${UI_MINIMAP_PX}px`,
    "--hz-ink-outline:-2px -2px 0 var(--hz-ink),2px -2px 0 var(--hz-ink),-2px 2px 0 var(--hz-ink),2px 2px 0 var(--hz-ink)",
    "--hz-outline:-1px -1px 0 var(--hz-cream),1px -1px 0 var(--hz-cream),-1px 1px 0 var(--hz-cream),1px 1px 0 var(--hz-cream)",
    "--hz-bar:color-mix(in srgb,var(--hz-bark) 55%,var(--hz-sand))",
    `--hz-shadow:4px 4px 0 ${rgba("ink", 0.25)}`,
    `--hz-shadow-scrim:4px 4px 0 ${rgba("ink", 0.35)}`,
    `--hz-well-inset:inset 0 3px 0 ${rgba("ink", 0.12)}`,
    `--hz-lip:inset 0 -4px 0 ${rgba("ink", 0.18)}`,
    `--hz-lip-soft:inset 0 -4px 0 ${rgba("ink", 0.12)}`,
    ...UI_SPACE.map((px, i) => `--hz-space-${i + 1}:${px}px`),
    `--hz-safe:${UI_SAFE_MARGIN_PX}px`,
    ...UI_TYPE_SIZES.map((px) => `--hz-fs-${px}:${px}px`),
    `--hz-font-ui:${UI_FONT_STACKS.ui}`,
    `--hz-font-display:${UI_FONT_STACKS.display}`,
    `--hz-font-key:${UI_FONT_STACKS.key}`,
  );
  return `${declarations.join(";")}`;
}
