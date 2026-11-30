/**
 * `ui/root/ui-tokens` — the run UI's custom properties, generated from the palette
 * (`09` §10.8). The palette module is the only place a hex colour appears in code, so the UI
 * names palette tokens here and the stylesheet reads the resulting `--hz-*` properties; a
 * colour that has no token is a mix of tokens, never a literal.
 */

import { PALETTE_HEX, type PaletteToken } from "@/render/models";

/** The UI's local name for each palette token it draws with. */
export const UI_COLOR_TOKENS: Readonly<Record<string, PaletteToken>> = {
  ink: "ink",
  cream: "flower_white",
  hp: "flower_pink",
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
  // UI v3 §3.1 — the element colours, for status icon tiles (and only behind an icon, never text).
  "el-fire": "fire",
  "el-water": "water",
  "el-lightning": "lightning",
  "el-shadow": "shadow",
};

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
export const HUB_TOPBAR_HEIGHT_PX = 50;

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
 * The type sizes, each as `--hz-fs-<px>`: Silkscreen labels at 11, 13, 16, 22, 32 and 56;
 * Pixelify Sans body at 14, 16 and 20. Effect text is never below 16.
 */
export const UI_TYPE_SIZES: readonly number[] = [11, 13, 14, 16, 20, 22, 32, 56];

/**
 * The font stacks. The faces are self-hosted under `public/fonts/` and declared by the kit's
 * `FONT_FACE_CSS`. Cubic 11 follows each Latin face so CJK glyphs resolve to it; the
 * `:lang(zh-Hant)` rule of the kit stylesheet puts it first for body text.
 */
export const UI_FONT_STACKS = {
  label: '"Silkscreen","Cubic 11",ui-monospace,monospace',
  body: '"Pixelify Sans","Cubic 11",system-ui,sans-serif',
  flavour: '"Lora","Cubic 11",Georgia,serif',
  cjk: '"Cubic 11","Pixelify Sans",system-ui,sans-serif',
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
    "--hz-ink-soft:color-mix(in srgb,var(--hz-ink) 72%,var(--hz-cream))",
    "--hz-gold-pale:color-mix(in srgb,var(--hz-gold) 60%,var(--hz-cream))",
    "--hz-hover:color-mix(in srgb,var(--hz-accent) 14%,var(--hz-cream))",
    "--hz-white:color-mix(in srgb,var(--hz-cream) 40%,white)",
    `--hz-panel:${rgba("flower_white", 0.94)}`,
    `--hz-scrim:${rgba("ink", 0.55)}`,
    `--hz-track:${rgba("ink", 0.18)}`,
    "--hz-edge:var(--hz-ink)",
    "--hz-essence:var(--hz-accent)",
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
    `--hz-font-label:${UI_FONT_STACKS.label}`,
    `--hz-font-body:${UI_FONT_STACKS.body}`,
    `--hz-font-flavour:${UI_FONT_STACKS.flavour}`,
    `--hz-font-cjk-body:${UI_FONT_STACKS.cjk}`,
    "--hz-label-case:uppercase",
    "--hz-label-tracking:.12em",
  );
  return `${declarations.join(";")}`;
}
