/**
 * `ui/overlays/results/results-actions` — the results screen's handlers (`08` §8.4, §8.5).
 * Retry starts a genuinely new run through `bridge.restartRun()`, Camp leaves through
 * `bridge.quitToMenu()`, and Keep progress asks the one conversion of the current run
 * through `bridge.keepProgress()`. Each fires once: a held `Enter` on a focused button
 * repeats `click`, and one request is all the screen sends.
 */

import type { RunUiBridge } from "@/core/contracts";
import { keyBinds, padBinds } from "@/services/input";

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

/** The slice of a `KeyboardEvent` the results keys read. */
export interface ResultsKeyEvent {
  readonly key: string;
  readonly code: string;
  readonly repeat: boolean;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
  readonly metaKey: boolean;
  /** The key landed on a focused button, whose own `Enter`/`Space` activation applies. */
  readonly onButton: boolean;
  preventDefault(): void;
}

/** What the results keys may act on. */
export interface ResultsKeyContext {
  /** The reveal has finished (`08` §8.4). */
  readonly finished: boolean;
  /** Keep progress? is on offer: the guest path, not yet kept or requested. */
  readonly canKeep: boolean;
  readonly actions: ResultsActions;
  /** Jump the reveal to its end. */
  skip(): void;
}

/**
 * The Results keys (UI v2 §6, `08` §10.2). While the reveal plays, any key only advances it:
 * advancing never activates an action. Once finished, the `retry`, `keep` (guest path) and `camp`
 * keys of the bindings table run their actions (by default `R`, `K` and `Esc`, R-33.6); these match the physical key position (`code`), so
 * a layout's produced character never changes them. No Numpad key fires a result action;
 * `NumpadEnter` only joins `Enter`/`Space` in staying the browser's on a focused button.
 * Rising edge only; never a chord (`08` §10.6, §10.8). `Tab` stays the browser's.
 */
export function handleResultsKey(event: ResultsKeyEvent, ctx: ResultsKeyContext): boolean {
  if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return false;
  if (event.code === "Tab") return false;
  const activation =
    event.code === "Enter" || event.code === "NumpadEnter" || event.code === "Space";
  if (!ctx.finished) {
    if (activation && event.onButton) return false;
    event.preventDefault();
    ctx.skip();
    return true;
  }
  if (keyBinds("retry", event.code)) {
    event.preventDefault();
    ctx.actions.restart();
    return true;
  }
  if (keyBinds("keep", event.code) && ctx.canKeep) {
    event.preventDefault();
    ctx.actions.keepProgress();
    return true;
  }
  if (keyBinds("camp", event.code)) {
    event.preventDefault();
    ctx.actions.mainMenu();
    return true;
  }
  return false;
}

/**
 * Handle one pad press (a standard-mapping button index, R-33.10). While the reveal plays any
 * button only advances it; once finished the `retry`, `keep` (guest path) and `camp` buttons of
 * the table run their actions (`08` §10.2). Returns whether the press did something.
 */
export function handleResultsPad(button: number, ctx: ResultsKeyContext): boolean {
  if (!ctx.finished) {
    ctx.skip();
    return true;
  }
  if (padBinds("retry", button)) {
    ctx.actions.restart();
    return true;
  }
  if (padBinds("keep", button) && ctx.canKeep) {
    ctx.actions.keepProgress();
    return true;
  }
  if (padBinds("camp", button)) {
    ctx.actions.mainMenu();
    return true;
  }
  return false;
}
