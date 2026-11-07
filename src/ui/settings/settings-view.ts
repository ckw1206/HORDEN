/**
 * `ui/settings/settings-view` — the panel's control set as data (`08` §11.1), and the
 * actions each live control runs. Every working control writes the store and then the
 * port; a disabled row has no action at all (`08` §2.4).
 */

import {
  CAM_SENSITIVITY_RANGE,
  type HubPort,
  type RunDifficulty,
  type SettingsModel,
  type UiScale,
} from "@/core/contracts";
import type { SettingsStore } from "../store/settings-store";
import { SETTINGS_STRINGS } from "./settings-strings";

/** The port surface the panel touches: the settings read and write, nothing else. */
export type SettingsPort = Pick<HubPort, "readSettings" | "writeSettings">;

// `R-4.2` — the range the slider offers is the contract's one definition.
export { CAM_SENSITIVITY_RANGE };

/** `08` §11.1 — the UI scale choices, in display order. */
export const UI_SCALE_CHOICES: readonly UiScale[] = [0.8, 1, 1.25, 1.5];

/** `R-11.5` — the difficulty choices, in display order. */
export const DIFFICULTY_CHOICES: readonly RunDifficulty[] = ["Easy", "Normal", "Hard"];

/** One disabled row of `08` §2.4: a control kind and its full visible label, no action. */
export interface DisabledRow {
  readonly id: string;
  readonly kind: "select" | "slider" | "toggle";
  readonly label: string;
}

/** The five disabled rows, in `08` §11.1 order. */
export const DISABLED_ROWS: readonly DisabledRow[] = [
  { id: "graphics", kind: "select", label: SETTINGS_STRINGS.graphics },
  { id: "master-volume", kind: "slider", label: SETTINGS_STRINGS.masterVolume },
  { id: "music-volume", kind: "slider", label: SETTINGS_STRINGS.musicVolume },
  { id: "sfx-volume", kind: "slider", label: SETTINGS_STRINGS.sfxVolume },
  { id: "damage-numbers", kind: "toggle", label: SETTINGS_STRINGS.damageNumbers },
];

/** What each working control calls. */
export interface SettingsActions {
  setCamSensitivity(value: number): void;
  setInvertY(value: boolean): void;
  setUiScale(value: UiScale): void;
  setScreenShake(value: boolean): void;
  setReducedMotion(value: boolean): void;
  setDifficulty(value: RunDifficulty): void;
}

/** Clamp to the `R-4.2` range; a non-finite value is dropped to the minimum. */
export function clampSensitivity(value: number): number {
  if (!Number.isFinite(value)) return CAM_SENSITIVITY_RANGE.min;
  return Math.min(CAM_SENSITIVITY_RANGE.max, Math.max(CAM_SENSITIVITY_RANGE.min, value));
}

/** Actions that write `store`, then hand the same patch to `port`. */
export function createSettingsActions(store: SettingsStore, port: SettingsPort): SettingsActions {
  const apply = (patch: Partial<SettingsModel>): void => {
    store.getState().update(patch);
    port.writeSettings(patch);
  };
  return {
    setCamSensitivity: (value) => apply({ camSensitivity: clampSensitivity(value) }),
    setInvertY: (value) => apply({ invertY: value }),
    setUiScale: (value) => apply({ uiScale: value }),
    setScreenShake: (value) => apply({ screenShake: value }),
    setReducedMotion: (value) => apply({ reducedMotion: value }),
    setDifficulty: (value) => apply({ difficulty: value }),
  };
}
