/**
 * `ui/root/kit/icons/game-icon` — the icon components of UI v3 §4.2, replacing the UI v2 §3.3
 * monogram stand-in.
 *
 * - {@link GameIcon} draws a content `iconId` (an ability, upgrade, evolution, permanent
 *   upgrade, round event, status kind or gear slot) from the game-icons.net set. An `iconId`
 *   with no drawn icon falls back to the two-letter {@link monogram} of the given name, so a
 *   content gap stays visible instead of turning blank (`AGENTS.md` §5).
 * - {@link Glyph} draws one of the fixed interface glyphs from the Pixelarticons set.
 *
 * Both are inline SVG filled with `currentColor` (a content icon also carries the ink outline): the colour is the surrounding text colour, so
 * the stylesheet still names only `--hz-*` tokens. Decorative by default (`aria-hidden`); pass
 * `label` when the icon is the only thing that carries the meaning.
 */

import { monogram } from "../monogram";
import { GAME_ICON_PATHS, GLYPH_PATHS, type GlyphName } from "./icon-data";

/** Whether `iconId` has a drawn icon. */
export function hasGameIcon(iconId: string): boolean {
  return Object.prototype.hasOwnProperty.call(GAME_ICON_PATHS, iconId);
}

/** The first of `ids` with a drawn icon, or `null`; lets a view prefer one record's icon over another's. */
export function firstDrawnIcon(...ids: readonly (string | null | undefined)[]): string | null {
  for (const id of ids) {
    if (id !== null && id !== undefined && hasGameIcon(id)) return id;
  }
  return null;
}

/**
 * The ink outline of a content icon, in viewBox units: painted behind the fill (`paint-order`),
 * so half of it shows outside the shape, in the one shared ink of the world's outlines.
 */
const ICON_OUTLINE_UNITS = 28;

export interface GameIconProps {
  /** The content `iconId`; `null` when the record names none. */
  readonly iconId: string | null;
  /** The display name, used for the monogram fallback. */
  readonly name: string;
  /** Rendered size in CSS px; the stylesheet may override it through the `.hz-icon` class. */
  readonly size?: number;
  /** An accessible name, when the icon stands alone. Omitted: the icon is decorative. */
  readonly label?: string;
}

/** A content icon, or the monogram of `name` when `iconId` has none. */
export function GameIcon({ iconId, name, size = 32, label }: GameIconProps) {
  const d = iconId === null ? undefined : GAME_ICON_PATHS[iconId];
  if (d === undefined) {
    return (
      <span className="hz-icon-mono" aria-hidden={label === undefined ? "true" : undefined}>
        {monogram(name)}
      </span>
    );
  }
  return (
    <svg
      className="hz-icon"
      viewBox="0 0 512 512"
      width={size}
      height={size}
      fill="currentColor"
      stroke="var(--hz-ink)"
      strokeWidth={ICON_OUTLINE_UNITS}
      strokeLinejoin="round"
      paintOrder="stroke"
      overflow="visible"
      data-icon={iconId ?? undefined}
      {...(label === undefined
        ? { "aria-hidden": "true" as const }
        : { role: "img", "aria-label": label })}
    >
      <path d={d} />
    </svg>
  );
}

export interface GlyphProps {
  readonly name: GlyphName;
  readonly size?: number;
  readonly label?: string;
}

/** An interface glyph on the 24px pixel grid, drawn with crisp edges. */
export function Glyph({ name, size = 16, label }: GlyphProps) {
  return (
    <svg
      className="hz-ui-glyph"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="currentColor"
      shapeRendering="crispEdges"
      data-glyph={name}
      {...(label === undefined
        ? { "aria-hidden": "true" as const }
        : { role: "img", "aria-label": label })}
    >
      <path d={GLYPH_PATHS[name]} />
    </svg>
  );
}
