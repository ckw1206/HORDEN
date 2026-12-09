/**
 * `ui/hud/minimap` — the HUD minimap (`08` §6.10, `R-28.16`; design system, Minimap): a round
 * face in a gold rim, turned with the camera so its top is the way the camera looks. It draws
 * the region's walls, a pin per enemy (health red), elite and boss (boss violet) and the portal
 * (a gold diamond), the player's gold arrow at the centre turned to its facing, and the north
 * mark riding the rim. It reads the view-model `app/run` publishes; with none yet it draws
 * nothing. Read-only: nothing takes focus or the pointer.
 */

import type { CSSProperties } from "react";
import { selectMinimap, useRunUiSelector, type MinimapView } from "../store";
import { useHudStrings } from "./hud-context";

/** The minimap for a view. Pure: the same view always renders the same markup. */
export function MinimapViewer({ view }: { readonly view: MinimapView }) {
  const strings = useHudStrings();
  const walls = view.walls;
  return (
    <div
      className="hz-minimap"
      role="img"
      aria-label={strings.minimap}
      data-testid="hud-minimap"
      style={{ "--hz-north": `${view.northDeg}deg` } as CSSProperties}
    >
      <div className="hz-minimap-face">
        {walls !== null ? (
          <svg
            className="hz-minimap-walls"
            viewBox="0 0 100 100"
            aria-hidden="true"
            data-testid="hud-minimap-walls"
          >
            <polygon
              points={`${walls[0]},${walls[1]} ${walls[2]},${walls[3]} ${walls[4]},${walls[5]} ${walls[6]},${walls[7]}`}
            />
          </svg>
        ) : null}
        {view.pins.map((pin, i) => (
          <i
            key={i}
            className="hz-pin"
            data-kind={pin.kind}
            style={{ left: `${pin.xPct}%`, top: `${pin.yPct}%` }}
          />
        ))}
        <i
          className="hz-pin"
          data-kind="player"
          data-testid="hud-minimap-player"
          style={{ transform: `rotate(${view.headingDeg}deg)` }}
        />
      </div>
      <span className="hz-minimap-n" aria-hidden="true">
        <span>{strings.north}</span>
      </span>
    </div>
  );
}

/** The minimap wired to the store; nothing before the run owner's first publish. */
export function ConnectedMinimap() {
  const view = useRunUiSelector(selectMinimap);
  return view === null ? null : <MinimapViewer view={view} />;
}
