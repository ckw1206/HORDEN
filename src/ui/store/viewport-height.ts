/**
 * `ui/store/viewport-height` — the window's height in CSS px as a React hook, re-read on every
 * resize. The run UI root and the settings panel read it to clamp the applied UI scale (`08`
 * §11.1).
 */

import { useSyncExternalStore } from "react";

const onResize = (notify: () => void): (() => void) => {
  window.addEventListener("resize", notify);
  return () => window.removeEventListener("resize", notify);
};
const readHeight = (): number => window.innerHeight;
/** Server rendering has no window, so nothing clamps there. */
const noHeight = (): number => Number.POSITIVE_INFINITY;

/** The viewport's height in CSS px, re-read on every window resize. */
export function useViewportHeight(): number {
  return useSyncExternalStore(onResize, readHeight, noHeight);
}

const readWidth = (): number => window.innerWidth;

/** The viewport's width in CSS px, re-read on every window resize (the hub's zoom reads it). */
export function useViewportWidth(): number {
  return useSyncExternalStore(onResize, readWidth, noHeight);
}
