/**
 * `ui/hud/hud` — the in-run HUD in the Dock layout (`08` §6.5, UI v2 §5.4). The dock at
 * bottom-centre holds H2 XP, H1 health with shield, H13 status chips, H14 dash pips, H6 ability
 * slots and the H7 ultimate; the top-left window holds H4/H5/H11; the top-right window holds
 * H3 timer, H8 run Essence and the round indicator; top-centre holds the boss bar (H9/H10) with
 * the round banner under it; the portal prompt (H12) floats above the dock, positioned from inside it. Read-only display:
 * no element is focusable (`08` §10.7).
 */

import { gearStrings } from "../root/kit";
import { useShallow } from "zustand/react/shallow";
import type { ReactNode } from "react";
import {
  selectHudView,
  selectHudVisible,
  selectStatuses,
  useRunUiSelector,
  type HudFields,
} from "../store";
import { HUD_STRINGS } from "./hud-strings";
import { useHudLocale, useHudStrings } from "./hud-context";
import { ConnectedAbilityBar, ConnectedUltimate } from "./ability-bar";
import { ConnectedLootToasts } from "./loot-toasts";
import { ConnectedEventBanner, ConnectedRoundIndicator } from "./event-banner";
import { buildHudView, type HudView } from "./hud-view";
import {
  ConnectedBossBar,
  ConnectedDashPips,
  ConnectedPortalPrompt,
  ConnectedRegionInfo,
  StatusChipsView,
} from "./run-extras";

/** The pieces the HUD frame places; each is optional so a fixture can draw the frame alone. */
export interface HudSlots {
  readonly topLeft?: ReactNode;
  readonly round?: ReactNode;
  readonly boss?: ReactNode;
  /** Drawn under the boss bar, so the two never overlap (`08` §6.5). */
  readonly banner?: ReactNode;
  readonly portal?: ReactNode;
  /** The loot toasts (`08` §16.4). */
  readonly loot?: ReactNode;
  readonly statuses?: ReactNode;
  readonly dash?: ReactNode;
  readonly abilities?: ReactNode;
  readonly ultimate?: ReactNode;
}

/** The HUD for a given view. Pure: the same view and slots always render the same markup. */
export function HudBars({
  view,
  slots = {},
}: {
  readonly view: HudView;
  readonly slots?: HudSlots;
}) {
  const strings = useHudStrings();
  const locale = useHudLocale();
  return (
    <div className="hz-hud" lang={locale} data-testid="hud">
      {slots.topLeft}
      <div className="hz-hud-top-right hz-hud-window">
        <div className="hz-timer" data-testid="hud-timer">
          <span className="hz-label">{strings.time}</span> {view.timerText}
        </div>
        <div className="hz-essence" data-testid="hud-essence">
          <span className="hz-label">{strings.essence}</span> {view.essenceText}
        </div>
        <div className="hz-gold-run" data-testid="hud-gold">
          <span className="hz-coin" aria-hidden="true" />
          <span className="hz-label">{gearStrings(locale).gold}</span> {view.goldText}
        </div>
        {slots.round}
      </div>
      <div className="hz-hud-top-centre">
        {slots.boss}
        {slots.banner}
      </div>
      {slots.loot}
      <div className="hz-dock hz-hud-window" data-testid="hud-dock">
        {slots.portal}
        <div className="hz-xp" data-testid="hud-xp">
          <span className="hz-level" data-testid="hud-level">
            <span className="hz-label">{strings.levelShort}</span> {view.levelText}
          </span>
          <div
            className="hz-bar hz-bar-xp"
            role="progressbar"
            aria-label={strings.xp}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(view.xpFillPct)}
            data-maxed={view.xpMaxed ? "true" : "false"}
          >
            <div className="hz-bar-fill" style={{ width: `${view.xpFillPct}%` }} />
          </div>
          <span className="hz-bar-text" data-testid="hud-xp-text">
            {view.xpMaxed ? strings.xpMax : view.xpText}
          </span>
        </div>
        <div className="hz-dock-row">
          <div className="hz-health" data-testid="hud-health">
            <span className="hz-label">{strings.health}</span>
            <div
              className="hz-bar hz-bar-health"
              role="progressbar"
              aria-label={strings.health}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(view.hpFillPct)}
            >
              <div className="hz-bar-ghost" style={{ width: `${view.hpFillPct}%` }} />
              <div className="hz-bar-fill" style={{ width: `${view.hpFillPct}%` }} />
              {view.shieldText !== null ? (
                <div
                  className="hz-bar-shield"
                  data-testid="hud-shield-segment"
                  style={{ left: `${view.hpFillPct}%`, width: `${view.shieldFillPct}%` }}
                />
              ) : null}
            </div>
            <span className="hz-bar-text" data-testid="hud-hp-text">
              {view.hpText}
            </span>
            {view.shieldText !== null ? (
              <span className="hz-bar-text hz-shield-text" data-testid="hud-shield-text">
                {strings.shield} {view.shieldText}
              </span>
            ) : null}
          </div>
          {slots.statuses}
          {slots.dash}
        </div>
        <div className="hz-dock-row hz-dock-abilities">
          {slots.abilities}
          {slots.ultimate}
        </div>
      </div>
    </div>
  );
}

/** Build the view from raw fields; exposed so tests and the connected HUD share one path. */
export function hudViewFromFields(fields: HudFields): HudView {
  return buildHudView(fields, HUD_STRINGS.xpMax);
}

/** H13: the player's status chips from the run tally's status counts (`08` §6.2 note). */
function ConnectedStatusChips() {
  const statuses = useRunUiSelector(selectStatuses);
  return <StatusChipsView chips={statuses} />;
}

/** The HUD wired to the store: each piece re-renders only when what it displays changes. */
export function ConnectedHud() {
  const visible = useRunUiSelector(selectHudVisible);
  const fields = useRunUiSelector(useShallow(selectHudView));
  if (!visible || fields === null) return null;
  return (
    <HudBars
      view={hudViewFromFields(fields)}
      slots={{
        topLeft: <ConnectedRegionInfo />,
        round: <ConnectedRoundIndicator />,
        boss: <ConnectedBossBar />,
        banner: <ConnectedEventBanner />,
        loot: <ConnectedLootToasts />,
        portal: <ConnectedPortalPrompt />,
        statuses: <ConnectedStatusChips />,
        dash: <ConnectedDashPips />,
        abilities: <ConnectedAbilityBar />,
        ultimate: <ConnectedUltimate />,
      }}
    />
  );
}
