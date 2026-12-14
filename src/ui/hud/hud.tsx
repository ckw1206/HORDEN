/**
 * `ui/hud/hud` — the in-run HUD (`08` §6.5; design system, HudScreen). Top-left: the wave panel
 * (H4, H11). Top-right: the minimap (`R-28.16`), the timer pill under it (H3) and the objective
 * card (H5, only while there is an objective). Top-centre: the boss bar (H9/H10) with the round
 * banner under it. Bottom-centre: the vitals (H1 health with its shield, H2 level and EXP under
 * it, both 300px wide) beside the skill bar (H6 abilities, H7 ultimate, H14 Flash); the status
 * chips (H13) sit above the vitals and the portal prompt (H12) above the bar. Nothing else is
 * on the run screen: no MP, no chat or social controls, no camp, equipment or skill-tree
 * buttons. Read-only display: no element is focusable (`08` §10.7).
 */

import { useShallow } from "zustand/react/shallow";
import type { ReactNode } from "react";
import { Glyph } from "../root/kit";
import {
  selectHudView,
  selectHudVisible,
  selectBoons,
  selectStatuses,
  useRunUiSelector,
  type HudFields,
} from "../store";
import { HUD_STRINGS } from "./hud-strings";
import { useHudLocale, useHudStrings } from "./hud-context";
import { ConnectedAbilityBar, ConnectedFlashSlot, ConnectedUltimate } from "./ability-bar";
import { ConnectedLootToasts } from "./loot-toasts";
import { ConnectedEventBanner } from "./event-banner";
import { buildHudView, type HudView } from "./hud-view";
import { ConnectedMinimap } from "./minimap";
import { ConnectedDefenseHud } from "./defense-hud";
import { ConnectedLevelFlash, ConnectedScreenEdge, ConnectedThreatArrows } from "./reactions";
import {
  ConnectedBossBar,
  ConnectedObjective,
  ConnectedPortalPrompt,
  ConnectedRegionInfo,
  BoonChipsView,
  StatusChipsView,
} from "./run-extras";

/** The pieces the HUD frame places; each is optional so a fixture can draw the frame alone. */
export interface HudSlots {
  readonly topLeft?: ReactNode;
  /** The minimap, above the timer (`R-28.16`). */
  readonly minimap?: ReactNode;
  /** The objective card, under the timer (H5). */
  readonly objective?: ReactNode;
  readonly boss?: ReactNode;
  /** Drawn under the boss bar, so the two never overlap (`08` §6.5). */
  readonly banner?: ReactNode;
  readonly portal?: ReactNode;
  /** The loot toasts (`08` §16.4). */
  readonly loot?: ReactNode;
  readonly statuses?: ReactNode;
  readonly abilities?: ReactNode;
  readonly ultimate?: ReactNode;
  /** H14: the Flash slot, the class's dash, last in the skill bar. */
  readonly flash?: ReactNode;
  /** The hurt vignette and the low-health pulse (`R-28.13`), under the rest of the HUD. */
  readonly screenEdge?: ReactNode;
  /** The off-screen threat arrows (`R-28.13`). */
  readonly threats?: ReactNode;
  /** The level flash, drawn over the level and EXP row (`R-28.13`). */
  readonly levelFlash?: ReactNode;
  /** D-682: Solenne's bar and the altar, in a goddess defense run. */
  readonly defense?: ReactNode;
}

/** The heart beside the health bar (design system, HealthBar): an outlined shape in `--hz-hp`. */
function Heart() {
  return (
    <svg className="hz-hp-heart" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 21.2l-1.5-1.3C5.2 15.1 2 12.2 2 8.6 2 5.7 4.3 3.5 7.1 3.5c1.6 0 3.2.8 4.9 2.6 1.7-1.8 3.3-2.6 4.9-2.6 2.8 0 5.1 2.2 5.1 5.1 0 3.6-3.2 6.5-8.5 11.3z" />
    </svg>
  );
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
      {slots.screenEdge}
      {slots.threats}
      {slots.defense}
      <div className="hz-hud-top">
        {slots.topLeft}
        <div className="hz-hud-top-right">
          <div className="hz-hud-map">
            {slots.minimap}
            <div className="hz-timer" data-testid="hud-timer">
              <Glyph name="clock" size={14} />
              <span className="hz-visually-hidden">{strings.time}</span> {view.timerText}
            </div>
          </div>
          {slots.objective}
        </div>
        <div className="hz-hud-top-centre">
          {slots.boss}
          {slots.banner}
        </div>
      </div>
      {slots.loot}
      <div className="hz-dock" data-testid="hud-dock">
        {slots.portal}
        <div className="hz-dock-vitals">
          {slots.statuses !== undefined ? (
            <div className="hz-dock-status">{slots.statuses}</div>
          ) : null}
          <div
            className="hz-hp"
            data-testid="hud-health"
            data-low={view.hpLow ? "true" : "false"}
            role="meter"
            aria-label={strings.health}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(view.hpFillPct)}
            aria-valuetext={view.hpText}
          >
            <Heart />
            <div className="hz-hp-frame">
              <div className="hz-hp-ghost" style={{ width: `${view.hpFillPct}%` }} />
              <div className="hz-hp-fill" style={{ width: `${view.hpFillPct}%` }} />
              {view.shieldText !== null ? (
                <div
                  className="hz-hp-shield"
                  data-testid="hud-shield-segment"
                  style={{ left: `${view.hpFillPct}%`, width: `${view.shieldFillPct}%` }}
                />
              ) : null}
              <div className="hz-hp-text" data-testid="hud-hp-text">
                {view.hpText}
              </div>
              {view.shieldText !== null ? (
                <span className="hz-hp-shield-text" data-testid="hud-shield-text">
                  <Glyph name="shield" size={12} />
                  <span className="hz-visually-hidden">{strings.shield}</span>
                  {view.shieldText}
                </span>
              ) : null}
            </div>
          </div>
          <div
            className="hz-exp"
            data-testid="hud-xp"
            role="meter"
            aria-label={strings.xp}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(view.xpFillPct)}
            aria-valuetext={view.xpText}
            data-maxed={view.xpMaxed ? "true" : "false"}
          >
            {slots.levelFlash}
            <span className="hz-exp-lv" data-testid="hud-level">
              {strings.levelShort} {view.levelText}
            </span>
            <span className="hz-exp-track">
              <span className="hz-exp-fill" style={{ width: `${view.xpFillPct}%` }} />
            </span>
            <span className="hz-exp-pct" data-testid="hud-xp-text">
              {view.xpMaxed ? strings.xpMax : strings.expPct.replace("{pct}", view.xpPctText)}
            </span>
          </div>
        </div>
        <div className="hz-skillbar" data-testid="hud-skillbar">
          {slots.abilities}
          {slots.ultimate}
          {slots.flash}
        </div>
      </div>
    </div>
  );
}

/** Build the view from raw fields; exposed so tests and the connected HUD share one path. */
export function hudViewFromFields(fields: HudFields): HudView {
  return buildHudView(fields, HUD_STRINGS.xpMax);
}

/**
 * H13: the player's status chips from the run tally's status counts (`08` §6.2 note), then
 * the Gilded Imp's boon chips from the projection (`R-19.14`).
 */
function ConnectedStatusChips() {
  const statuses = useRunUiSelector(selectStatuses);
  const boons = useRunUiSelector(selectBoons);
  return (
    <>
      <StatusChipsView chips={statuses} />
      <BoonChipsView boons={boons} />
    </>
  );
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
        minimap: <ConnectedMinimap />,
        objective: <ConnectedObjective />,
        boss: <ConnectedBossBar />,
        banner: <ConnectedEventBanner />,
        loot: <ConnectedLootToasts />,
        portal: <ConnectedPortalPrompt />,
        statuses: <ConnectedStatusChips />,
        abilities: <ConnectedAbilityBar />,
        ultimate: <ConnectedUltimate />,
        flash: <ConnectedFlashSlot />,
        screenEdge: <ConnectedScreenEdge />,
        threats: <ConnectedThreatArrows />,
        levelFlash: <ConnectedLevelFlash />,
        defense: <ConnectedDefenseHud />,
      }}
    />
  );
}
