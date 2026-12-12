/**
 * `services/settings` — the settings read/write (`08` §11.2, `12` §5.2, R-18.8).
 *
 * The service holds every setting of `SettingsModel` in memory. All but `invertY` and `uiScale`
 * reach the durable record, through `SaveService.saveSettings` (which owns the debounce,
 * `SETTINGS_DEBOUNCE_MS`): `camSensitivity`, `difficulty`, `reduceMotion`, `locale`,
 * `highContrastHud`, the four audio fields (`R-31.2`) and the four look-and-feel fields
 * (`R-28.15`, `R-29.14`, `R-24.16`, `R-4.14`; `12` §5.2). `invertY` and `uiScale` are
 * session-only and never reach the save service. A write that leaves every persisted value as
 * it was writes nothing.
 */

import {
  AUDIO_DEFAULT_MASTER,
  AUDIO_DEFAULT_MUSIC,
  AUDIO_DEFAULT_SFX,
  BLOOM_SETTING_DEFAULT,
  GRAPHICS_QUALITY_DEFAULT,
  LOW_HEALTH_WARNING_DEFAULT,
  THREAT_MARKERS_DEFAULT,
  CAM_DISTANCE_SCALE_DEFAULT,
  clampCameraDistance,
  clampShakeIntensity,
  DAMAGE_NUMBERS_DEFAULT,
  SHAKE_INTENSITY_DEFAULT,
  type SettingsModel,
} from "@/core/contracts";
import { CAM_SENSITIVITY_MAX, CAM_SENSITIVITY_MIN, type InputService } from "@/services/input";
import type { LoadOutcome, SettingsDoc } from "@/services/save";
import { fromSaveDifficulty, toSaveDifficulty } from "./difficulty";

/** `08` §11.2 (C6): the notice for a settings record that was refused or could not be read. */
export const NOTICE_SETTINGS_RESET =
  "Your settings could not be read on this device, so they were reset to defaults. Your progress is unaffected.";

/** The part of `SaveService` this service calls (a structural subset, so a test can spy on it). */
export interface SettingsSavePort {
  loadSettings(): Promise<{ readonly doc: SettingsDoc; readonly load: LoadOutcome }>;
  saveSettings(next: SettingsDoc): Promise<void>;
  flushSettings(): Promise<void>;
}

/** The part of `InputService` this service drives. */
export type SettingsInputPort = Pick<InputService, "setCamSensitivity" | "setInvertY">;

export interface SettingsServiceDeps {
  readonly save: SettingsSavePort;
  readonly input: SettingsInputPort;
  /** Called with a player-facing line (a non-blocking notice, `08` §7.5's class). */
  readonly onNotice: (text: string) => void;
}

/** The settings service: the `HubPort` settings half, plus load and flush. */
export interface SettingsService {
  /** Read the durable record, apply it, and return the model. Surfaces C6 when the record was lost. */
  load(): Promise<SettingsModel>;
  /** The current settings. */
  read(): SettingsModel;
  /** Change settings; fields absent from `patch` keep their value. Applies live. */
  write(patch: Partial<SettingsModel>): void;
  /** Write any debounced settings now (run start, page hide; `12` §8.2). */
  flush(): Promise<void>;
}

const DEFAULT_MODEL: SettingsModel = {
  camSensitivity: 1.0,
  invertY: false,
  uiScale: 1,
  shakeIntensity: SHAKE_INTENSITY_DEFAULT,
  bloom: BLOOM_SETTING_DEFAULT,
  damageNumbers: DAMAGE_NUMBERS_DEFAULT,
  cameraDistance: CAM_DISTANCE_SCALE_DEFAULT,
  bestiarySeen: [],
  keyBindings: {},
  graphicsQuality: GRAPHICS_QUALITY_DEFAULT,
  threatMarkers: THREAT_MARKERS_DEFAULT,
  lowHealthWarning: LOW_HEALTH_WARNING_DEFAULT,
  reducedMotion: false,
  difficulty: "Normal",
  locale: "en-US",
  highContrastHud: false,
  masterVolume: AUDIO_DEFAULT_MASTER,
  musicVolume: AUDIO_DEFAULT_MUSIC,
  sfxVolume: AUDIO_DEFAULT_SFX,
  audioMuted: false,
  armorySeenUid: -1,
};

/** Load classes that mean the stored record was refused or unreadable (C6), not merely absent. */
function lostRecord(load: LoadOutcome): boolean {
  switch (load.class) {
    case "F4-refused":
    case "F5-refused":
    case "F6-fresh":
      return true;
    case "F1-fresh":
      return load.storeError;
    default:
      return false;
  }
}

function toDoc(model: SettingsModel): SettingsDoc {
  return {
    camSensitivity: model.camSensitivity,
    difficulty: toSaveDifficulty(model.difficulty),
    reduceMotion: model.reducedMotion,
    locale: model.locale,
    highContrastHud: model.highContrastHud,
    masterVolume: model.masterVolume,
    musicVolume: model.musicVolume,
    sfxVolume: model.sfxVolume,
    audioMuted: model.audioMuted,
    shakeIntensity: model.shakeIntensity,
    bloom: model.bloom,
    damageNumbers: model.damageNumbers,
    cameraDistance: model.cameraDistance,
    // D-667: omitted while empty.
    ...(model.bestiarySeen.length > 0 ? { bestiarySeen: [...model.bestiarySeen] } : {}),
    // D-670: omitted while empty.
    ...(Object.keys(model.keyBindings).length > 0 ? { keyBindings: { ...model.keyBindings } } : {}),
    // D-666: omitted while at the default, so a fresh record stays the §5.3 literal.
    ...(model.graphicsQuality !== GRAPHICS_QUALITY_DEFAULT
      ? { graphicsQuality: model.graphicsQuality }
      : {}),
    ...(model.threatMarkers !== THREAT_MARKERS_DEFAULT
      ? { threatMarkers: model.threatMarkers }
      : {}),
    ...(model.lowHealthWarning !== LOW_HEALTH_WARNING_DEFAULT
      ? { lowHealthWarning: model.lowHealthWarning }
      : {}),
    // Omitted until the Armory has been baselined, so a fresh record stays the §5.3 literal.
    ...(model.armorySeenUid >= 0 ? { armorySeenUid: model.armorySeenUid } : {}),
  };
}

function sameIds(a: readonly string[] | undefined, b: readonly string[] | undefined): boolean {
  const x = a ?? [];
  const y = b ?? [];
  return x.length === y.length && x.every((id, i) => id === y[i]);
}

function sameDoc(a: SettingsDoc, b: SettingsDoc): boolean {
  return (
    a.camSensitivity === b.camSensitivity &&
    a.difficulty === b.difficulty &&
    a.reduceMotion === b.reduceMotion &&
    a.locale === b.locale &&
    a.highContrastHud === b.highContrastHud &&
    a.masterVolume === b.masterVolume &&
    a.musicVolume === b.musicVolume &&
    a.sfxVolume === b.sfxVolume &&
    a.audioMuted === b.audioMuted &&
    a.shakeIntensity === b.shakeIntensity &&
    a.bloom === b.bloom &&
    a.damageNumbers === b.damageNumbers &&
    a.cameraDistance === b.cameraDistance &&
    sameIds(a.bestiarySeen, b.bestiarySeen) &&
    sameKeys(a.keyBindings, b.keyBindings) &&
    a.graphicsQuality === b.graphicsQuality &&
    a.threatMarkers === b.threatMarkers &&
    a.lowHealthWarning === b.lowHealthWarning &&
    a.armorySeenUid === b.armorySeenUid
  );
}

function sameKeys(
  a: Readonly<Record<string, string>> | undefined,
  b: Readonly<Record<string, string>> | undefined,
): boolean {
  const ka = Object.keys(a ?? {}).sort();
  const kb = Object.keys(b ?? {}).sort();
  return ka.length === kb.length && ka.every((k, i) => k === kb[i] && a?.[k] === b?.[k]);
}

function clampSlider(value: number, fallback: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : fallback;
}

function clampSensitivity(value: number): number {
  return Math.min(CAM_SENSITIVITY_MAX, Math.max(CAM_SENSITIVITY_MIN, value));
}

export function createSettingsService(deps: SettingsServiceDeps): SettingsService {
  const { save, input, onNotice } = deps;
  let model: SettingsModel = DEFAULT_MODEL;
  /** The last durable projection handed to the save service (or read from it). */
  let persisted: SettingsDoc = toDoc(DEFAULT_MODEL);
  /** The promise of the last `saveSettings` call: coalesced calls share one, so one debounced write is observed once. */
  let lastSave: Promise<void> | null = null;

  function apply(next: SettingsModel): void {
    input.setCamSensitivity(next.camSensitivity);
    input.setInvertY(next.invertY);
  }

  function watch(pending: Promise<void>): void {
    if (pending === lastSave) return;
    lastSave = pending;
    // A write failure — refused or not — is consumed silently here: the save
    // service has rolled its cache back and logged its own entry (`12` §8.4),
    // and C6 is the LOAD-moment notice (`08` §11.2) — a mid-session refusal
    // has reset nothing, so there is no player copy for it. A caller awaiting
    // a durable write result gets it through `flushSettings` (`12` §8.2).
    pending.catch(() => undefined);
  }

  apply(model);

  return {
    async load(): Promise<SettingsModel> {
      const { doc, load } = await save.loadSettings();
      model = {
        ...model,
        camSensitivity: doc.camSensitivity,
        difficulty: fromSaveDifficulty(doc.difficulty),
        reducedMotion: doc.reduceMotion,
        shakeIntensity: doc.shakeIntensity,
        bloom: doc.bloom,
        damageNumbers: doc.damageNumbers,
        cameraDistance: doc.cameraDistance,
        locale: doc.locale,
        highContrastHud: doc.highContrastHud,
        masterVolume: doc.masterVolume,
        musicVolume: doc.musicVolume,
        sfxVolume: doc.sfxVolume,
        audioMuted: doc.audioMuted,
        bestiarySeen: doc.bestiarySeen ?? [],
        keyBindings: doc.keyBindings ?? {},
        graphicsQuality: doc.graphicsQuality ?? GRAPHICS_QUALITY_DEFAULT,
        threatMarkers: doc.threatMarkers ?? THREAT_MARKERS_DEFAULT,
        lowHealthWarning: doc.lowHealthWarning ?? LOW_HEALTH_WARNING_DEFAULT,
        armorySeenUid: doc.armorySeenUid ?? -1,
      };
      persisted = toDoc(model);
      apply(model);
      if (lostRecord(load)) onNotice(NOTICE_SETTINGS_RESET);
      return model;
    },

    read(): SettingsModel {
      return model;
    },

    write(patch: Partial<SettingsModel>): void {
      const merged: SettingsModel = { ...model, ...patch };
      model = Number.isFinite(merged.camSensitivity)
        ? { ...merged, camSensitivity: clampSensitivity(merged.camSensitivity) }
        : { ...merged, camSensitivity: model.camSensitivity };
      model = {
        ...model,
        masterVolume: clampSlider(model.masterVolume, DEFAULT_MODEL.masterVolume),
        musicVolume: clampSlider(model.musicVolume, DEFAULT_MODEL.musicVolume),
        sfxVolume: clampSlider(model.sfxVolume, DEFAULT_MODEL.sfxVolume),
        shakeIntensity: clampShakeIntensity(model.shakeIntensity),
        cameraDistance: clampCameraDistance(model.cameraDistance),
      };
      apply(model);
      const doc = toDoc(model);
      if (sameDoc(doc, persisted)) return;
      persisted = doc;
      watch(save.saveSettings(doc));
    },

    flush(): Promise<void> {
      return save.flushSettings();
    },
  };
}
