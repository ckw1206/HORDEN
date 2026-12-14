/**
 * `ui/store` selectors — the only way a component reads the store (`08` §6.1).
 *
 * Each selector returns a primitive or an object that already lives in the projection,
 * so a subscriber re-renders only when what it displays changes. {@link selectHudView}
 * returns a fresh object and must be paired with a shallow comparison.
 */

import type { RunResultSummary, UiProjection } from "@/core/contracts";
import { eventBannerVisible } from "./event-banner";
import { isLowHealth, type ThreatArrow } from "./reactions";
import type { RunUiState } from "./run-ui-store";
import type { MinimapView } from "./minimap";
import type { LootFeedEntry, RunTallySnapshot, StatusCount } from "./run-tally";

type Choice = NonNullable<UiProjection["choice"]>;

const NO_ABILITIES: UiProjection["activeAbilities"] = [];
const NO_BOONS: NonNullable<UiProjection["boons"]> = [];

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

/** `R-21.14` — the active arrow attribute id, or `null` when none (`08` §6.2, the HUD badge). */
export function selectArrowAttribute(state: RunUiState): string | null {
  return state.projection?.arrowAttribute ?? null;
}

/** `R-19.14` — the Gilded Imp's timed boons on the player, ascending id (`08` §6.2 H13). */
export function selectBoons(state: RunUiState): NonNullable<UiProjection["boons"]> {
  return state.projection?.boons ?? NO_BOONS;
}

/** The level-up offer, or `null` when the projection carries none (`08` §7). */
export function selectChoice(state: RunUiState): Choice | null {
  return state.projection?.choice ?? null;
}

/** The level-up overlay is open: the session is in `LEVEL_UP` and an offer is published (`08` §7). */
export function selectLevelUpOpen(state: RunUiState): boolean {
  const p = state.projection;
  return (
    p !== null && p.phase === "LEVEL_UP" && p.choice !== undefined && state.hold !== "level_up"
  );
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
  return state.projection?.phase === "RUN_RESULTS" && state.hold !== "run_end";
}

/** The low-health pulse is on (`R-28.13`): a projection of the published `hp` and `hpMax`. */
export function selectLowHealth(state: RunUiState): boolean {
  const p = state.projection;
  return p !== null && isLowHealth(p.hp, p.hpMax);
}

/** The hit counter the hurt vignette replays on (`R-28.13`). */
export function selectHurtSeq(state: RunUiState): number {
  return state.reactions.hurtSeq;
}

/** The last hit's vignette strength (`R-28.13`). */
export function selectHurtStrength(state: RunUiState): number {
  return state.reactions.hurtStrength;
}

/** The level counter the level element's flash replays on (`R-28.13`). */
export function selectLevelSeq(state: RunUiState): number {
  return state.reactions.levelSeq;
}

/** The off-screen threat arrows (`R-28.13`); the store's own array. */
export function selectThreats(state: RunUiState): readonly ThreatArrow[] {
  return state.reactions.threats;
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

/** The current `RegionDef.id` (H4), or `null` before the first projection (`08` §6.2). */
export function selectRegionNameKey(state: RunUiState): string | null {
  return state.projection?.regionNameKey ?? null;
}

/** The 1-based wave of a wave region (H11), or `null` when the stage state carries none. */
export function selectWaveIndex(state: RunUiState): number | null {
  return state.projection?.waveIndex ?? null;
}

/** The boss bar's source (H9/H10): the projection's own record, or `null` when no boss is alive. */
export function selectBoss(state: RunUiState): NonNullable<UiProjection["boss"]> | null {
  return state.projection?.boss ?? null;
}

/** The portal's charge (H12), or `null` until it spawns. */
export function selectPortal(state: RunUiState): NonNullable<UiProjection["portal"]> | null {
  return state.projection?.portal ?? null;
}

/** The dash pip's source (H14), or `null` before the first projection. */
export function selectDash(state: RunUiState): UiProjection["dash"] | null {
  return state.projection?.dash ?? null;
}

/** The player's stun for the dash row's drain bar (H14, `R-30.8`); `null` before the first projection. */
export function selectStun(state: RunUiState): NonNullable<UiProjection["stun"]> | null {
  return state.projection?.stun ?? null;
}

/** The F2 build and run-stat figures (`08` §8.1); frozen at `RunEnded` for the F5 recap. */
export function selectTally(state: RunUiState): RunTallySnapshot {
  return state.tally;
}

/** The collected pickups for the loot toast (`08` §16.4); the tally's own array. */
export function selectLootFeed(state: RunUiState): readonly LootFeedEntry[] {
  return state.tally.lootFeed;
}

/** H13: the player's live status counts (`08` §6.2 note); the tally's own array. */
export function selectStatuses(state: RunUiState): readonly StatusCount[] {
  return state.tally.statuses;
}

/** The minimap (`R-28.16`), or `null` before the run owner's first publish. */
export function selectMinimap(state: RunUiState): MinimapView | null {
  return state.minimap;
}
