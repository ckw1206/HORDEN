/**
 * `ui/store/input-store` — what the prompts need to know about the input method (R-33.11,
 * `08` §10.4). L5. One app-lifetime vanilla Zustand store: the composition root (`app/shell`)
 * writes it when the active method, the pad or the locale changes, and every prompt reads it.
 * It changes only on a method switch, a pad change or a family choice, never per frame
 * (charter §6.4).
 */

import { createStore } from "zustand/vanilla";
import { useSyncExternalStore } from "react";
import type { UiLocale } from "@/core/contracts";
import { ACTION_BINDINGS, type ActionBinding, type ActionId } from "@/services/input";
import type { InputMethod, PadGlyphFamily } from "@/services/input";

/** The glyph style setting: `auto` follows the pad, the rest are fixed (R-33.9). */
export type GlyphStyle = "auto" | PadGlyphFamily;

export interface InputStoreState {
  readonly method: InputMethod;
  /** The family `Auto` picks for the active pad; `letters` while none is known. */
  readonly detectedFamily: PadGlyphFamily;
  readonly glyphStyle: GlyphStyle;
  readonly padName: string | null;
  readonly padConnected: boolean;
  /** The active pad went away during a live run on the pad: the pause menu says so. */
  readonly padLost: boolean;
  /** A pad is connected but its layout is not the standard one, so it is listed and never used (R-33.2). */
  readonly padUnsupported: boolean;
  /** The page is not a secure context, where browsers expose no pad (R-33.2). */
  readonly padInsecure: boolean;
  readonly bindings: Readonly<Record<ActionId, ActionBinding>>;
  readonly locale: UiLocale;
}

const INITIAL: InputStoreState = {
  method: "keyboard-mouse",
  detectedFamily: "letters",
  glyphStyle: "auto",
  padName: null,
  padConnected: false,
  padLost: false,
  padUnsupported: false,
  padInsecure: false,
  bindings: ACTION_BINDINGS,
  locale: "en-US",
};

export const inputStore = createStore<InputStoreState>()(() => INITIAL);

/** Merge a patch; the shell's one writer. */
export function patchInput(patch: Partial<InputStoreState>): void {
  inputStore.setState(patch);
}

/** Put the store back to its defaults (a test seam). */
export function resetInputStore(): void {
  inputStore.setState(INITIAL, true);
}

/** The family a prompt draws now: the style when fixed, else the detected one. */
export function activeFamily(state: InputStoreState): PadGlyphFamily {
  return state.glyphStyle === "auto" ? state.detectedFamily : state.glyphStyle;
}

/** Read the input store from a component. */
export function useInput<T>(selector: (state: InputStoreState) => T): T {
  // The server snapshot reads the live state too (zustand's own hook would read the initial one).
  const read = (): T => selector(inputStore.getState());
  return useSyncExternalStore(inputStore.subscribe, read, read);
}
