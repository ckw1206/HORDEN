/**
 * `ui/store/menu-press` — where the pad's menu presses reach the in-run overlays (R-33.10).
 * L5. The run's input service reports a mask of pressed buttons (bit = standard-mapping index)
 * each frame the phase is not live; the composition root publishes it here, and the overlay on
 * screen subscribes while it is mounted. The overlays never see a device or a raw pad state.
 * A tab strip subscribes to the tab steps the bumpers ask for instead (R-33.17).
 */

import { forEachPress, padTabStep } from "@/services/input";

type Listener = (buttons: number) => void;

const listeners: Listener[] = [];

/** Hand a press mask to every subscribed overlay. */
export function publishMenuPress(buttons: number): void {
  // Walk by index from the end with no copy. A handler removes only its own entry (its overlay
  // closed on the press), which never moves an entry still to be visited.
  for (let i = listeners.length - 1; i >= 0; i -= 1) listeners[i]?.(buttons);
}

/** R-33.17: subscribe a tab strip to the bumpers' tab steps (-1 previous, 1 next); returns the unsubscribe. */
export function subscribeTabStep(listener: (step: -1 | 1) => void): () => void {
  const onButton = (button: number): void => {
    const step = padTabStep(button);
    if (step !== 0) listener(step);
  };
  return subscribeMenuPress((buttons) => forEachPress(buttons, onButton));
}

/** Subscribe an overlay's handler; returns the unsubscribe. */
export function subscribeMenuPress(listener: Listener): () => void {
  listeners.push(listener);
  return () => {
    const at = listeners.indexOf(listener);
    if (at >= 0) listeners.splice(at, 1);
  };
}
