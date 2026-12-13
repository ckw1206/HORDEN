/**
 * `ui/store` — the Zustand view-model store the React UI reads (`08` §3.4, §6.1;
 * `10-modules.md` §3.2). L5.
 *
 * The store holds the latest {@link UiProjection} and, once a run has ended, the
 * {@link RunResultSummary}. It is a plain vanilla store: nothing in `ui` imports `sim`
 * (IR-5), and the caller that owns the frame loop (`app/run`) pushes into it at most once
 * per rendered frame, so React re-renders at the projection's cadence and never per tick
 * (`08` §6.3). Components subscribe through the selectors in `./selectors`.
 *
 * A pushed projection is treated as immutable: publish a fresh object rather than
 * mutating the one already stored, or a selector that returns a nested object
 * (`choice`) will not see the change.
 */

import { createStore, type StoreApi } from "zustand/vanilla";
import type { DefenseUiView, RunResultSummary, UiProjection } from "@/core/contracts";
import { EMPTY_REACTIONS, type HudReactions, type PresentationHold } from "./reactions";
import type { MinimapView } from "./minimap";
import { EMPTY_RUN_TALLY, type RunTallySnapshot } from "./run-tally";

/** What the store holds and the setters that change it. */
export interface RunUiState {
  /** The latest throttled projection, or `null` before the first publish. */
  readonly projection: UiProjection | null;
  /** The finished run's figures, or `null` while a run is in progress. */
  readonly result: RunResultSummary | null;
  /** The F2 build and run-stat figures (`08` §8.1), published by the run owner once per frame. */
  readonly tally: RunTallySnapshot;
  /** The run's dash style key (`R-21.2`), for the dash pips' icon (`08` §16.4); `null` with no class. */
  readonly dashStyle: string | null;
  /**
   * What the presentation is holding back for a beat (`R-28.9`, `R-28.12`): the upgrade overlay
   * after a level-up, the results screen after the run's last frame. The sim's phase is already
   * the new one; the overlay waits for this to go back to `"none"`.
   */
  readonly hold: PresentationHold;
  /** The HUD reactions (`R-28.13`), published by the run owner when one changes. */
  readonly reactions: HudReactions;
  /** The minimap (`R-28.16`), published by the run owner when it changes; `null` before the first. */
  readonly minimap: MinimapView | null;
  setMinimap(minimap: MinimapView | null): void;
  /** D-682: the goddess defense view; `null` outside a defense run. */
  readonly defense: DefenseUiView | null;
  setDefense(defense: DefenseUiView | null): void;
  setHold(hold: PresentationHold): void;
  setReactions(reactions: HudReactions): void;
  setDashStyle(dashStyle: string | null): void;
  /** Replace the projection. Called by the frame owner, at most once per frame. */
  setProjection(projection: UiProjection): void;
  /** Hand over (or clear) the run-end figures. */
  setResult(result: RunResultSummary | null): void;
  /**
   * Replace the projection and hand over the run-end figures in one update, so the results
   * screen (which opens on the projection's phase) never renders without them.
   */
  setProjectionAndResult(projection: UiProjection, result: RunResultSummary): void;
  /** Replace the F2 figures. A same-object call is a no-op for subscribers. */
  setTally(tally: RunTallySnapshot): void;
  /** Back to the empty state, for a fresh run (`08` §8.5). */
  reset(): void;
}

/** The store handle stage 3 creates and passes to `mountRunUi`. */
export type RunUiStore = StoreApi<RunUiState>;

/** Optional starting contents, for fixtures and for a store created mid-run. */
export interface RunUiSeed {
  readonly projection?: UiProjection;
  readonly result?: RunResultSummary;
  readonly tally?: RunTallySnapshot;
  readonly dashStyle?: string;
  readonly hold?: PresentationHold;
  readonly reactions?: HudReactions;
  readonly minimap?: MinimapView;
}

/** Create an empty store, or one seeded with a projection and/or a result. */
export function createRunUiStore(seed: RunUiSeed = {}): RunUiStore {
  return createStore<RunUiState>()((set) => ({
    projection: seed.projection ?? null,
    result: seed.result ?? null,
    tally: seed.tally ?? EMPTY_RUN_TALLY,
    dashStyle: seed.dashStyle ?? null,
    hold: seed.hold ?? "none",
    reactions: seed.reactions ?? EMPTY_REACTIONS,
    minimap: seed.minimap ?? null,
    setMinimap: (minimap) => set({ minimap }),
    defense: null,
    setDefense: (defense) => set({ defense }),
    setHold: (hold) => set((state) => (state.hold === hold ? state : { hold })),
    setReactions: (reactions) => set({ reactions }),
    setDashStyle: (dashStyle) => set({ dashStyle }),
    setProjection: (projection) => set({ projection }),
    setResult: (result) => set({ result }),
    setProjectionAndResult: (projection, result) => set({ projection, result }),
    setTally: (tally) => set((state) => (state.tally === tally ? state : { tally })),
    reset: () =>
      set({
        projection: null,
        result: null,
        tally: EMPTY_RUN_TALLY,
        dashStyle: null,
        hold: "none",
        reactions: EMPTY_REACTIONS,
        minimap: null,
        defense: null,
      }),
  }));
}
