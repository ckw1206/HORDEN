/**
 * `ui/hud/hud-context` — what the run UI root hands every HUD widget once: the strings of the
 * active locale and the ultimate's key from the `08` §10.2 binding table. The root resolves
 * both, so no HUD widget subscribes to settings or reads the binding table itself.
 */

import { createContext, useContext } from "react";
import { HUD_STRINGS, type HudStrings } from "./hud-strings";

export interface HudEnv {
  readonly strings: HudStrings;
  /** The ultimate's keycap label (`R-5.15`, `08` §10.2); `""` when no binding is known. */
  readonly ultimateKey: string;
}

export const HudEnvContext = createContext<HudEnv>({ strings: HUD_STRINGS, ultimateKey: "" });

/** The HUD strings of the active locale. */
export function useHudStrings(): HudStrings {
  return useContext(HudEnvContext).strings;
}

/** The ultimate's keycap label. */
export function useUltimateKey(): string {
  return useContext(HudEnvContext).ultimateKey;
}
