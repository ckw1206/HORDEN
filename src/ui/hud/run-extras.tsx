/**
 * `ui/hud/run-extras` — the HUD panels around the skill bar (`08` §6.2, §6.5; design system,
 * WavePanel and ObjectiveCard): the wave panel top-left (H4 region with its map pin, H11 wave
 * count and track with the elite mark on the elite wave, or the Survival round), the objective
 * card top-right (H5, only while the projection has an objective), the boss bar with its phase
 * pips and Enraged tag top-centre (H9, H10), the portal prompt above the skill bar (H12) and the
 * status chips (H13). Each hides when its source is absent. Read-only: nothing takes focus.
 */

import type { CSSProperties } from "react";
import { useShallow } from "zustand/react/shallow";
import { impBoonById } from "@/content/events";
import type { StatusKind } from "@/core/content-enums";
import {
  selectBoss,
  selectPortal,
  selectRegionNameKey,
  selectWaveIndex,
  useRunUiSelector,
  type RunUiState,
} from "../store";
import { GameIcon, Glyph, pickLocalized } from "../root/kit";
import { useHudLocale, useHudStrings } from "./hud-context";
import { formatRunTimer } from "./hud-view";
import {
  buildBossBarView,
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

/** H5: the objective card, the line verbatim. A blank string renders nothing (`08` §6.2). */
export function ObjectiveView({ objective }: { readonly objective: string }) {
  const strings = useHudStrings();
  if (objective.trim() === "") return null;
  return (
    <aside className="hz-objective" aria-label={strings.objective} data-testid="hud-objective">
      <div className="hz-objective-head">{strings.objective}</div>
      <ul>
        <li>{objective}</li>
      </ul>
    </aside>
  );
}

/**
 * H11: the wave count and one segment per wave of the region. The elite mark shows only while
 * the current wave is the elite one (`R-1.7`), never on an ordinary wave.
 */
export function WaveStripView({ waveIndex }: { readonly waveIndex: number }) {
  const strings = useHudStrings();
  const segments = buildWaveSegments(waveIndex);
  const eliteNow = segments.some((seg) => seg.elite && seg.state === "current");
  return (
    <div className="hz-wave">
      <div className="hz-wave-count" data-testid="hud-wave-count">
        {strings.wave}{" "}
        <b>
          {waveIndex} / {segments.length}
        </b>
      </div>
      <div className="hz-wave-row">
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
            />
          ))}
        </div>
        {eliteNow ? (
          <span
            className="hz-wave-mark"
            role="img"
            aria-label={strings.elite}
            title={strings.elite}
            data-testid="hud-wave-elite"
          >
            <Glyph name="skull" size={16} />
          </span>
        ) : null}
      </div>
    </div>
  );
}

/** H11 in Survival, which has no waves (`R-1.12`, `R-19.1`): the round index alone, no track. */
export function SurvivalRoundView({ index }: { readonly index: number }) {
  const strings = useHudStrings();
  return (
    <div className="hz-wave-count" data-testid="hud-round">
      {strings.survivalRound.replace("{n}", String(index))}
    </div>
  );
}

/** H9 + H10: the boss health bar, its phase pips and the Enraged tag. No threshold notches (`08` §6.6). */
export function BossBarView({ boss }: { readonly boss: Parameters<typeof buildBossBarView>[0] }) {
  const strings = useHudStrings();
  const view = buildBossBarView(boss, useHudLocale());
  return (
    <div
      className="hz-boss hz-hud-glass"
      data-testid="hud-boss"
      data-enraged={view.enraged ? "true" : "false"}
    >
      <div className="hz-boss-head">
        <span className="hz-boss-plate" aria-hidden="true">
          <Glyph name="skull" size={16} />
        </span>
        <span className="hz-boss-name" data-testid="hud-boss-name">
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
        <span className="hz-bar-text hz-boss-text" data-testid="hud-boss-text">
          {view.hpText}
        </span>
      </div>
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
    <div className="hz-portal hz-hud-glass" role="status" data-testid="hud-portal">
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
          data-status={chip.kind}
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
 * The Survival round (`R-19.1`): the round index in a mode with no region machine
 * (`regionIndex` 0, `R-1.12`), else `null`. Classic shows its waves instead, and its waveless
 * region 3 shows none.
 */
function selectSurvivalRound(state: RunUiState): number | null {
  const p = state.projection;
  return p === null || p.regionIndex !== 0 ? null : (p.round?.index ?? null);
}

function selectObjective(state: RunUiState): string {
  return state.projection?.objective ?? "";
}

/**
 * The wave panel (H4 and H11) wired to the store, top-left; nothing when it has neither a
 * region name, a wave nor a Survival round.
 */
export function ConnectedRegionInfo() {
  const key = useRunUiSelector(selectRegionNameKey);
  const waveIndex = useRunUiSelector(selectWaveIndex);
  const survivalRound = useRunUiSelector(selectSurvivalRound);
  const inDefense = useRunUiSelector((state) => state.defense !== null);
  const locale = useHudLocale();
  const strings = useHudStrings();
  const name = key === null ? null : regionDisplayName(key, locale);
  if (inDefense) return null;
  if (name === null && waveIndex === null && survivalRound === null) return null;
  return (
    <section
      className="hz-hud-top-left hz-wave-panel"
      aria-label={strings.waveInfo}
      data-testid="hud-region-layer"
    >
      {key !== null ? <RegionNameView regionNameKey={key} /> : null}
      {waveIndex !== null ? <WaveStripView waveIndex={waveIndex} /> : null}
      {survivalRound !== null ? <SurvivalRoundView index={survivalRound} /> : null}
    </section>
  );
}

/** H5 wired to the store: the card exists only while the projection has an objective. */
export function ConnectedObjective() {
  const objective = useRunUiSelector(selectObjective);
  return <ObjectiveView objective={objective} />;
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

/** One active boon as the chip draws it. */
export interface BoonChip {
  readonly id: string;
  readonly remainingS: number;
}

/**
 * H13: the Gilded Imp's timed boons (`R-19.14`), after the status chips: the boon's icon on a
 * gold tile, its effect and the time it has left. The boon's name is the chip's tooltip.
 */
export function BoonChipsView({ boons }: { readonly boons: readonly BoonChip[] }) {
  const strings = useHudStrings();
  const locale = useHudLocale();
  if (boons.length === 0) return null;
  return (
    <div className="hz-status" role="list" aria-label={strings.boons} data-testid="hud-boons">
      {boons.map((chip) => {
        const def = impBoonById(chip.id);
        if (def === undefined || def.buff === null) return null;
        const name = pickLocalized(locale, def.displayName, def.nameZhHant);
        const effect = pickLocalized(locale, def.effectText, def.effectTextZhHant);
        const left = formatRunTimer(Math.ceil(chip.remainingS));
        return (
          <span
            key={chip.id}
            className="hz-tag hz-status-chip hz-boon-chip"
            data-kind="boon"
            data-boon={chip.id}
            role="listitem"
            title={name}
            aria-label={`${name}: ${effect}, ${left}`}
            data-testid={`hud-boon-${chip.id}`}
          >
            <span className="hz-status-icon" aria-hidden="true">
              <GameIcon iconId={def.buff.iconId} name={name} size={14} />
            </span>
            {effect}
            <span className="hz-boon-time">{left}</span>
          </span>
        );
      })}
    </div>
  );
}
