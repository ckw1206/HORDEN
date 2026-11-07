/**
 * `app/run/start-failure` — the one message a page shows when the game cannot start or
 * cannot start the next run (no WebGL, invalid content). L6.
 *
 * The first start and a Retry both end here, so the player sees the same truthful message
 * whichever build step failed; the error is also written to the console so it is not hidden.
 */

import { FALLBACK_COLORS } from "@/app/fallback-colors";

/** Copy shown when the game cannot start. */
export const START_FAILURE_MESSAGE =
  "HORDEN could not start in this browser: WebGL is unavailable.";

/** Append the failure message to `root`, log `error`, and return the message element. */
export function showStartFailure(root: HTMLElement, error: unknown): HTMLElement {
  const message = root.ownerDocument.createElement("p");
  message.setAttribute("role", "alert");
  message.setAttribute("data-testid", "start-failure");
  message.style.cssText =
    `margin:0;padding:24px;color:${FALLBACK_COLORS.text};` +
    'font:16px/1.35 system-ui,"Segoe UI",Roboto,sans-serif';
  message.textContent = START_FAILURE_MESSAGE;
  root.appendChild(message);
  console.error(error);
  return message;
}
