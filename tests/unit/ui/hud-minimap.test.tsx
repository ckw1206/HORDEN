/**
 * The HUD minimap view (`08` §6.10, `R-28.16`): a read-only picture of the published
 * view-model, and nothing before the run owner's first publish.
 */
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { HUD_CSS, MinimapViewer } from "@/ui/hud";
import { RunUiRoot } from "@/ui/root";
import { createRunUiStore, type MinimapView } from "@/ui/store";
import { fakeBridge, plain, projection } from "./fixtures";

const VIEW: MinimapView = {
  headingDeg: 33,
  northDeg: 270,
  walls: [10, 12, 90, 12, 90, 88, 10, 88],
  pins: [
    { kind: "enemy", xPct: 60, yPct: 40 },
    { kind: "elite", xPct: 30, yPct: 44 },
    { kind: "objective", xPct: 50, yPct: 96 },
    { kind: "boss", xPct: 50, yPct: 4 },
  ],
};

describe("R-28.16 minimap view", () => {
  it("draws the walls, one pin per entry in order, the turned player arrow and the north mark", () => {
    const html = plain(renderToString(<MinimapViewer view={VIEW} />));
    expect(html).toMatch(
      /role="img" aria-label="Minimap" data-testid="hud-minimap" style="--hz-north:270deg"/,
    );
    expect(html).toContain('<polygon points="10,12 90,12 90,88 10,88">');
    const kinds = [...html.matchAll(/class="hz-pin" data-kind="(\w+)"/g)].map((m) => m[1]);
    expect(kinds).toEqual(["enemy", "elite", "objective", "boss", "player"]);
    expect(html).toContain('data-kind="enemy" style="left:60%;top:40%"');
    expect(html).toMatch(/data-testid="hud-minimap-player" style="transform:rotate\(33deg\)"/);
    expect(html).toContain('class="hz-minimap-n" aria-hidden="true"><span>N</span>');
    expect(html).not.toMatch(/<button|<a |<input|tabindex/i);
  });

  it("draws no walls outside a region", () => {
    const html = renderToString(<MinimapViewer view={{ ...VIEW, walls: null }} />);
    expect(html).not.toContain("hud-minimap-walls");
  });

  it("is absent from the HUD until the first publish, present after", () => {
    const strip = (s: string) => plain(s).replace(/<style>[\s\S]*?<\/style>/, "");
    const before = renderToString(
      <RunUiRoot store={createRunUiStore({ projection: projection() })} bridge={fakeBridge()} />,
    );
    expect(strip(before)).not.toContain("hud-minimap");
    const after = renderToString(
      <RunUiRoot
        store={createRunUiStore({ projection: projection(), minimap: VIEW })}
        bridge={fakeBridge()}
      />,
    );
    expect(strip(after)).toContain('data-testid="hud-minimap"');
  });

  it("turns the north mark around the rim while its letter stays upright", () => {
    expect(HUD_CSS).toContain(
      ".hz-minimap-n{position:absolute;inset:0;transform:rotate(var(--hz-north,0deg))",
    );
    expect(HUD_CSS).toMatch(
      /\.hz-minimap-n>span\{[^}]*transform:rotate\(calc\(-1 \* var\(--hz-north,0deg\)\)\)/,
    );
  });
});
