/**
 * `app/shell/notices` — the strip of non-blocking player-facing lines (`08` §7.5's class,
 * `12` §7.3). L6.
 *
 * The save and settings services produce lines the player must be told (a recovered backup, a
 * refused newer save, a settings reset, a run that could not start). The hub and run UIs carry
 * no surface for them, so the shell shows each in one fixed strip above whichever screen is
 * up. The strip starts below the hub's top bar, so a standing line never covers the tabs and
 * the hub stays navigable (`08` §13); during a run it sits at the top centre over the HUD. A
 * line is dismissed by its button and never blocks input; an identical line already
 * showing is not repeated, and a line given a `key` replaces the one showing under that key.
 */

import { FALLBACK_COLORS } from "@/app/fallback-colors";
import { HUB_TOPBAR_HEIGHT_PX } from "@/ui";

/** How one line is shown. */
export interface NoticeOptions {
  /** The language of `text`, set as the message's `lang`; absent, the page's applies. */
  readonly lang?: string;
  /** A line showing under the same key is removed first, so a newer line replaces it. */
  readonly key?: string;
}

/** The mounted strip. */
export interface Notices {
  /** Show `text` unless the same line is already showing. */
  notify(text: string, options?: NoticeOptions): void;
  /** Remove the strip. */
  dispose(): void;
}

/** The space between the hub's top bar and the strip, CSS px. */
const STRIP_GAP_PX = 8;

const STRIP_STYLE =
  // The hub zooms by `--hz-hub-scale` (set on the page root by the hub shell), so its top bar is that much taller.
  `position:fixed;top:calc(${HUB_TOPBAR_HEIGHT_PX}px * var(--hz-hub-scale, 1) + ${STRIP_GAP_PX}px);left:50%;` +
  "transform:translateX(-50%);z-index:40;display:flex;" +
  "flex-direction:column;gap:6px;max-width:min(92vw,640px);pointer-events:none;" +
  'font:14px/1.35 system-ui,"Segoe UI",Roboto,sans-serif';

const LINE_STYLE =
  `display:flex;gap:12px;align-items:center;padding:8px 12px;border-radius:4px;` +
  `background:${FALLBACK_COLORS.panel};color:${FALLBACK_COLORS.text};` +
  `border:1px solid ${FALLBACK_COLORS.border};pointer-events:auto`;

const DISMISS_STYLE =
  `cursor:pointer;padding:2px 8px;border:1px solid ${FALLBACK_COLORS.buttonBorder};border-radius:4px;` +
  `background:${FALLBACK_COLORS.control};color:${FALLBACK_COLORS.text};font:inherit`;

/** The Dismiss button's label by the line's language; a line with no language, or any other, reads English. */
function dismissLabel(lang: string | undefined): string {
  return lang !== undefined && lang.startsWith("zh") ? "關閉" : "Dismiss";
}

/** Mount the strip into `root`. */
export function mountNotices(root: HTMLElement): Notices {
  const doc = root.ownerDocument;
  const strip = doc.createElement("div");
  strip.setAttribute("data-testid", "app-notices");
  strip.setAttribute("role", "status");
  strip.setAttribute("aria-live", "polite");
  strip.style.cssText = STRIP_STYLE;
  root.appendChild(strip);

  return {
    notify(text, options) {
      const key = options?.key;
      for (const child of Array.from(strip.children)) {
        if (child.getAttribute("data-notice-text") === text) return;
        if (key !== undefined && child.getAttribute("data-notice-key") === key) child.remove();
      }
      const line = doc.createElement("div");
      line.setAttribute("data-testid", "app-notice");
      line.setAttribute("data-notice-text", text);
      if (key !== undefined) line.setAttribute("data-notice-key", key);
      line.style.cssText = LINE_STYLE;
      const message = doc.createElement("span");
      if (options?.lang !== undefined) message.lang = options.lang;
      message.textContent = text;
      const dismiss = doc.createElement("button");
      dismiss.type = "button";
      dismiss.textContent = dismissLabel(options?.lang);
      dismiss.style.cssText = DISMISS_STYLE;
      dismiss.addEventListener("click", () => line.remove());
      line.append(message, dismiss);
      strip.appendChild(line);
    },
    dispose() {
      strip.remove();
    },
  };
}
