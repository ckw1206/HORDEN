/**
 * `app/run/start-game` — the production entry's mount: the real browser seams around
 * {@link createGame}. L6.
 *
 * A browser that cannot start the game (no WebGL, invalid content) gets one plain, truthful
 * message in place of a dead page; the error is rethrown to the console so it is not hidden.
 */

import { createInputService } from "@/services/input";
import { createRunRenderer } from "@/render/scene";
import { createGame, type Game, type GameDeps } from "./game";
import { newRunSeed } from "./run-seed";

/** Copy shown when the game cannot start. */
export const START_FAILURE_MESSAGE =
  "HORDEN could not start in this browser: WebGL is unavailable.";

/** The real browser seams. */
export function browserGameDeps(): GameDeps {
  return {
    createRenderer: createRunRenderer,
    createInput: createInputService,
    newSeed: () => newRunSeed(),
    requestFrame: (callback) => requestAnimationFrame(callback),
    cancelFrame: (token) => cancelAnimationFrame(token),
  };
}

/** Start the game in `root`, or show the failure message and return `null`. */
export function startGame(root: HTMLElement, deps: GameDeps = browserGameDeps()): Game | null {
  try {
    return createGame(root, deps);
  } catch (error) {
    const message = root.ownerDocument.createElement("p");
    message.setAttribute("role", "alert");
    message.setAttribute("data-testid", "start-failure");
    message.style.cssText =
      'margin:0;padding:24px;color:#eef2e6;font:16px/1.35 system-ui,"Segoe UI",Roboto,sans-serif';
    message.textContent = START_FAILURE_MESSAGE;
    root.appendChild(message);
    console.error(error);
    return null;
  }
}
