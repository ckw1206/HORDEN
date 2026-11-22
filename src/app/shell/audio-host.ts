/**
 * `app/shell/audio-host` — the page's audio: loads the mixer, unlocks it on the first gesture,
 * keeps it in step with the settings and the tab, and gives menus their sounds (`09` §9.6,
 * `R-31`). L6.
 *
 * The mixer module is a separate chunk, requested as soon as the host is made so the first
 * click finds it ready; until it arrives (or when WebAudio is missing) every call is a no-op
 * and the game plays silently. Browsers keep an `AudioContext` suspended until a user
 * gesture, so every `pointerdown`, `keydown` and `touchend` asks the mixer to unlock; it
 * creates the context on the first and resumes it after an interruption on later ones.
 *
 * Menu sounds are read off the DOM, not wired per screen: a `pointerover` on a button is a
 * hover, a click is classified by the button's `data-testid` against `UI_CLICK_RULES`
 * (a button marked `aria-disabled` is the error cue). An Armory forge result is told to the
 * host by the hub port once it commits, and plays its `FORGE_CUES` entry (`R-31.19`). The page publishes no test API
 * (`DECISIONS.md` D-11): the browser spec observes the real `AudioContext` from outside.
 */

import type { SettingsModel } from "@/core/contracts";
import type { SettingsStore } from "@/ui/store";
import type { AudioEngine, AudioPort } from "@/app/run/audio-sink";
import type { ForgeResult, Mixer } from "@/services/audio";

/** Which cue a click on a button plays: the first rule whose pattern matches its `data-testid`. */
export const UI_CLICK_RULES: readonly (readonly [RegExp, string])[] = [
  [/(^|-)(back|exit|close|cancel|skip|resume)$|^pause-settings$/, "ui_back"],
  [/^(tab-|settings-section-|pause-tab-|tree-class-|armory-class-|armory-filter-)/, "ui_tab"],
  [
    /^(begin-run|start-play|results-(restart|keep)|tree-allocate|lab-buy-|boot-retry|confirm-danger|confirm-safe)/,
    "ui_confirm",
  ],
];

/** The cue for an element a click or hover landed on, or `null` when it is not a control. */
export function uiClickCue(element: Element | null): string | null {
  const control = element?.closest("button, [role=tab]") ?? null;
  if (control === null) return null;
  if (control.getAttribute("aria-disabled") === "true") return "ui_error";
  const id = control.getAttribute("data-testid") ?? "";
  for (const [pattern, cue] of UI_CLICK_RULES) if (pattern.test(id)) return cue;
  return "ui_click";
}

export interface AudioHost extends AudioPort {
  /** Follow `store`'s volume settings from now on, and apply the current ones. */
  bindSettings(store: SettingsStore): void;
  /** Play the cue of a committed forge result (`R-31.19`); silent until the mixer has loaded. */
  playForge(result: ForgeResult): void;
  dispose(): void;
}

interface AudioModule {
  readonly createMixer: typeof import("@/services/audio").createMixer;
  readonly createBrowserContext: typeof import("@/services/audio").createBrowserContext;
  readonly createFileLoader: typeof import("@/services/audio").createFileLoader;
  readonly EVENT_BINDINGS: typeof import("@/services/audio").EVENT_BINDINGS;
  readonly FORGE_CUES: typeof import("@/services/audio").FORGE_CUES;
  readonly createLocomotion: typeof import("@/services/audio").createLocomotion;
  readonly AUDIO_QUEUE_CAPACITY: number;
}

/** Make the page's audio host. `baseUrl` is the folder that holds `assets/audio/`. */
export function createAudioHost(doc: Document, baseUrl: string): AudioHost {
  let engine: AudioEngine | null = null;
  let forgeCues: AudioModule["FORGE_CUES"] | null = null;
  let settings: SettingsModel | null = null;
  let unsubscribe: (() => void) | null = null;
  let hoverTarget: Element | null = null;
  let disposed = false;

  const applySettings = (): void => {
    if (engine === null || settings === null) return;
    engine.mixer.setMix({
      master: settings.masterVolume,
      music: settings.musicVolume,
      sfx: settings.sfxVolume,
      muted: settings.audioMuted,
    });
  };

  const unlock = (): void => engine?.mixer.unlock();
  const onVisibility = (): void => engine?.mixer.setHidden(doc.hidden);
  const play = (cue: string): void => {
    engine?.mixer.play(cue);
  };
  const onOver = (event: Event): void => {
    const control = (event.target as Element | null)?.closest("button, [role=tab]") ?? null;
    if (control === null || control === hoverTarget) return;
    hoverTarget = control;
    if (control.getAttribute("aria-disabled") !== "true") play("ui_hover");
  };
  const onOut = (event: Event): void => {
    if (
      hoverTarget !== null &&
      !hoverTarget.contains((event as MouseEvent).relatedTarget as Node | null)
    ) {
      hoverTarget = null;
    }
  };
  const onClick = (event: Event): void => {
    const cue = uiClickCue(event.target as Element | null);
    if (cue !== null) play(cue);
  };

  const gestures = ["pointerdown", "keydown", "touchend"] as const;
  for (const name of gestures) doc.addEventListener(name, unlock, true);
  doc.addEventListener("visibilitychange", onVisibility);
  doc.addEventListener("pointerover", onOver, true);
  doc.addEventListener("pointerout", onOut, true);
  doc.addEventListener("click", onClick, true);

  void import("@/services/audio").then(
    (mod: AudioModule) => {
      if (disposed) return;
      const mixer: Mixer = mod.createMixer({
        createContext: mod.createBrowserContext,
        loadFile: mod.createFileLoader(`${baseUrl}assets/audio/`),
      });
      forgeCues = mod.FORGE_CUES;
      engine = {
        mixer,
        bindings: mod.EVENT_BINDINGS,
        queueCapacity: mod.AUDIO_QUEUE_CAPACITY,
        createLocomotion: mod.createLocomotion,
      };
      applySettings();
      if (doc.hidden) mixer.setHidden(true);
    },
    () => undefined,
  );

  return {
    engine: () => engine,
    bindSettings(store): void {
      unsubscribe?.();
      settings = store.getState().settings;
      unsubscribe = store.subscribe((state) => {
        settings = state.settings;
        applySettings();
      });
      applySettings();
    },
    playForge(result): void {
      if (forgeCues !== null) play(forgeCues[result]);
    },
    dispose(): void {
      disposed = true;
      unsubscribe?.();
      for (const name of gestures) doc.removeEventListener(name, unlock, true);
      doc.removeEventListener("visibilitychange", onVisibility);
      doc.removeEventListener("pointerover", onOver, true);
      doc.removeEventListener("pointerout", onOut, true);
      doc.removeEventListener("click", onClick, true);
    },
  };
}
