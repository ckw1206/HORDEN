/**
 * `ui/hud/run-extras` — the P2 HUD elements (`08` §6.2): H4 region name and H11 wave strip
 * (top-left), H9 boss bar with H10 phase pips (top-centre, under the XP bar), H12 portal
 * prompt (bottom-centre, above the ability bar), H14 dash pips (bottom-left, above the health
 * panel). Each hides when its projection field is absent. Read-only: nothing takes focus.
 */

import type { CSSProperties } from "react";
import { useShallow } from "zustand/react/shallow";
import {
  selectBoss,
  selectDash,
  selectPortal,
  selectRegionNameKey,
  selectWaveIndex,
  useRunUiSelector,
} from "../store";
import { HUD_STRINGS } from "./hud-strings";
import {
  buildBossBarView,
  buildDashView,
  buildWaveSegments,
  portalFillPercent,
  regionDisplayName,
} from "./run-extras-view";

/** H4: the region's display name. Renders nothing for an empty or unknown key. */
export function RegionNameView({ regionNameKey }: { readonly regionNameKey: string }) {
  const name = regionDisplayName(regionNameKey);
  if (name === null) return null;
  return (
    <div className="hz-region-name" data-testid="hud-region-name">
      {name}
    </div>
  );
}

/** H11: one segment per wave of the region. */
export function WaveStripView({ waveIndex }: { readonly waveIndex: number }) {
  const segments = buildWaveSegments(waveIndex);
  return (
    <div
      className="hz-wave-strip"
      data-testid="hud-wave-strip"
      role="list"
      aria-label={`${HUD_STRINGS.wave} ${waveIndex} / ${segments.length}`}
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
          {seg.elite ? <span className="hz-wave-elite">{HUD_STRINGS.elite}</span> : null}
        </div>
      ))}
    </div>
  );
}

/** H9 + H10: the boss health bar and its phase pips. */
export function BossBarView({
  boss,
}: {
  readonly boss: { readonly phase: number; readonly hp: number; readonly hpMax: number };
}) {
  const view = buildBossBarView(boss);
  return (
    <div className="hz-boss" data-testid="hud-boss">
      <div className="hz-boss-head">
        <span className="hz-label">{HUD_STRINGS.boss}</span>
        <span className="hz-bar-text" data-testid="hud-boss-phase">
          {HUD_STRINGS.phase} {view.phase} / {view.phaseCount}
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
        aria-label={HUD_STRINGS.boss}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(view.hpFillPct)}
      >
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
  const pct = portalFillPercent(portal);
  return (
    <div className="hz-portal" role="status" data-testid="hud-portal">
      <span
        className="hz-portal-ring"
        aria-hidden="true"
        data-testid="hud-portal-ring"
        style={{ "--hz-charge": pct } as CSSProperties}
      />
      <span className="hz-portal-text">{HUD_STRINGS.portalPrompt}</span>
      <span className="hz-bar-text" data-testid="hud-portal-pct">
        {Math.round(pct)}%
      </span>
    </div>
  );
}

/** H14: one pip per dash charge; the next pip carries the recharge sweep. */
export function DashPipsView({
  dash,
}: {
  readonly dash: {
    readonly charges: number;
    readonly chargesMax: number;
    readonly rechargeLeft: number;
    readonly rechargeMax: number;
  };
}) {
  const view = buildDashView(dash);
  return (
    <div
      className="hz-dash"
      role="list"
      aria-label={`${HUD_STRINGS.dash} ${view.charges} / ${view.chargesMax}`}
      data-testid="hud-dash"
    >
      <span className="hz-label">{HUD_STRINGS.dash}</span>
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

/** H4 and H11 wired to the store, in the top-left column; empty when neither has data. */
export function ConnectedRegionInfo() {
  const key = useRunUiSelector(selectRegionNameKey);
  const waveIndex = useRunUiSelector(selectWaveIndex);
  const name = key === null ? null : regionDisplayName(key);
  if (name === null && waveIndex === null) return null;
  return (
    <div className="hz-hud-top-left" data-testid="hud-region-layer">
      {key !== null ? <RegionNameView regionNameKey={key} /> : null}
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
  if (dash === null || !(dash.chargesMax > 0)) return null;
  return (
    <div className="hz-hud-dash">
      <DashPipsView dash={dash} />
    </div>
  );
}
