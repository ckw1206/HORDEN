/**
 * `ui/hud/hud` — the in-run HUD (`08` §6.2 H1 health, H2 XP + level, H3 timer, H8 run
 * currency, H6 ability bar, plus the round indicator and event banner;
 * anchors per §6.5). Read-only display: no element is focusable (`08` §10.7).
 */

import { useShallow } from "zustand/react/shallow";
import { selectHudView, selectHudVisible, useRunUiSelector, type HudFields } from "../store";
import { HUD_STRINGS } from "./hud-strings";
import type { ReactNode } from "react";
import { ConnectedAbilityBar } from "./ability-bar";
import { ConnectedEventBanner, ConnectedRoundIndicator } from "./event-banner";
import { buildHudView, type HudView } from "./hud-view";
import {
  ConnectedBossBar,
  ConnectedDashPips,
  ConnectedPortalPrompt,
  ConnectedRegionInfo,
} from "./run-extras";

/** The HUD for a given view. Pure: the same view always renders the same markup. */
export function HudBars({
  view,
  banner = null,
  boss = null,
}: {
  readonly view: HudView;
  /** Drawn under the XP panel, so the two never overlap (`08` §6.5). */
  readonly banner?: ReactNode;
  /** The boss bar, drawn between the XP panel and the banner (`08` §6.2 H9). */
  readonly boss?: ReactNode;
}) {
  return (
    <div className="hz-hud" data-testid="hud">
      <div className="hz-hud-top-centre">
        <div className="hz-xp" data-testid="hud-xp">
          <span className="hz-level" data-testid="hud-level">
            <span className="hz-label">{HUD_STRINGS.level}</span> {view.levelText}
          </span>
          <div
            className="hz-bar hz-bar-xp"
            role="progressbar"
            aria-label={HUD_STRINGS.xp}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(view.xpFillPct)}
            data-maxed={view.xpMaxed ? "true" : "false"}
          >
            <div className="hz-bar-fill" style={{ width: `${view.xpFillPct}%` }} />
          </div>
          <span className="hz-bar-text" data-testid="hud-xp-text">
            {view.xpText}
          </span>
        </div>
        {boss}
        {banner}
      </div>
      <div className="hz-hud-top-right">
        <div className="hz-timer" data-testid="hud-timer">
          <span className="hz-label">{HUD_STRINGS.time}</span> {view.timerText}
        </div>
        <div className="hz-essence" data-testid="hud-essence">
          <span className="hz-label">{HUD_STRINGS.essence}</span> {view.essenceText}
        </div>
      </div>
      <div className="hz-hud-bottom-left">
        <div className="hz-health" data-testid="hud-health">
          <span className="hz-label">{HUD_STRINGS.health}</span>
          <div
            className="hz-bar hz-bar-health"
            role="progressbar"
            aria-label={HUD_STRINGS.health}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(view.hpFillPct)}
          >
            <div className="hz-bar-fill" style={{ width: `${view.hpFillPct}%` }} />
            {view.shieldText !== null ? (
              <div
                className="hz-bar-shield"
                data-testid="hud-shield-segment"
                style={{ width: `${view.shieldFillPct}%` }}
              />
            ) : null}
          </div>
          <span className="hz-bar-text" data-testid="hud-hp-text">
            {view.hpText}
          </span>
          {view.shieldText !== null ? (
            <span className="hz-bar-text hz-shield-text" data-testid="hud-shield-text">
              {HUD_STRINGS.shield} {view.shieldText}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/** Build the view from raw fields; exposed so tests and the connected HUD share one path. */
export function hudViewFromFields(fields: HudFields): HudView {
  return buildHudView(fields, HUD_STRINGS.xpMax);
}

/** The HUD wired to the store: re-renders only when a displayed value changes. */
export function ConnectedHud() {
  const visible = useRunUiSelector(selectHudVisible);
  const fields = useRunUiSelector(useShallow(selectHudView));
  if (!visible || fields === null) return null;
  return (
    <>
      <HudBars
        view={hudViewFromFields(fields)}
        banner={<ConnectedEventBanner />}
        boss={<ConnectedBossBar />}
      />
      <ConnectedRegionInfo />
      <ConnectedPortalPrompt />
      <ConnectedDashPips />
      <ConnectedAbilityBar />
      <div className="hz-hud-round" data-testid="hud-round-layer">
        <ConnectedRoundIndicator />
      </div>
    </>
  );
}
