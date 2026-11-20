/**
 * `ui/hud/hud-context` — what the run UI root hands every HUD widget once: the strings of the
 * active locale. The root resolves it, so no HUD widget subscribes to settings. Keys are drawn
 * by `InputPrompt`, not by the HUD (R-33.11).
 */

import { createContext, useContext } from "react";
import { DEFAULT_LOCALE, type Locale } from "../root/kit";
import { HUD_STRINGS, type HudStrings } from "./hud-strings";

export interface HudEnv {
  readonly locale: Locale;
  readonly strings: HudStrings;
}

export const HudEnvContext = createContext<HudEnv>({
  locale: DEFAULT_LOCALE,
  strings: HUD_STRINGS,
});

/** The HUD strings of the active locale. */
export function useHudStrings(): HudStrings {
  return useContext(HudEnvContext).strings;
}

/** The active locale, for the HUD's `lang` attribute (CJK fonts, no uppercase). */
export function useHudLocale(): Locale {
  return useContext(HudEnvContext).locale;
}
