/**
 * `ui/overlays/results/results-actions` — the results screen's handler (`08` §8.5).
 * Retry starts a genuinely new run through `bridge.restartRun()`. It fires once: a held
 * `Enter` on the focused button repeats `click`, and one restart is all the screen sends.
 */

import type { RunUiBridge } from "@/core/contracts";

/** What the results screen's button does. */
export interface ResultsActions {
  restart(): void;
}

/** Build the handler for one results screen. */
export function createResultsActions(bridge: RunUiBridge): ResultsActions {
  let sent = false;
  return {
    restart() {
      if (sent) return;
      sent = true;
      bridge.restartRun();
    },
  };
}
