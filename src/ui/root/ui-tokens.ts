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
};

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
    "--hz-outline:-1px -1px 0 var(--hz-cream),1px -1px 0 var(--hz-cream),-1px 1px 0 var(--hz-cream),1px 1px 0 var(--hz-cream)",
  );
  return `${declarations.join(";")}`;
}
