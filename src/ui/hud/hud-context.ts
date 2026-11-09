/**
 * `ui/hud/hud-context` — what the run UI root hands every HUD widget once: the strings of the
 * active locale and the ultimate's key from the `08` §10.2 binding table. The root resolves
 * both, so no HUD widget subscribes to settings or reads the binding table itself.
 */

import { createContext, useContext } from "react";
import { DEFAULT_LOCALE, type Locale } from "../root/kit";
import { HUD_STRINGS, type HudStrings } from "./hud-strings";

export interface HudEnv {
  readonly locale: Locale;
  readonly strings: HudStrings;
  /** The ultimate's keycap label (`R-5.15`, `08` §10.2); `""` when no binding is known. */
  readonly ultimateKey: string;
}

export const HudEnvContext = createContext<HudEnv>({
  locale: DEFAULT_LOCALE,
  strings: HUD_STRINGS,
  ultimateKey: "",
});

/** The HUD strings of the active locale. */
export function useHudStrings(): HudStrings {
  return useContext(HudEnvContext).strings;
}

/** The ultimate's keycap label. */
export function useUltimateKey(): string {
  return useContext(HudEnvContext).ultimateKey;
}

/** The active locale, for the HUD's `lang` attribute (CJK fonts, no uppercase). */
export function useHudLocale(): Locale {
  return useContext(HudEnvContext).locale;
}
