/**
 * `ui/hud/run-extras` — the HUD elements around the dock (`08` §6.2, §6.5): H4 region, H5
 * objective and H11 wave strip (top-left window), H9 boss bar with H10 phase pips and the
 * Enraged tag (top-centre), H12 portal prompt (above the dock), H13 status chips and H14 dash
 * pips (inside the dock). Each hides when its source is absent. Read-only: nothing takes focus.
 * UI v3 §5.4 adds a map-pin glyph to H4, a skull plate to H9 and a status icon to each H13 chip.
 */

import type { CSSProperties } from "react";
import { useShallow } from "zustand/react/shallow";
import type { StatusKind } from "@/core/content-enums";
import {
  selectBoss,
  selectDash,
  selectStun,
  selectPortal,
  selectRegionNameKey,
  selectWaveIndex,
  useRunUiSelector,
  type RunUiState,
} from "../store";
import { GameIcon, Glyph } from "../root/kit";
import { useHudLocale, useHudStrings } from "./hud-context";
import { fillPercent } from "./hud-view";
import {
  buildBossBarView,
  buildDashView,
  buildWaveSegments,
  portalFillPercent,
  regionDisplayName,
} from "./run-extras-view";

/** H4: the region's display name. Renders nothing for an empty or unknown key. */
export function RegionNameView({ regionNameKey }: { readonly regionNameKey: string }) {
  const name = regionDisplayName(regionNameKey, useHudLocale());
  if (name === null) return null;
  return (
    <div className="hz-region-name" data-testid="hud-region-name">
      <Glyph name="mapPin" size={16} />
      {name}
    </div>
  );
}

/** H5: the objective line, verbatim. A blank string renders nothing (`08` §6.2). */
export function ObjectiveView({ objective }: { readonly objective: string }) {
  if (objective.trim() === "") return null;
  return (
    <div className="hz-objective" data-testid="hud-objective">
      {objective}
    </div>
  );
}

/** H11: one segment per wave of the region. */
export function WaveStripView({ waveIndex }: { readonly waveIndex: number }) {
  const strings = useHudStrings();
  const segments = buildWaveSegments(waveIndex);
  return (
    <div className="hz-wave">
      <span className="hz-label">
        {strings.wave} {waveIndex} / {segments.length}
      </span>
      <div
        className="hz-wave-strip"
        data-testid="hud-wave-strip"
        role="list"
        aria-label={`${strings.wave} ${waveIndex} / ${segments.length}`}
      >
        {segments.map((seg) => (
          <div
            key={seg.index}
            className="hz-wave-seg"
            role="listitem"
            data-testid={`hud-wave-seg-${seg.index}`}
            data-state={seg.state}
            data-elite={seg.elite ? "true" : "false"}
          >
            {seg.elite ? (
              <span className="hz-tag hz-wave-elite" data-kind="category">
                {strings.elite}
              </span>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

/** H9 + H10: the boss health bar, its phase pips and the Enraged tag. No threshold notches (`08` §6.6). */
export function BossBarView({ boss }: { readonly boss: Parameters<typeof buildBossBarView>[0] }) {
  const strings = useHudStrings();
  const view = buildBossBarView(boss, useHudLocale());
  return (
    <div
      className="hz-boss hz-hud-window"
      data-testid="hud-boss"
      data-enraged={view.enraged ? "true" : "false"}
    >
      <div className="hz-boss-head">
        <span className="hz-boss-plate" aria-hidden="true">
          <Glyph name="skull" size={16} />
        </span>
        <span className="hz-label" data-testid="hud-boss-name">
          {view.name ?? strings.boss}
        </span>
        {view.enraged ? (
          <span className="hz-tag hz-boss-enraged" data-testid="hud-boss-enraged">
            {strings.enraged}
          </span>
        ) : null}
        <span className="hz-bar-text" data-testid="hud-boss-phase">
          {strings.phase} {view.phase} / {view.phaseCount}
        </span>
        <span className="hz-boss-pips" data-testid="hud-boss-pips">
          {view.pipsLit.map((lit, i) => (
            <span
              key={i}
              className="hz-pip"
              data-testid={`hud-boss-pip-${i + 1}`}
              data-lit={lit ? "true" : "false"}
            />
          ))}
        </span>
      </div>
      <div
        className="hz-bar hz-bar-boss"
        role="progressbar"
        aria-label={view.name ?? strings.boss}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(view.hpFillPct)}
      >
        <div className="hz-bar-ghost" style={{ width: `${view.hpFillPct}%` }} />
        <div className="hz-bar-fill" style={{ width: `${view.hpFillPct}%` }} />
      </div>
      <span className="hz-bar-text" data-testid="hud-boss-text">
        {view.hpText}
      </span>
    </div>
  );
}

/** H12: the prompt and its charge ring. */
export function PortalPromptView({
  portal,
}: {
  readonly portal: { readonly chargeTicks: number; readonly chargeTicksMax: number };
}) {
  const strings = useHudStrings();
  const pct = portalFillPercent(portal);
  return (
    <div className="hz-portal hz-hud-window" role="status" data-testid="hud-portal">
      <span
        className="hz-portal-ring"
        aria-hidden="true"
        data-testid="hud-portal-ring"
        style={{ "--hz-charge": pct } as CSSProperties}
      />
      <span className="hz-portal-text">{strings.portalPrompt}</span>
      <span className="hz-bar-text" data-testid="hud-portal-pct">
        {Math.round(pct)}%
      </span>
    </div>
  );
}

/** One H13 chip: a status kind on the player and its live instance count (`08` §6.2 note). */
export interface StatusChip {
  readonly kind: StatusKind;
  readonly stacks: number;
}

/** H13: one chip per status kind, with a "×n" count above one. Renders nothing for no chips. */
export function StatusChipsView({ chips }: { readonly chips: readonly StatusChip[] }) {
  const strings = useHudStrings();
  if (chips.length === 0) return null;
  return (
    <div className="hz-status" role="list" aria-label={strings.statuses} data-testid="hud-status">
      {chips.map((chip) => (
        <span
          key={chip.kind}
          className="hz-tag hz-status-chip"
          data-kind="status"
          role="listitem"
          data-testid={`hud-status-${chip.kind}`}
          data-stacks={chip.stacks}
        >
          <span className="hz-status-icon" aria-hidden="true">
            <GameIcon
              iconId={`status_${chip.kind}`}
              name={strings[`status${chip.kind}`]}
              size={14}
            />
          </span>
          {strings[`status${chip.kind}`]}
          {chip.stacks > 1 ? ` ×${chip.stacks}` : null}
        </span>
      ))}
    </div>
  );
}

/**
 * The dash style's icon (`08` §16.4): three chevrons for the dash, a diamond for the blink, an
 * arc for the leap. Each is a distinct shape, so the read does not rest on colour.
 */
const DASH_ICON_PATHS: Readonly<Record<string, string>> = {
  dash: "M2 4l4 4-4 4M7 4l4 4-4 4M12 4l4 4-4 4",
  blink: "M9 2l6 6-6 6-6-6z M9 6l2 2-2 2-2-2z",
  leap: "M2 13q7-12 14 0 M13 8l3 5-5-1",
};

/** H14: the pips label of each dash style (`R-21.2`); an absent or unknown style reads `dash`. */
const DASH_LABEL_KEYS: Readonly<Record<string, "dash" | "dash_blink" | "dash_leap">> = {
  dash: "dash",
  blink: "dash_blink",
  leap: "dash_leap",
};

/** H14: one pip per dash charge; the next pip carries the recharge sweep. */
export function DashPipsView({
  dash,
  dashStyle,
  stun,
}: {
  /** The class's dash style key (`R-21.2`); no icon is drawn when it is absent or unknown. */
  readonly dashStyle?: string;
  /** The stun's `left` of `max` seconds (`R-30.8`); a drain bar shows over the row while `left` is above 0. */
  readonly stun?: { readonly left: number; readonly max: number } | null;
  readonly dash: {
    readonly charges: number;
    readonly chargesMax: number;
    readonly rechargeLeft: number;
    readonly rechargeMax: number;
  };
}) {
  const strings = useHudStrings();
  const view = buildDashView(dash);
  const label =
    strings[(dashStyle === undefined ? undefined : DASH_LABEL_KEYS[dashStyle]) ?? "dash"];
  return (
    <div
      className="hz-dash"
      role="list"
      aria-label={`${label} ${view.charges} / ${view.chargesMax}`}
      data-testid="hud-dash"
    >
      {stun !== undefined && stun !== null && stun.left > 0 ? (
        <div
          className="hz-stun-bar"
          role="progressbar"
          aria-label={strings.stunned}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={fillPercent(stun.left, stun.max)}
          data-testid="hud-stun-bar"
        >
          <div
            className="hz-stun-fill"
            data-testid="hud-stun-fill"
            style={{ "--hz-stun": fillPercent(stun.left, stun.max) } as CSSProperties}
          />
        </div>
      ) : null}
      <span className="hz-label">{label}</span>
      {dashStyle !== undefined && DASH_ICON_PATHS[dashStyle] !== undefined ? (
        <svg
          className="hz-dash-icon"
          viewBox="0 0 18 16"
          width="18"
          height="16"
          aria-hidden="true"
          data-testid="hud-dash-icon"
          data-dash-style={dashStyle}
        >
          <path
            d={DASH_ICON_PATHS[dashStyle]}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
          />
        </svg>
      ) : null}
      {view.pips.map((state, i) => (
        <span
          key={i}
          className="hz-dash-pip"
          role="listitem"
          data-testid={`hud-dash-pip-${i + 1}`}
          data-state={state}
          style={
            state === "recharging"
              ? ({ "--hz-recharge": view.rechargeLeftPct } as CSSProperties)
              : undefined
          }
        />
      ))}
    </div>
  );
}

function selectObjective(state: RunUiState): string {
  return state.projection?.objective ?? "";
}

/** H4, H5 and H11 wired to the store, in the top-left window; empty when none has data. */
export function ConnectedRegionInfo() {
  const key = useRunUiSelector(selectRegionNameKey);
  const objective = useRunUiSelector(selectObjective);
  const waveIndex = useRunUiSelector(selectWaveIndex);
  const locale = useHudLocale();
  const name = key === null ? null : regionDisplayName(key, locale);
  if (name === null && objective.trim() === "" && waveIndex === null) return null;
  return (
    <div className="hz-hud-top-left hz-hud-window" data-testid="hud-region-layer">
      {key !== null ? <RegionNameView regionNameKey={key} /> : null}
      <ObjectiveView objective={objective} />
      {waveIndex !== null ? <WaveStripView waveIndex={waveIndex} /> : null}
    </div>
  );
}

/** H9/H10: present only while the projection carries a `boss`. */
export function ConnectedBossBar() {
  const boss = useRunUiSelector(useShallow(selectBoss));
  return boss === null ? null : <BossBarView boss={boss} />;
}

/** H12: present from `portal` appearing until it clears. */
export function ConnectedPortalPrompt() {
  const portal = useRunUiSelector(useShallow(selectPortal));
  if (portal === null) return null;
  return (
    <div className="hz-hud-portal">
      <PortalPromptView portal={portal} />
    </div>
  );
}

/** H14. */
export function ConnectedDashPips() {
  const dash = useRunUiSelector(useShallow(selectDash));
  const dashStyle = useRunUiSelector((state) => state.dashStyle);
  const stun = useRunUiSelector(useShallow(selectStun));
  if (dash === null || !(dash.chargesMax > 0)) return null;
  return <DashPipsView dash={dash} stun={stun} {...(dashStyle === null ? {} : { dashStyle })} />;
}
