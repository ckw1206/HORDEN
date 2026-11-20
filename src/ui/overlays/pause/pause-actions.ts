/**
 * `ui/overlays/pause/pause-actions` — the pause menu's handlers (`08` §8.1). Resume is the
 * user gesture that re-locks the pointer, so it runs inside the click that calls it
 * (`08` §10.3). Exit run only opens the confirm step; the one call that ends the run is
 * `confirmExit`, and it fires once.
 */

import type { RunUiBridge } from "@/core/contracts";
import { keyBinds, padBinds, padTabStep } from "@/services/input";

/** The step the menu shows. */
export type PauseStep = "menu" | "settings" | "confirm";

/** What the pause menu's controls do. */
export interface PauseActions {
  resume(): void;
  openSettings(): void;
  closeSettings(): void;
  /** Ask to leave the run; does not touch the bridge. */
  askExit(): void;
  cancelExit(): void;
  /** The confirmed abandon: `bridge.abandonRun()`, once. */
  confirmExit(): void;
}

/** Build the handlers for one pause menu; `setStep` moves between the menu's steps. */
export function createPauseActions(
  bridge: RunUiBridge,
  setStep: (step: PauseStep) => void,
): PauseActions {
  let resumed = false;
  let abandoned = false;
  return {
    resume() {
      if (resumed) return;
      resumed = true;
      bridge.resume();
    },
    openSettings: () => setStep("settings"),
    closeSettings: () => setStep("menu"),
    askExit: () => setStep("confirm"),
    cancelExit: () => setStep("menu"),
    confirmExit() {
      if (abandoned) return;
      abandoned = true;
      bridge.abandonRun();
    },
  };
}

/** The slice of a `KeyboardEvent` the pause keys read. */
export interface PauseKeyEvent {
  readonly key: string;
  readonly code: string;
  readonly repeat: boolean;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
  readonly metaKey: boolean;
  preventDefault(): void;
}

/**
 * The `back` key (by default `Esc`) goes back one step, and resumes from the top step; the
 * `pause` keys other than it (by default `P`) resume from the top step (`08` §8.2, §10.2). Both
 * are read from the bindings table (R-33.6). Rising edge only, and never with a chord held
 * (`08` §10.6, §10.8). Returns whether it handled the key.
 */
export function handlePauseKey(
  event: PauseKeyEvent,
  step: PauseStep,
  actions: PauseActions,
): boolean {
  if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return false;
  if (keyBinds("back", event.code)) {
    event.preventDefault();
    if (step === "settings") actions.closeSettings();
    else if (step === "confirm") actions.cancelExit();
    else actions.resume();
    return true;
  }
  if (keyBinds("pause", event.code) && step === "menu") {
    event.preventDefault();
    actions.resume();
    return true;
  }
  return false;
}

/** What the pause menu's pad handler can do to the controls on screen. */
export interface PauseFocus {
  /** Move focus one control along `delta` (-1 previous, 1 next) inside the step on screen; no wrap. */
  move(delta: -1 | 1): void;
  /** Activate the focused control (the pad's confirm). Nothing happens on a range input. */
  activate(): void;
  /**
   * Step the focused range input by its own step along `delta`, as an arrow key would; returns
   * whether a range had focus (and so took the press).
   */
  step(delta: -1 | 1): boolean;
  /** Switch the inspector tab along `delta` (R-33.17), wrapping. */
  tab?(delta: -1 | 1): void;
}

/**
 * Handle one pad press (a standard-mapping button index, R-33.10). Start resumes from the top
 * step, as `P` does (R-33.2 starts the pause on the same button); `back` goes back one step or
 * resumes, as `Esc` does; `confirm` activates the focused control; the d-pad and the left stick
 * move focus. Returns whether it handled the press.
 */
export function handlePausePad(
  button: number,
  step: PauseStep,
  actions: PauseActions,
  focus: PauseFocus,
): boolean {
  if (padBinds("back", button)) {
    if (step === "settings") actions.closeSettings();
    else if (step === "confirm") actions.cancelExit();
    else actions.resume();
    return true;
  }
  if (padBinds("pause", button) && step === "menu") {
    actions.resume();
    return true;
  }
  // R-33.17: the bumpers switch the top step's tabs; Settings switches its own sections.
  const tabStep = padTabStep(button);
  if (tabStep !== 0 && step === "menu" && focus.tab !== undefined) {
    focus.tab(tabStep);
    return true;
  }
  if (padBinds("confirm", button)) {
    focus.activate();
    return true;
  }
  if (padBinds("navLeft", button) && focus.step(-1)) return true;
  if (padBinds("navRight", button) && focus.step(1)) return true;
  const previous = padBinds("navUp", button) || padBinds("navLeft", button);
  if (previous || padBinds("navDown", button) || padBinds("navRight", button)) {
    focus.move(previous ? -1 : 1);
    return true;
  }
  return false;
}
