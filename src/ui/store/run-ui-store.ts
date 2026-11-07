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
import type { RunResultSummary, UiProjection } from "@/core/contracts";

/** What the store holds and the setters that change it. */
export interface RunUiState {
  /** The latest throttled projection, or `null` before the first publish. */
  readonly projection: UiProjection | null;
  /** The finished run's figures, or `null` while a run is in progress. */
  readonly result: RunResultSummary | null;
  /** Replace the projection. Called by the frame owner, at most once per frame. */
  setProjection(projection: UiProjection): void;
  /** Hand over (or clear) the run-end figures. */
  setResult(result: RunResultSummary | null): void;
  /**
   * Replace the projection and hand over the run-end figures in one update, so the results
   * screen (which opens on the projection's phase) never renders without them.
   */
  setProjectionAndResult(projection: UiProjection, result: RunResultSummary): void;
  /** Back to the empty state, for a fresh run (`08` §8.5). */
  reset(): void;
}

/** The store handle stage 3 creates and passes to `mountRunUi`. */
export type RunUiStore = StoreApi<RunUiState>;

/** Optional starting contents, for fixtures and for a store created mid-run. */
export interface RunUiSeed {
  readonly projection?: UiProjection;
  readonly result?: RunResultSummary;
}

/** Create an empty store, or one seeded with a projection and/or a result. */
export function createRunUiStore(seed: RunUiSeed = {}): RunUiStore {
  return createStore<RunUiState>()((set) => ({
    projection: seed.projection ?? null,
    result: seed.result ?? null,
    setProjection: (projection) => set({ projection }),
    setResult: (result) => set({ result }),
    setProjectionAndResult: (projection, result) => set({ projection, result }),
    reset: () => set({ projection: null, result: null }),
  }));
}
