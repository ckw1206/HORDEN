/**
 * `ui/settings/settings-view` — the panel's control set as data (`08` §11.1), and the
 * actions each live control runs. Every working control writes the store and then the
 * port; a disabled row has no action at all (`08` §2.4).
 */

import {
  CAM_DISTANCE_SCALE_CHOICES,
  CAM_SENSITIVITY_RANGE,
  clampCameraDistance,
  clampShakeIntensity,
  SHAKE_INTENSITY_CHOICES,
  type HubPort,
  type ResetProgressOutcome,
  type RunDifficulty,
  type SettingsModel,
  type UiScale,
} from "@/core/contracts";
import { useSyncExternalStore } from "react";
import type { Locale } from "../root/kit";
import type { SettingsStore } from "../store/settings-store";
import type { SettingsStrings } from "./settings-strings";

/** The port surface the panel touches: the settings read and write, nothing else. */
export type SettingsPort = Pick<HubPort, "readSettings" | "writeSettings">;

// `R-4.2` — the range the slider offers is the contract's one definition.
export { CAM_SENSITIVITY_RANGE };

/** `08` §11.1 — the UI scale choices, in display order. */
export const UI_SCALE_CHOICES: readonly UiScale[] = [0.8, 1, 1.25, 1.5];

/**
 * `08` §11.1 — the shortest viewport, in CSS px, at which each UI scale step lays the run HUD out
 * whole: the top windows, the boss row and the dock apart, nothing off screen. The 0.8 floor
 * always applies. Each value is the shortest passing height measured at widths 960, 1000 and
 * 1280 in both locales, plus a 30px margin (`DECISIONS.md` D-572).
 */
export const UI_SCALE_MIN_HEIGHT: Readonly<Record<UiScale, number>> = {
  0.8: 0,
  1: 0,
  1.25: 520,
  1.5: 680,
};

/**
 * The UI scale the run UI applies: the largest step that is at most the player's setting and fits
 * a viewport this tall (`08` §11.1, §13). The setting itself is left as the player chose it.
 */
export function appliedUiScale(setting: UiScale, viewportHeight: number): UiScale {
  for (let i = UI_SCALE_CHOICES.length - 1; i > 0; i--) {
    const step = UI_SCALE_CHOICES[i]!;
    if (step <= setting && viewportHeight >= UI_SCALE_MIN_HEIGHT[step]) return step;
  }
  return UI_SCALE_CHOICES[0]!;
}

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

/** `R-28.15`, `R-4.14` — the shake and camera-distance choices, in display order. */
export { CAM_DISTANCE_SCALE_CHOICES, SHAKE_INTENSITY_CHOICES };

/** `R-11.5` — the difficulty choices, in display order. */
export const DIFFICULTY_CHOICES: readonly RunDifficulty[] = ["Easy", "Normal", "Hard"];

/** The panel's sections, in display order (UI v2 §5.3). */
export type SettingsSection =
  "controls" | "display" | "look" | "accessibility" | "audio" | "progress";

export const SETTINGS_SECTIONS: readonly SettingsSection[] = [
  "controls",
  "display",
  "look",
  "accessibility",
  "audio",
  "progress",
];

/** `R-15.14` — why a reset erased nothing. */
export type ResetProgressFailure = Extract<ResetProgressOutcome, { ok: false }>["reason"];

/** `R-15.14` — the reset control's view state, held by the connected panel. */
export interface ProgressState {
  /** The confirm dialog is open. */
  readonly confirming: boolean;
  /** A reset is in flight; the button stays disabled until it settles. */
  readonly pending: boolean;
  /** Why the last reset erased nothing, or `null`. */
  readonly failure: ResetProgressFailure | null;
}

export const PROGRESS_IDLE: ProgressState = { confirming: false, pending: false, failure: null };

/**
 * `R-15.14` — the Progress section's reset control. Absent inside a run or without a port
 * that can reset: the control is then disabled with a reason.
 */
export interface ProgressControls extends ProgressState {
  /** The profile cannot be written this session: the button is disabled and says why. */
  readonly unwritable: boolean;
  readonly ask: () => void;
  readonly cancel: () => void;
  readonly confirm: () => void;
}

/**
 * `R-15.14` — build the reset control over `state`; `update` merges a patch into it. `undefined`
 * inside a run or without `reset`. A confirm while a reset is in flight does nothing.
 */
export function progressControls(
  options: {
    readonly inRun: boolean;
    readonly unwritable: boolean;
    readonly reset: (() => Promise<ResetProgressOutcome>) | undefined;
  },
  state: ProgressState,
  update: (patch: Partial<ProgressState>) => void,
): ProgressControls | undefined {
  const { reset } = options;
  if (options.inRun || reset === undefined) return undefined;
  return {
    ...state,
    unwritable: options.unwritable,
    ask: () => update({ confirming: true, failure: null }),
    cancel: () => update({ confirming: false }),
    confirm: () => {
      if (state.pending) return;
      update({ confirming: false, pending: true });
      void reset().then(
        (outcome) => update({ pending: false, failure: outcome.ok ? null : outcome.reason }),
        () => update({ pending: false, failure: "WRITE_FAILED" }),
      );
    },
  };
}

/** One Later-shelf entry of `08` §2.4: a stable id and its label's catalog key. No action. */
export interface LaterRow {
  readonly id: string;
  readonly key: keyof SettingsStrings;
}

/** The `08` §2.4 entries this panel shelves, in `08` §11.1 order then the UI v2 rows. */
export const LATER_ROWS: readonly LaterRow[] = [
  { id: "graphics", key: "graphics" },
  { id: "threat-markers", key: "threatMarkers" },
  { id: "low-health-warning", key: "lowHealthWarning" },
];

/**
 * C8: the choice an arrow key moves to from `current`, clamped at the ends; any other key, or
 * a `current` not in `choices`, gives `null`.
 */
export function stepChoice<T>(choices: readonly T[], current: T, key: string): T | null {
  const index = choices.indexOf(current);
  if (index < 0) return null;
  if (key === "ArrowLeft" || key === "ArrowUp") return choices[Math.max(0, index - 1)] ?? null;
  if (key === "ArrowRight" || key === "ArrowDown") {
    return choices[Math.min(choices.length - 1, index + 1)] ?? null;
  }
  return null;
}

/** What each working control calls. */
export interface SettingsActions {
  setCamSensitivity(value: number): void;
  setInvertY(value: boolean): void;
  setUiScale(value: UiScale): void;
  /** `R-28.15`: one of `SHAKE_INTENSITY_CHOICES`. */
  setShakeIntensity(value: number): void;
  /** `R-29.14`. */
  setBloom(value: boolean): void;
  /** `R-24.16`. */
  setDamageNumbers(value: boolean): void;
  /** `R-4.14`: one of `CAM_DISTANCE_SCALE_CHOICES`. */
  setCameraDistance(value: number): void;
  setReducedMotion(value: boolean): void;
  setDifficulty(value: RunDifficulty): void;
  setLocale(value: Locale): void;
  setHighContrastHud(value: boolean): void;
  /** `R-31.2`: a slider position in `[0, 1]`; applied live and saved. */
  setMasterVolume(value: number): void;
  setMusicVolume(value: number): void;
  setSfxVolume(value: number): void;
  setAudioMuted(value: boolean): void;
}

/** Clamp to the `R-4.2` range; a non-finite value is dropped to the minimum. */
export function clampSensitivity(value: number): number {
  if (!Number.isFinite(value)) return CAM_SENSITIVITY_RANGE.min;
  return Math.min(CAM_SENSITIVITY_RANGE.max, Math.max(CAM_SENSITIVITY_RANGE.min, value));
}

/** Clamp a volume slider to `[0, 1]`; a non-finite value is silence. */
export function clampVolume(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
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
    setShakeIntensity: (value) => apply({ shakeIntensity: clampShakeIntensity(value) }),
    setBloom: (value) => apply({ bloom: value }),
    setDamageNumbers: (value) => apply({ damageNumbers: value }),
    setCameraDistance: (value) => apply({ cameraDistance: clampCameraDistance(value) }),
    setReducedMotion: (value) => apply({ reducedMotion: value }),
    setDifficulty: (value) => apply({ difficulty: value }),
    setLocale: (value) => apply({ locale: value }),
    setHighContrastHud: (value) => apply({ highContrastHud: value }),
    setMasterVolume: (value) => apply({ masterVolume: clampVolume(value) }),
    setMusicVolume: (value) => apply({ musicVolume: clampVolume(value) }),
    setSfxVolume: (value) => apply({ sfxVolume: clampVolume(value) }),
    setAudioMuted: (value) => apply({ audioMuted: value }),
  };
}
