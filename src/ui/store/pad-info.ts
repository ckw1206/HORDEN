/**
 * `ui/store/pad-info` — the Controls panel's read-only controller readout (R-33.18). L5. The
 * shell's pad pump publishes one entry per visible pad, at most once per frame and only while
 * a readout is mounted and a value it shows has changed; the readout subscribes while mounted.
 * It is local to the page: nothing here is sent anywhere.
 */

import { useSyncExternalStore } from "react";
import type { PadLayout } from "@/services/input";

/** One visible pad as the readout shows it. */
export interface PadInfo {
  readonly index: number;
  readonly id: string;
  /** The browser's `mapping`; the empty string is shown as "none". */
  readonly mapping: string;
  readonly axisCount: number;
  readonly buttonCount: number;
  readonly layout: PadLayout;
  /** Raw axes 0 to 3, rounded to hundredths. */
  readonly axes: readonly number[];
  /** Raw pressed buttons, bit = the browser's index. */
  readonly pressedMask: number;
}

const EMPTY: readonly PadInfo[] = [];
let current: readonly PadInfo[] = EMPTY;
const listeners: (() => void)[] = [];

/** Replace the readout's pads. */
export function publishPadInfo(pads: readonly PadInfo[]): void {
  current = pads;
  for (let i = listeners.length - 1; i >= 0; i -= 1) listeners[i]?.();
}

export function getPadInfo(): readonly PadInfo[] {
  return current;
}

/** True while a readout is mounted, so the pump builds entries only then. */
export function padInfoWatched(): boolean {
  return listeners.length > 0;
}

export function subscribePadInfo(listener: () => void): () => void {
  listeners.push(listener);
  return () => {
    const at = listeners.indexOf(listener);
    if (at >= 0) listeners.splice(at, 1);
    // A readout mounted later must not draw these pads before the pump's next publish.
    if (listeners.length === 0) current = EMPTY;
  };
}

/** Read the readout's pads from a component. */
export function usePadInfo(): readonly PadInfo[] {
  return useSyncExternalStore(subscribePadInfo, getPadInfo, getPadInfo);
}
