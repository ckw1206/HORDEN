/**
 * `app/run/start-game` — the production entry's mount: the real browser seams around
 * {@link createGame}. L6.
 *
 * A browser that cannot start the game (no WebGL, invalid content) gets one plain, truthful
 * message in place of a dead page (`./start-failure`); the error is logged so it is not hidden.
 */

import { createInputService } from "@/services/input";
import { createRunRenderer } from "@/render/scene";
import { createGame, type Game, type GameDeps } from "./game";
import { newRunSeed } from "./run-seed";
import { showStartFailure } from "./start-failure";

/** The real browser seams. */
export function browserGameDeps(): GameDeps {
  return {
    createRenderer: createRunRenderer,
    createInput: createInputService,
    newSeed: () => newRunSeed(),
    requestFrame: (callback) => requestAnimationFrame(callback),
    cancelFrame: (token) => cancelAnimationFrame(token),
    // Until P2 adds settings, the OS preference is the reduce-motion setting.
    reduceMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  };
}

/** Start the game in `root`, or show the failure message and return `null`. */
export function startGame(root: HTMLElement, deps: GameDeps = browserGameDeps()): Game | null {
  try {
    return createGame(root, deps);
  } catch (error) {
    showStartFailure(root, error);
    return null;
  }
}
