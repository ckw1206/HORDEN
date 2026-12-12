import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SETTINGS_DEBOUNCE_MS, SettingsWriteRefusedError, type SettingsDoc } from "@/services/save";
import { createSettingsService, NOTICE_SETTINGS_RESET } from "@/services/settings";
import {
  drainWriteQueue,
  envelopeText,
  freshIndexedDb,
  installWriteSpy,
  plant,
  quietService,
  type WriteSpy,
} from "../../save/service/env";

// Rules protected: R-18.8 (a persisted setting is written once, debounced; a session-only one
// writes nothing), `12` §5.2 A5 (the durable fields), `08` §11.1 (reduceMotion means reduced motion
// only; an old record without shakeIntensity that held reduceMotion true loads shake Off),
// `08` §11.2 (C6 on a refused or unreadable record), R-4.2 (live sensitivity), R-11.5.

const KEY = "local";
const STORED: SettingsDoc = {
  camSensitivity: 2,
  difficulty: "hard",
  reduceMotion: true,
  locale: "en-US",
  highContrastHud: false,
  masterVolume: 0.8,
  musicVolume: 0.6,
  sfxVolume: 0.8,
  audioMuted: false,
  shakeIntensity: 0.5,
  bloom: false,
  damageNumbers: false,
  cameraDistance: 1.25,
};

function inputSpy() {
  return { setCamSensitivity: vi.fn(), setInvertY: vi.fn() };
}

describe("settings service over the real save service", () => {
  it("starts in English with the high-contrast HUD off, before and after a first load (UI v2 F9, §8)", async () => {
    freshIndexedDb();
    const svc = createSettingsService({
      save: quietService(),
      input: inputSpy(),
      onNotice: () => undefined,
    });
    expect(svc.read().locale).toBe("en-US");
    expect(svc.read().highContrastHud).toBe(false);
    await svc.load();
    expect(svc.read().locale).toBe("en-US");
    expect(svc.read().highContrastHud).toBe(false);
  });

  let spy: WriteSpy;
  beforeEach(() => {
    freshIndexedDb();
    spy = installWriteSpy();
  });
  afterEach(() => spy.restore());

  async function loaded(stored?: SettingsDoc) {
    if (stored !== undefined) await plant("settings", KEY, envelopeText(stored));
    const save = quietService();
    const notices: string[] = [];
    const input = inputSpy();
    const svc = createSettingsService({ save, input, onNotice: (t) => notices.push(t) });
    const model = await svc.load();
    await drainWriteQueue();
    spy.reset();
    return { save, svc, model, notices, input };
  }

  it("a persisted change writes once, debounced (R-18.8)", async () => {
    const { svc, save } = await loaded();
    svc.write({ camSensitivity: 1.5 });
    svc.write({ camSensitivity: 2.5 });
    svc.write({ camSensitivity: 3 });
    expect(spy.putsTo("settings")).toBe(0);
    await new Promise((r) => setTimeout(r, SETTINGS_DEBOUNCE_MS + 250));
    expect(spy.putsTo("settings")).toBe(1);
    expect(save.peekSettings()?.camSensitivity).toBe(3);
  });

  it("flush writes a pending persisted change immediately, once", async () => {
    const { svc } = await loaded();
    svc.write({ difficulty: "Hard" });
    await svc.flush();
    expect(spy.putsTo("settings")).toBe(1);
  });

  it("a session-only change writes nothing and the record keeps only the nine durable fields", async () => {
    const { svc, save } = await loaded();
    svc.write({ invertY: true });
    svc.write({ uiScale: 1.5 });
    await svc.flush();
    await drainWriteQueue();
    expect(spy.putsTo("settings")).toBe(0);
    expect(svc.read().invertY).toBe(true);
    expect(svc.read().uiScale).toBe(1.5);
    expect(Object.keys(save.peekSettings() ?? {}).sort()).toEqual([
      "audioMuted",
      "bloom",
      "camSensitivity",
      "cameraDistance",
      "damageNumbers",
      "difficulty",
      "highContrastHud",
      "locale",
      "masterVolume",
      "musicVolume",
      "reduceMotion",
      "sfxVolume",
      "shakeIntensity",
    ]);
  });

  it("graphics quality, threat markers and low-health warning persist only off their defaults (D-666)", async () => {
    const { svc, save } = await loaded();
    svc.write({ graphicsQuality: "low", threatMarkers: false, lowHealthWarning: false });
    await svc.flush();
    await drainWriteQueue();
    expect(save.peekSettings()).toMatchObject({
      graphicsQuality: "low",
      threatMarkers: false,
      lowHealthWarning: false,
    });
    svc.write({ graphicsQuality: "auto", threatMarkers: true, lowHealthWarning: true });
    await svc.flush();
    await drainWriteQueue();
    const doc = save.peekSettings() ?? {};
    expect(doc).not.toHaveProperty("graphicsQuality");
    expect(doc).not.toHaveProperty("threatMarkers");
    expect(doc).not.toHaveProperty("lowHealthWarning");
  });

  it("the Bestiary sightings persist sorted and come back on a reload, dropping malformed ids (D-667)", async () => {
    const { svc, save } = await loaded();
    svc.write({ bestiarySeen: ["fast_skitter", "basic_crawler"] });
    await svc.flush();
    await drainWriteQueue();
    expect(save.peekSettings()?.bestiarySeen).toEqual(["basic_crawler", "fast_skitter"]);
    const again = await loaded({
      ...STORED,
      bestiarySeen: ["tank_bulwark", "BAD ID", "basic_crawler", "tank_bulwark"],
    });
    expect(again.model.bestiarySeen).toEqual(["basic_crawler", "tank_bulwark"]);
    const none = await loaded(STORED);
    expect(none.model.bestiarySeen).toEqual([]);
  });

  it("the key bindings persist as overrides only and come back on a reload, dropping bad and clashing keys (D-670)", async () => {
    const { svc, save } = await loaded();
    expect(save.peekSettings() ?? {}).not.toHaveProperty("keyBindings");
    svc.write({ keyBindings: { jump: "KeyX" } });
    await svc.flush();
    await drainWriteQueue();
    expect(save.peekSettings()?.keyBindings).toEqual({ jump: "KeyX" });
    const again = await loaded({
      ...STORED,
      keyBindings: { jump: "KeyX", dash: "Escape", ultimate: "KeyW", bogus: "KeyZ" },
    });
    expect(again.model.keyBindings).toEqual({ jump: "KeyX" });
    const none = await loaded(STORED);
    expect(none.model.keyBindings).toEqual({});
  });

  it("the four audio fields persist, clamp to [0, 1] and come back on a reload (R-31.2)", async () => {
    const { svc } = await loaded();
    svc.write({ masterVolume: 0.25, musicVolume: 9, sfxVolume: -3, audioMuted: true });
    expect(svc.read()).toMatchObject({
      masterVolume: 0.25,
      musicVolume: 1,
      sfxVolume: 0,
      audioMuted: true,
    });
    await svc.flush();
    await drainWriteQueue();
    expect(spy.putsTo("settings")).toBe(1);
    const again = createSettingsService({
      save: quietService(),
      input: inputSpy(),
      onNotice: () => {},
    });
    expect(await again.load()).toMatchObject({
      masterVolume: 0.25,
      musicVolume: 1,
      sfxVolume: 0,
      audioMuted: true,
    });
  });

  it("locale and the high-contrast HUD persist and come back on a reload (12 §5.2)", async () => {
    const { svc } = await loaded();
    svc.write({ locale: "zh-Hant-TW", highContrastHud: true });
    await svc.flush();
    await drainWriteQueue();
    expect(spy.putsTo("settings")).toBe(1);
    const again = createSettingsService({
      save: quietService(),
      input: inputSpy(),
      onNotice: () => undefined,
    });
    const model = await again.load();
    expect(model.locale).toBe("zh-Hant-TW");
    expect(model.highContrastHud).toBe(true);
  });

  it("a record written before the two fields existed loads with their defaults (12 §6.7)", async () => {
    const { model, notices } = await loaded({
      camSensitivity: 2,
      difficulty: "hard",
      reduceMotion: true,
    } as SettingsDoc);
    expect(model.locale).toBe("en-US");
    expect(model.highContrastHud).toBe(false);
    expect(model.camSensitivity).toBe(2);
    expect(model.difficulty).toBe("Hard");
    expect(notices).toEqual([]);
  });

  it("a persisted write carries the lowercase difficulty and no session-only key", async () => {
    const { svc, save } = await loaded();
    svc.write({ difficulty: "Easy", invertY: true, uiScale: 0.8 });
    await svc.flush();
    expect(save.peekSettings()).toEqual({
      camSensitivity: 1,
      difficulty: "easy",
      reduceMotion: false,
      locale: "en-US",
      highContrastHud: false,
      masterVolume: 0.8,
      musicVolume: 0.6,
      sfxVolume: 0.8,
      audioMuted: false,
      shakeIntensity: 1,
      bloom: true,
      damageNumbers: true,
      cameraDistance: 1,
    });
  });

  it("reduceMotion true on load turns reduced motion on; the look fields load as saved (R-14.11, R-28.15)", async () => {
    const on = await loaded(STORED);
    expect(on.model).toMatchObject({
      reducedMotion: true,
      shakeIntensity: 0.5,
      bloom: false,
      damageNumbers: false,
      cameraDistance: 1.25,
      difficulty: "Hard",
      camSensitivity: 2,
    });
    expect(on.input.setCamSensitivity).toHaveBeenLastCalledWith(2);
  });

  it("a fresh session has every look option at its rulebook default and reduced motion off", async () => {
    const { svc } = await loaded();
    expect(svc.read()).toMatchObject({
      shakeIntensity: 1,
      bloom: true,
      damageNumbers: true,
      cameraDistance: 1,
      reducedMotion: false,
    });
  });

  it.each([
    ["shakeIntensity", 0],
    ["bloom", false],
    ["damageNumbers", false],
    ["cameraDistance", 0.8],
  ] as const)(
    "R-28.15 R-29.14 R-24.16 R-4.14: %s is written once and survives a reload",
    async (field, value) => {
      const first = await loaded();
      first.svc.write({ [field]: value });
      await first.svc.flush();
      await drainWriteQueue();
      expect(first.save.peekSettings()?.[field]).toBe(value);
      expect(spy.putsTo("settings")).toBe(1);
      const second = createSettingsService({
        save: first.save,
        input: inputSpy(),
        onNotice: () => undefined,
      });
      expect((await second.load())[field]).toBe(value);
    },
  );

  it("shake off no longer turns reduced motion on: the saved bit is reducedMotion alone", async () => {
    const { svc, save } = await loaded();
    svc.write({ shakeIntensity: 0 });
    await svc.flush();
    expect(save.peekSettings()?.reduceMotion).toBe(false);
    svc.write({ reducedMotion: true });
    await svc.flush();
    expect(save.peekSettings()?.reduceMotion).toBe(true);
  });

  it("R-28.15: a record saved before shakeIntensity existed loads shake Off when it held reduceMotion true, Normal otherwise", async () => {
    const legacy: Record<string, unknown> = { ...STORED };
    delete legacy["shakeIntensity"];
    const off = await loaded({ ...legacy, reduceMotion: true } as SettingsDoc);
    expect(off.model).toMatchObject({ reducedMotion: true, shakeIntensity: 0 });
    freshIndexedDb();
    const normal = await loaded({ ...legacy, reduceMotion: false } as SettingsDoc);
    expect(normal.model).toMatchObject({ reducedMotion: false, shakeIntensity: 1 });
  });

  it("R-28.15 R-4.14: a saved value between choices loads as the nearest choice", async () => {
    const { model } = await loaded({ ...STORED, shakeIntensity: 0.7, cameraDistance: 1.1 });
    expect(model).toMatchObject({ shakeIntensity: 0.5, cameraDistance: 1 });
  });

  it("an out-of-range shake or camera distance is clamped (R-28.15, R-4.14)", async () => {
    const { svc } = await loaded();
    svc.write({ shakeIntensity: 9, cameraDistance: 0.1 });
    expect(svc.read()).toMatchObject({ shakeIntensity: 1, cameraDistance: 0.8 });
  });

  it("a refused coalesced burst still rejects and writes nothing, and surfaces no mid-session notice (`08` §11.2, `12` §10)", async () => {
    const save = quietService(); // loadSettings never called: refusal "not-loaded"
    const notices: string[] = [];
    const svc = createSettingsService({
      save,
      input: inputSpy(),
      onNotice: (t) => notices.push(t),
    });
    svc.write({ camSensitivity: 2 });
    svc.write({ camSensitivity: 3 });
    await expect(svc.flush()).rejects.toBeInstanceOf(SettingsWriteRefusedError);
    await drainWriteQueue();
    // C6 is the load moment's notice (`08` §11.2); a refused write has reset
    // nothing, so it fires nothing here (the firing behavior test lives in
    // `settings-refusal-notice.test.ts`).
    expect(notices).toEqual([]);
    expect(spy.putsTo("settings")).toBe(0);
  });

  it("an unreadable stored record loads defaults and surfaces C6 (`08` §11.2)", async () => {
    await plant("settings", KEY, "{not json");
    const notices: string[] = [];
    const svc = createSettingsService({
      save: quietService(),
      input: inputSpy(),
      onNotice: (t) => notices.push(t),
    });
    const model = await svc.load();
    expect(model).toMatchObject({ camSensitivity: 1, difficulty: "Normal", reducedMotion: false });
    expect(notices).toEqual([NOTICE_SETTINGS_RESET]);
  });

  it("a first launch (no record) loads defaults with no notice", async () => {
    const { notices, model } = await loaded();
    expect(notices).toEqual([]);
    expect(model.difficulty).toBe("Normal");
  });
});

describe("settings service live effects over a stub save port", () => {
  function stub() {
    return {
      loadSettings: vi.fn(() =>
        Promise.resolve({
          doc: {
            camSensitivity: 1,
            difficulty: "normal",
            reduceMotion: false,
            locale: "en-US",
            highContrastHud: false,
          } as SettingsDoc,
          load: { class: "loaded", notice: null, writeBack: false } as const,
        }),
      ),
      saveSettings: vi.fn<(doc: SettingsDoc) => Promise<void>>(() => Promise.resolve()),
      flushSettings: vi.fn(() => Promise.resolve()),
    };
  }

  it("sensitivity and invert-Y reach the input service live; sensitivity is clamped (R-4.2)", () => {
    const save = stub();
    const input = inputSpy();
    const svc = createSettingsService({ save, input, onNotice: () => {} });
    svc.write({ camSensitivity: 99, invertY: true });
    expect(input.setCamSensitivity).toHaveBeenLastCalledWith(5);
    expect(input.setInvertY).toHaveBeenLastCalledWith(true);
    expect(save.saveSettings).toHaveBeenCalledTimes(1);
    expect(save.saveSettings).toHaveBeenCalledWith({
      camSensitivity: 5,
      difficulty: "normal",
      reduceMotion: false,
      locale: "en-US",
      highContrastHud: false,
      masterVolume: 0.8,
      musicVolume: 0.6,
      sfxVolume: 0.8,
      audioMuted: false,
      shakeIntensity: 1,
      bloom: true,
      damageNumbers: true,
      cameraDistance: 1,
    });
  });

  it("an unchanged persisted value and a non-finite sensitivity write nothing", () => {
    const save = stub();
    const svc = createSettingsService({ save, input: inputSpy(), onNotice: () => {} });
    svc.write({ camSensitivity: 1, difficulty: "Normal" });
    svc.write({ camSensitivity: Number.NaN });
    expect(save.saveSettings).not.toHaveBeenCalled();
    expect(svc.read().camSensitivity).toBe(1);
  });

  it("an unrelated save failure is not shown as C6", async () => {
    const save = stub();
    save.saveSettings.mockImplementation(() => Promise.reject(new Error("quota")));
    const notices: string[] = [];
    const svc = createSettingsService({
      save,
      input: inputSpy(),
      onNotice: (t) => notices.push(t),
    });
    svc.write({ difficulty: "Hard" });
    await new Promise((r) => setTimeout(r, 0));
    expect(notices).toEqual([]);
  });
});
