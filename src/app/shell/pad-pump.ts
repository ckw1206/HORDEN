/**
 * `app/shell/pad-pump` — keeps the input method and the pad roster current outside a run
 * (R-33.1, R-33.2). L6. While a run is mounted its input service polls the devices every
 * frame; between runs (Start, the hub) nothing does, so this loop polls one frame at a time
 * and publishes the pad's menu presses (R-33.10), which the hub's tab strip reads (R-33.17). It also writes the `ui/store/input-store` slice the prompts read, from
 * the devices' two subscriptions and the saved locale.
 */

import { createNavIntents, type InputDevices, type NavOutput } from "@/services/input";
import { patchInput, publishMenuPress, type SettingsStore } from "@/ui/store";

export interface PadPumpDeps {
  readonly devices: InputDevices;
  readonly settingsStore: SettingsStore;
  /** True while a run's input service owns the polling. */
  readonly runMounted: () => boolean;
  readonly requestFrame: (callback: (nowMs: number) => void) => number;
  readonly cancelFrame: (token: number) => void;
  /** `window.isSecureContext`: browsers expose no pad on an insecure page (R-33.2). */
  readonly secureContext?: boolean;
}

export interface PadPump {
  dispose(): void;
}

export function mountPadPump(deps: PadPumpDeps): PadPump {
  const { devices, settingsStore } = deps;
  let disposed = false;
  let token: number | null = null;
  const nav = createNavIntents();
  const navOut: NavOutput = { pressed: 0 };
  let epoch = devices.epoch;
  let wasMounted = false;

  function syncPad(): void {
    const profile = devices.getActiveProfile();
    const standard = devices.getActivePad() !== null;
    patchInput({
      padConnected: standard,
      padName: standard && profile !== null ? profile.name : null,
      detectedFamily: profile?.family ?? "letters",
      padUnsupported: !standard && devices.nonStandardCount() > 0,
    });
  }

  const stopMethod = devices.subscribeMethod((method) => {
    patchInput(method === "gamepad" ? { method } : { method, padLost: false });
  });
  const stopPads = devices.subscribePads((event) => {
    if (event.change === "disconnected" && event.wasActive && !event.replaced) {
      patchInput({ padLost: devices.getMethod() === "gamepad" });
    } else if (event.change === "connected") {
      patchInput({ padLost: false });
    }
    syncPad();
  });
  const stopLocale = settingsStore.subscribe((state) => {
    patchInput({ locale: state.settings.locale });
  });
  patchInput({
    locale: settingsStore.getState().settings.locale,
    padInsecure: deps.secureContext === false,
  });

  function tick(): void {
    token = null;
    if (disposed) return;
    const mounted = deps.runMounted();
    if (!mounted) {
      devices.poll();
      // R-33.8: a button held through a pad change or a run's end presses nothing until released.
      if (wasMounted || devices.epoch !== epoch) {
        epoch = devices.epoch;
        nav.reseed();
      }
      nav.step(devices.getActivePad(), navOut);
      if (navOut.pressed !== 0) publishMenuPress(navOut.pressed);
    }
    wasMounted = mounted;
    token = deps.requestFrame(tick);
  }
  token = deps.requestFrame(tick);

  return {
    dispose() {
      disposed = true;
      if (token !== null) deps.cancelFrame(token);
      token = null;
      stopMethod();
      stopPads();
      stopLocale();
      patchInput({ method: "keyboard-mouse", padLost: false, padConnected: false, padName: null });
    },
  };
}
