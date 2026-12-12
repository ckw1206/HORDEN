/**
 * `app/shell/pad-pump` — keeps the input method and the pad roster current outside a run
 * (R-33.1, R-33.2). L6. While a run is mounted its input service polls the devices every
 * frame; between runs (Start, the hub) nothing does, so this loop polls one frame at a time
 * and publishes the pad's menu presses (R-33.10), which the hub's tab strip reads (R-33.17). It also writes the `ui/store/input-store` slice the prompts read, from
 * the devices' two subscriptions and the saved locale, and, while the Controls readout is
 * mounted, the readout's pads when a shown value changes (R-33.18).
 */

import {
  ACTION_BINDINGS,
  PAD_RAW_AXES,
  applyKeyOverrides,
  createNavIntents,
  type InputDevices,
  type NavOutput,
  type PadState,
} from "@/services/input";
import type { SettingsModel } from "@/core/contracts";
import {
  getPadInfo,
  padInfoWatched,
  patchInput,
  publishMenuPress,
  publishPadInfo,
  type PadInfo,
  type SettingsStore,
} from "@/ui/store";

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

/** An axis as the readout shows it: hundredths, so sensor noise does not republish every frame. */
function shownAxis(v: number): number {
  return Math.round(v * 100) / 100;
}

/** R-33.18: whether a value the readout shows differs from the last published entries (no allocation). */
function padInfoStale(pads: readonly PadState[], shown: readonly PadInfo[]): boolean {
  let n = 0;
  for (let i = 0; i < pads.length; i += 1) {
    const p = pads[i]!;
    if (!p.connected) continue;
    const s = shown[n];
    n += 1;
    if (
      s === undefined ||
      s.index !== p.index ||
      s.id !== p.id ||
      s.mapping !== p.mapping ||
      s.axisCount !== p.axisCount ||
      s.buttonCount !== p.buttonCount ||
      s.layout !== p.layout ||
      s.pressedMask !== p.rawButtons
    )
      return true;
    for (let a = 0; a < PAD_RAW_AXES; a += 1) {
      if (s.axes[a] !== shownAxis(p.rawAxes[a]!)) return true;
    }
  }
  return n !== shown.length;
}

function padInfoOf(pads: readonly PadState[]): PadInfo[] {
  const out: PadInfo[] = [];
  for (let i = 0; i < pads.length; i += 1) {
    const p = pads[i]!;
    if (!p.connected) continue;
    out.push({
      index: p.index,
      id: p.id,
      mapping: p.mapping,
      axisCount: p.axisCount,
      buttonCount: p.buttonCount,
      layout: p.layout,
      axes: p.rawAxes.map(shownAxis),
      pressedMask: p.rawButtons,
    });
  }
  return out;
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
  // D-670: the saved keys edit the one bindings table; the store gets a new object so the prompts redraw.
  let appliedKeys: SettingsModel["keyBindings"] | null = null;
  function syncKeys(keys: SettingsModel["keyBindings"]): void {
    if (keys === appliedKeys) return;
    appliedKeys = keys;
    applyKeyOverrides(keys);
    patchInput({ bindings: { ...ACTION_BINDINGS } });
  }
  const stopLocale = settingsStore.subscribe((state) => {
    patchInput({ locale: state.settings.locale });
    syncKeys(state.settings.keyBindings);
  });
  syncKeys(settingsStore.getState().settings.keyBindings);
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
    // Read after this frame's poll, the run's or the pump's own; entries are built only on a change.
    if (padInfoWatched() && padInfoStale(devices.getPads(), getPadInfo())) {
      publishPadInfo(padInfoOf(devices.getPads()));
    }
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
