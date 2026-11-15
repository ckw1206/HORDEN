/**
 * `ui/overlays/pause/pause-actions` — the pause menu's handlers (`08` §8.1). Resume is the
 * user gesture that re-locks the pointer, so it runs inside the click that calls it
 * (`08` §10.3). Exit run only opens the confirm step; the one call that ends the run is
 * `confirmExit`, and it fires once.
 */

import type { RunUiBridge } from "@/core/contracts";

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
 * `Esc` goes back one step, and resumes from the top step; `P` resumes (`08` §8.2, §10.2).
 * Rising edge only, and never with a chord held (`08` §10.6, §10.8). Returns whether it
 * handled the key.
 */
export function handlePauseKey(
  event: PauseKeyEvent,
  step: PauseStep,
  actions: PauseActions,
): boolean {
  if (event.repeat || event.ctrlKey || event.altKey || event.metaKey) return false;
  if (event.code === "Escape") {
    event.preventDefault();
    if (step === "settings") actions.closeSettings();
    else if (step === "confirm") actions.cancelExit();
    else actions.resume();
    return true;
  }
  if (event.code === "KeyP" && step === "menu") {
    event.preventDefault();
    actions.resume();
    return true;
  }
  return false;
}
