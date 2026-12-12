/** Settings store (`08` §11.2): in-memory values, merge-by-patch. */
import { describe, expect, it } from "vitest";
import type { SettingsModel } from "@/core/contracts";
import { createSettingsStore } from "@/ui/store/settings-store";

const BASE: SettingsModel = {
  camSensitivity: 1,
  invertY: false,
  uiScale: 1,
  shakeIntensity: 1,
  bloom: true,
  damageNumbers: true,
  cameraDistance: 1,
  armorySeenUid: -1,
  bestiarySeen: [],
  keyBindings: {},
  graphicsQuality: "auto",
  threatMarkers: true,
  lowHealthWarning: true,
  reducedMotion: false,
  difficulty: "Normal",
  locale: "en-US",
  highContrastHud: false,
  masterVolume: 0.8,
  musicVolume: 0.6,
  sfxVolume: 0.8,
  audioMuted: false,
};

describe("settings store", () => {
  it("starts from the given settings", () => {
    expect(createSettingsStore(BASE).getState().settings).toEqual(BASE);
  });

  it("update merges a patch and keeps absent fields", () => {
    const store = createSettingsStore(BASE);
    store.getState().update({ invertY: true });
    expect(store.getState().settings).toEqual({ ...BASE, invertY: true });
  });

  it("replace swaps every value and notifies subscribers", () => {
    const store = createSettingsStore(BASE);
    const seen: SettingsModel[] = [];
    store.subscribe((s) => seen.push(s.settings));
    const next = { ...BASE, uiScale: 1.5 as const, difficulty: "Hard" as const };
    store.getState().replace(next);
    expect(seen).toEqual([next]);
  });

  it("a locale change applies live: subscribers see it at once, other fields kept (UI v2 F9)", () => {
    const store = createSettingsStore(BASE);
    const seen: string[] = [];
    store.subscribe((s) => seen.push(s.settings.locale));
    store.getState().update({ locale: "zh-Hant-TW" });
    expect(seen).toEqual(["zh-Hant-TW"]);
    expect(store.getState().settings).toEqual({ ...BASE, locale: "zh-Hant-TW" });
  });

  it("holds the high-contrast HUD toggle beside the other settings (UI v2 §8)", () => {
    const store = createSettingsStore(BASE);
    expect(store.getState().settings.highContrastHud).toBe(false);
    store.getState().update({ highContrastHud: true });
    expect(store.getState().settings).toEqual({ ...BASE, highContrastHud: true });
  });
});
