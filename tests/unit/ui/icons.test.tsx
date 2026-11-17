/**
 * The UI v3 icon set (UI v3 §4.2): every content `iconId` the game ships resolves to a drawn icon,
 * a missing one falls back to the monogram rather than a blank, and the glyphs are pixel paths.
 */
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ABILITY_DEFS } from "@/content/abilities";
import { EVOLUTION_DEFS } from "@/content/evolutions";
import { META_UPGRADE_DEFS } from "@/content/meta";
import { UPGRADE_DEFS } from "@/content/upgrades";
import { firstDrawnIcon, GameIcon, Glyph, hasGameIcon } from "@/ui/root/kit";
import { contentUpgradeCopy } from "@/ui/overlays";

describe("UI v3 icon coverage (§4.2)", () => {
  it("draws every ability, evolution and permanent upgrade icon", () => {
    const ids = [
      ...ABILITY_DEFS.map((d) => d.iconId),
      ...EVOLUTION_DEFS.map((d) => d.iconId),
      ...META_UPGRADE_DEFS.map((d) => d.iconId),
    ];
    expect(ids.filter((id) => !hasGameIcon(id))).toEqual([]);
  });

  it("gives every level-up card an icon, its own or its ability's", () => {
    const missing = UPGRADE_DEFS.filter((d) => (contentUpgradeCopy(d.id)?.iconId ?? null) === null);
    expect(missing.map((d) => d.id)).toEqual([]);
  });

  it("prefers the first id with a drawn icon", () => {
    expect(firstDrawnIcon("ico_up_nope", "ico_cinder_bolt")).toBe("ico_cinder_bolt");
    expect(firstDrawnIcon(null, undefined, "nope")).toBeNull();
  });
});

describe("GameIcon and Glyph", () => {
  it("renders inline SVG in currentColor, decorative unless labelled", () => {
    const html = renderToString(<GameIcon iconId="ico_cinder_bolt" name="Cinder Bolt" />);
    expect(html).toMatch(/^<svg class="hz-icon"[^>]*fill="currentColor"[^>]*aria-hidden="true"/);
    const labelled = renderToString(
      <GameIcon iconId="ico_cinder_bolt" name="Cinder Bolt" label="Cinder Bolt" />,
    );
    expect(labelled).toContain('role="img" aria-label="Cinder Bolt"');
  });

  it("falls back to the monogram for an iconId with no drawn icon (AGENTS.md §5)", () => {
    expect(renderToString(<GameIcon iconId="ico_missing" name="Tide Lance" />)).toContain(">TL<");
    expect(renderToString(<GameIcon iconId={null} name="Frost" />)).toContain(">FR<");
  });

  it("draws glyphs on the 24px grid with crisp edges", () => {
    expect(renderToString(<Glyph name="heart" />)).toMatch(
      /viewBox="0 0 24 24"[^>]*shape-rendering="crispEdges"/,
    );
  });

  it("ships the licence notices beside the generated data", () => {
    const notice = readFileSync("src/ui/root/kit/icons/NOTICE.md", "utf8");
    expect(notice).toContain("CC BY 3.0");
    expect(notice).toContain("MIT License");
    expect(readFileSync("src/ui/root/kit/icons/icon-data.ts", "utf8")).toMatch(
      /^\/\*\*\n \* `ui\/root\/kit\/icons\/icon-data` — GENERATED/,
    );
  });
});
