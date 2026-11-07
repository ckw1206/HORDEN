/**
 * `app/run/pause-notice` — the paused state's one control. L6.
 *
 * Leaving pointer lock pauses the run (`08` §10.3), so a paused run needs a way back that
 * is a real user gesture: a click on Resume resumes and re-requests the lock (`08` §8.1,
 * §10.3). The full pause menu (settings, build inspector, exit) is not part of this phase;
 * this notice is only the resume affordance, and it exists in the page only while the
 * session is paused.
 */

import { FALLBACK_COLORS } from "@/app/fallback-colors";

/** Copy for the notice. */
export const PAUSE_NOTICE_STRINGS = {
  title: "Paused",
  resume: "Resume",
} as const;

/** The mounted notice. */
export interface PauseNotice {
  /** Show the notice while `paused`, remove it otherwise. */
  setPaused(paused: boolean): void;
  /** Remove the notice for good. */
  dispose(): void;
}

const PANEL_STYLE =
  "position:absolute;inset:0;z-index:20;display:flex;flex-direction:column;align-items:center;" +
  `justify-content:center;gap:16px;background:${FALLBACK_COLORS.scrim};color:${FALLBACK_COLORS.text};` +
  'font:16px/1.35 system-ui,"Segoe UI",Roboto,sans-serif';

const BUTTON_STYLE =
  `cursor:pointer;padding:9px 18px;border:1px solid ${FALLBACK_COLORS.buttonBorder};border-radius:4px;` +
  `background:${FALLBACK_COLORS.control};color:${FALLBACK_COLORS.text};font:inherit;font-weight:700`;

/** Mount the notice's controller into `root`. `onResume` runs on a Resume click. */
export function mountPauseNotice(root: HTMLElement, onResume: () => void): PauseNotice {
  const doc = root.ownerDocument;
  let panel: HTMLElement | null = null;

  function show(): void {
    if (panel !== null) return;
    const element = doc.createElement("div");
    element.setAttribute("data-testid", "pause-notice");
    element.setAttribute("role", "dialog");
    element.setAttribute("aria-label", PAUSE_NOTICE_STRINGS.title);
    element.style.cssText = PANEL_STYLE;

    const title = doc.createElement("h2");
    title.textContent = PAUSE_NOTICE_STRINGS.title;
    title.style.cssText = "margin:0;font-size:1.8em;letter-spacing:.04em";

    const button = doc.createElement("button");
    button.type = "button";
    button.setAttribute("data-testid", "pause-resume");
    button.textContent = PAUSE_NOTICE_STRINGS.resume;
    button.style.cssText = BUTTON_STYLE;
    button.addEventListener("click", onResume);

    element.append(title, button);
    root.appendChild(element);
    button.focus();
    panel = element;
  }

  function hide(): void {
    panel?.remove();
    panel = null;
  }

  return {
    setPaused(paused: boolean): void {
      if (paused) show();
      else hide();
    },
    dispose: hide,
  };
}
