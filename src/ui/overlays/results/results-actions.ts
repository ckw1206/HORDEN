/**
 * `ui/overlays/results/results-actions` — the results screen's handlers (`08` §8.4, §8.5).
 * Retry starts a genuinely new run through `bridge.restartRun()`, Main Menu leaves through
 * `bridge.quitToMenu()`, and Keep progress asks the one conversion of the current run
 * through `bridge.keepProgress()`. Each fires once: a held `Enter` on a focused button
 * repeats `click`, and one request is all the screen sends.
 */

import type { RunUiBridge } from "@/core/contracts";

/** What the results screen's buttons do. */
export interface ResultsActions {
  restart(): void;
  mainMenu(): void;
  keepProgress(): void;
}

/** Build the handlers for one results screen. */
export function createResultsActions(bridge: RunUiBridge): ResultsActions {
  let restarted = false;
  let left = false;
  let kept = false;
  return {
    restart() {
      if (restarted) return;
      restarted = true;
      bridge.restartRun();
    },
    mainMenu() {
      if (left) return;
      left = true;
      bridge.quitToMenu();
    },
    keepProgress() {
      if (kept) return;
      kept = true;
      bridge.keepProgress();
    },
  };
}
