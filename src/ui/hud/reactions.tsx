/**
 * `ui/hud/reactions` — the HUD's reactions (`08` §6.9, `R-28.13`): the hurt vignette, the
 * low-health pulse, the level flash and the off-screen threat arrows. Each draws one field of the
 * reaction view-model and holds no state of its own: an animation replays because its element's
 * `key` changed (the hit or level counter), never because the UI counted a frame.
 */

import type { CSSProperties } from "react";
import {
  selectHurtSeq,
  selectHurtStrength,
  selectLevelSeq,
  selectLowHealth,
  selectThreats,
  useRunUiSelector,
  type ThreatArrow,
} from "../store";

/** The red edge that flashes when the player takes a hit; `seq` 0 draws nothing. */
export function HurtVignetteView({ seq, strength }: { seq: number; strength: number }) {
  if (seq <= 0) return null;
  return (
    <div
      key={seq}
      className="hz-vignette-hurt"
      data-testid="hud-vignette-hurt"
      data-seq={seq}
      style={{ "--hz-hurt": strength } as CSSProperties}
      aria-hidden="true"
    />
  );
}

/** The slow edge pulse while health is low. */
export function LowHealthPulseView({ on }: { on: boolean }) {
  if (!on) return null;
  return <div className="hz-vignette-low" data-testid="hud-low-health" aria-hidden="true" />;
}

/** The bright sweep over the level and XP element when a level is reached; `seq` 0 draws nothing. */
export function LevelFlashView({ seq }: { seq: number }) {
  if (seq <= 0) return null;
  return (
    <span
      key={seq}
      className="hz-xp-flash"
      data-testid="hud-level-flash"
      data-seq={seq}
      aria-hidden="true"
    />
  );
}

/** Where on the screen's rim an arrow at `angleDeg` sits, as percentages of the HUD. */
export function arrowPlacement(angleDeg: number): { left: number; top: number } {
  const a = (angleDeg * Math.PI) / 180;
  return { left: 50 + 44 * Math.sin(a), top: 50 - 40 * Math.cos(a) };
}

/** The off-screen arrows for bosses and elites. */
export function ThreatArrowsView({ threats }: { threats: readonly ThreatArrow[] }) {
  if (threats.length === 0) return null;
  return (
    <div className="hz-threats" data-testid="hud-threats" aria-hidden="true">
      {threats.map((t) => {
        const at = arrowPlacement(t.angleDeg);
        return (
          <span
            key={t.id}
            className="hz-threat"
            data-kind={t.kind}
            data-testid={`hud-threat-${t.kind}`}
            style={
              {
                left: `${at.left}%`,
                top: `${at.top}%`,
                "--hz-threat-angle": `${t.angleDeg}deg`,
              } as CSSProperties
            }
          />
        );
      })}
    </div>
  );
}

/** The vignette and the low-health pulse, wired to the store. */
export function ConnectedScreenEdge() {
  const seq = useRunUiSelector(selectHurtSeq);
  const strength = useRunUiSelector(selectHurtStrength);
  const low = useRunUiSelector(selectLowHealth);
  return (
    <>
      <LowHealthPulseView on={low} />
      <HurtVignetteView seq={seq} strength={strength} />
    </>
  );
}

/** The level flash, wired to the store. */
export function ConnectedLevelFlash() {
  return <LevelFlashView seq={useRunUiSelector(selectLevelSeq)} />;
}

/** The threat arrows, wired to the store. */
export function ConnectedThreatArrows() {
  return <ThreatArrowsView threats={useRunUiSelector(selectThreats)} />;
}
