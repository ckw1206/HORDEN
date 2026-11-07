/**
 * `app/run/game` — the page's game: the DOM around the run driver (`08` §3.2). L6.
 *
 * One page holds one {@link Game}: a focusable host element that holds the canvas and takes
 * input, the run UI mounted once over it, the paused state's resume control, and the
 * {@link RunDriver} that builds and steps the live run. The run UI and the pause notice
 * outlive a run; a Retry disposes the run and builds the next one behind them.
 */

import { createRunUiStore, mountRunUi, type RunUiHandle, type RunUiStore } from "@/ui";
import { mountPauseNotice, type PauseNotice } from "./pause-notice";
import { createRunDriver, type RunDriverDeps } from "./run-driver";
import { showStartFailure } from "./start-failure";

/** The browser seams a {@link Game} is built from. */
export interface GameDeps extends RunDriverDeps {
  /** The reduce-motion setting the UI honours (`08` §12.3). Absent means motion is on. */
  readonly reduceMotion?: boolean;
}

/** A started game. */
export interface Game {
  /** Stop the run, release every resource and remove everything the game mounted. */
  dispose(): void;
}

/**
 * Build the game in `root`. `root` is sized by the page; the host fills it, the renderer's
 * canvas fills the host and the run UI overlays both. Throws if the content fails
 * validation or the renderer cannot start, leaving `root` as it was. A later Retry that cannot
 * build its run tears the game down and shows the same failure message the first start would
 * (`./start-failure`), rather than leaving an empty page.
 */
export function createGame(root: HTMLElement, deps: GameDeps): Game {
  const doc = root.ownerDocument;

  // The element that receives key focus and the pointer-lock request, and holds the canvas.
  const host = doc.createElement("div");
  host.setAttribute("data-game-host", "");
  host.tabIndex = 0;
  root.appendChild(host);

  const store: RunUiStore = createRunUiStore();
  let torndown = false;
  let failureMessage: HTMLElement | null = null;
  const driver = createRunDriver(host, store, {
    ...deps,
    onRestartFailure: (error) => {
      teardown();
      failureMessage = showStartFailure(root, error);
    },
  });
  const ui: RunUiHandle = mountRunUi(
    root,
    store,
    driver.bridge,
    deps.reduceMotion === undefined ? {} : { reduceMotion: deps.reduceMotion },
  );
  const notice: PauseNotice = mountPauseNotice(root, () => {
    driver.bridge.resume();
    // The click is the user gesture that re-locks the pointer (`08` §10.3).
    driver.requestPointerLock();
  });
  const unsubscribe = store.subscribe((state) => {
    notice.setPaused(state.projection?.phase === "PAUSED");
  });
  const onVisibility = (): void => driver.onVisibilityChange(doc.hidden);
  doc.addEventListener("visibilitychange", onVisibility);

  function teardown(): void {
    if (torndown) return;
    torndown = true;
    failureMessage?.remove();
    failureMessage = null;
    doc.removeEventListener("visibilitychange", onVisibility);
    unsubscribe();
    driver.dispose();
    notice.dispose();
    ui.unmount();
    host.remove();
  }

  try {
    driver.start();
  } catch (error) {
    // A game that cannot start leaves the page as it found it.
    teardown();
    throw error;
  }

  return { dispose: teardown };
}
