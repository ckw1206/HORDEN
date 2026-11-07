/**
 * `ui/hub/collection/chip-palette` — the palette tokens of a creature's 2D silhouette chip
 * (`08` §3.2, §4.2). `CharacterDef.modelId` keys the colours; the stylesheet gets them as
 * `--hz-chip-*` properties built from the palette module, so no colour literal lives here.
 */

import { PALETTE_HEX, type PaletteToken } from "@/render/models";

interface ChipTokens {
  readonly body: PaletteToken;
  readonly accent: PaletteToken;
  readonly pale: PaletteToken;
}

const CHIP_TOKENS: Readonly<Record<string, ChipTokens>> = {
  creature_emberling: { body: "ember_body", accent: "ember_flame", pale: "ember_cream" },
  creature_aquafin: { body: "aqua_body", accent: "aqua_fin", pale: "aqua_pale" },
  creature_thornback: { body: "thorn_body", accent: "thorn_shell", pale: "thorn_belly" },
};

/** The chip tokens of a model id; an unknown id throws so a missing palette is loud. */
export function chipTokens(modelId: string): ChipTokens {
  const tokens = CHIP_TOKENS[modelId];
  if (tokens === undefined) throw new Error(`collection: no chip palette for "${modelId}"`);
  return tokens;
}

/** One `.hz-silhouette-<modelId>` rule per palette entry, as CSS text. */
export function buildChipCss(): string {
  return Object.entries(CHIP_TOKENS)
    .map(
      ([modelId, t]) =>
        `.hz-silhouette-${modelId}{--hz-chip-body:${PALETTE_HEX[t.body]};--hz-chip-accent:${PALETTE_HEX[t.accent]};--hz-chip-pale:${PALETTE_HEX[t.pale]}}`,
    )
    .join("\n");
}
