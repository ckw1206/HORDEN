/**
 * `ui/store` selectors — the only way a component reads the store (`08` §6.1).
 *
 * Each selector returns a primitive or an object that already lives in the projection,
 * so a subscriber re-renders only when what it displays changes. {@link selectHudView}
 * returns a fresh object and must be paired with a shallow comparison.
 */

import type { RunResultSummary, UiProjection } from "@/core/contracts";
import { eventBannerVisible } from "./event-banner";
import type { RunUiState } from "./run-ui-store";

type Choice = NonNullable<UiProjection["choice"]>;

const NO_ABILITIES: UiProjection["activeAbilities"] = [];

/** The fields the HUD draws (`08` §6.2 H1–H3). */
export interface HudFields {
  readonly hp: number;
  readonly hpMax: number;
  readonly shield: number;
  readonly level: number;
  readonly xp: number;
  readonly xpToNext: number;
  /** Whole seconds, so the timer's subscriber re-renders once a second, not per heartbeat. */
  readonly runTimeS: number;
}

/** The session phase, or `null` before the first projection. */
export function selectPhase(state: RunUiState): UiProjection["phase"] | null {
  return state.projection?.phase ?? null;
}

/** The HUD fields as one record, or `null` before the first projection. */
export function selectHudView(state: RunUiState): HudFields | null {
  const p = state.projection;
  if (p === null) return null;
  return {
    hp: p.hp,
    hpMax: p.hpMax,
    shield: p.shield,
    level: p.level,
    xp: p.xp,
    xpToNext: p.xpToNext,
    runTimeS: Math.floor(p.runTimeS),
  };
}

/**
 * The active-ability rows (`08` §6.2 H6): the projection's own array, so a subscriber
 * re-renders when the projection is republished and not otherwise. Empty before the first
 * projection.
 */
export function selectActiveAbilities(state: RunUiState): UiProjection["activeAbilities"] {
  return state.projection?.activeAbilities ?? NO_ABILITIES;
}

/** The level-up offer, or `null` when the projection carries none (`08` §7). */
export function selectChoice(state: RunUiState): Choice | null {
  return state.projection?.choice ?? null;
}

/** The level-up overlay is open: the session is in `LEVEL_UP` and an offer is published (`08` §7). */
export function selectLevelUpOpen(state: RunUiState): boolean {
  const p = state.projection;
  return p !== null && p.phase === "LEVEL_UP" && p.choice !== undefined;
}

/** The round index, or `null` while no round has started (`R-19.1`). */
export function selectRoundIndex(state: RunUiState): number | null {
  return state.projection?.round?.index ?? null;
}

/**
 * The id of the round event whose banner is showing, or `null`. The banner shows for the
 * first `PRES_EVENT_BANNER_S` of the event and not after it ends. Reading a primitive keeps
 * the subscriber from re-rendering on every heartbeat.
 */
export function selectEventBannerId(state: RunUiState): string | null {
  const event = state.projection?.round?.event;
  if (event === undefined) return null;
  return eventBannerVisible(event.durationS - event.remainingS) ? event.id : null;
}

/** The results screen is open: the session is in `RUN_RESULTS` (`08` §8.3). */
export function selectResultsOpen(state: RunUiState): boolean {
  return state.projection?.phase === "RUN_RESULTS";
}

/** The HUD is drawn in every phase except `BOOTSTRAP` and `RUN_RESULTS` (`08` §6.5, §8.3). */
export function selectHudVisible(state: RunUiState): boolean {
  const phase = state.projection?.phase;
  return phase !== undefined && phase !== "BOOTSTRAP" && phase !== "RUN_RESULTS";
}

/** The run-end figures, or `null`. */
export function selectResult(state: RunUiState): RunResultSummary | null {
  return state.result;
}
