/**
 * `ui/root/run-ui-root` — the run UI's root component and its mount function
 * (`08` §3.1, §3.4). Stage 3 (`app/run`) creates a store, feeds it from the sim's UI
 * projection at most once per frame, and calls {@link mountRunUi} once.
 */

import { useSyncExternalStore, type CSSProperties } from "react";
import { createRoot } from "react-dom/client";
import type { SettingsModel } from "@/core/contracts";
import { ConnectedHud, hudStrings, HudEnvContext, type HudEnv } from "../hud";
import {
  ConnectedLevelUp,
  ConnectedPause,
  ConnectedResults,
  type ResultsPersistence,
  type UpgradeCopyResolver,
} from "../overlays";
import { appliedUiScale, RunChat, type ChatPort, type SettingsPort } from "../settings";
import {
  RunUiProvider,
  useInput,
  useRunUiSelector,
  useViewportHeight,
  type RunUiStore,
} from "../store";
import type { SettingsStore } from "../store/settings-store";
import type { RunUiBridge } from "@/core/contracts";
import { DEFAULT_LOCALE, WINDOW_CSS, type Locale } from "./kit";
import { RUN_UI_CSS } from "./run-ui-css";

const noSubscription = (): (() => void) => () => undefined;

/** The settings the run UI reads, or `null` when it was mounted without a settings store. */
function useRunSettings(store: SettingsStore | undefined): SettingsModel | null {
  const read = (): SettingsModel | null => (store === undefined ? null : store.getState().settings);
  return useSyncExternalStore(store === undefined ? noSubscription : store.subscribe, read, read);
}

const hudEnvs = new Map<Locale, HudEnv>();

/** The HUD's environment for a locale, built once per locale so the context value is stable. */
function hudEnv(locale: Locale): HudEnv {
  let env = hudEnvs.get(locale);
  if (env === undefined) {
    env = { locale, strings: hudStrings(locale) };
    hudEnvs.set(locale, env);
  }
  return env;
}

/** D-704: the screen over a run whose models are still loading, before its first frame. */
function RunLoading(props: { readonly locale: Locale }) {
  const loading = useRunUiSelector((state) => state.hold === "loading");
  if (!loading) return null;
  const label = hudStrings(props.locale).loadingModels;
  return (
    <div className="hz-overlay hz-run-loading hz-v2" data-testid="run-loading">
      <section className="hz-window" aria-labelledby="hz-run-loading-title">
        <div className="hz-window-bar">
          <h2 id="hz-run-loading-title" className="hz-window-title" role="status">
            {label}
          </h2>
        </div>
        <div className="hz-window-body">
          <progress className="hz-boot-progress" aria-label={label} />
        </div>
      </section>
    </div>
  );
}

/** At this UI scale and above the dock wraps its ability slots (UI v2 §8, `08` §6.5). */
const DOCK_WRAP_SCALE = 1.3;

/** The whole run UI, reading only the store and sending commands only through the bridge. */
export function RunUiRoot(props: {
  readonly store: RunUiStore;
  readonly bridge: RunUiBridge;
  readonly resolveCopy?: UpgradeCopyResolver;
  /** Turns the banner animation off (`08` §12.3); the media query covers the OS setting. */
  readonly reduceMotion?: boolean;
  /** Where the run's progress stands, for the results screen (`08` §2.5.5). */
  readonly persistence?: ResultsPersistence;
  /** The settings store and port the pause menu's Settings step edits. */
  readonly settings?: { readonly store: SettingsStore; readonly port: SettingsPort };
  /** The co-op chat overlay; absent outside co-op (`26` §5). */
  readonly chat?: ChatPort;
}) {
  const settings = useRunSettings(props.settings?.store);
  const uiScale = appliedUiScale(settings?.uiScale ?? 1, useViewportHeight());
  const locale = settings?.locale ?? DEFAULT_LOCALE;
  const inputMethod = useInput((s) => s.method);
  return (
    <RunUiProvider store={props.store} bridge={props.bridge}>
      <style>{WINDOW_CSS + RUN_UI_CSS}</style>
      <div
        className="hz-root"
        data-testid="run-ui"
        data-reduce-motion={props.reduceMotion === true ? "true" : "false"}
        data-ui-wrap={uiScale >= DOCK_WRAP_SCALE ? "true" : "false"}
        data-input-method={inputMethod}
        data-high-contrast={settings?.highContrastHud === true ? "true" : "false"}
        data-threat-markers={settings?.threatMarkers === false ? "false" : "true"}
        data-low-health-warning={settings?.lowHealthWarning === false ? "false" : "true"}
        style={{ "--hz-ui-scale": uiScale } as CSSProperties}
      >
        <HudEnvContext.Provider value={hudEnv(locale)}>
          <ConnectedHud />
        </HudEnvContext.Provider>
        {props.persistence?.stressScene === true ? (
          <div className="hz-scene-marker" role="status" data-testid="hud-stress-scene">
            {hudStrings(locale).stressSceneMarker}
          </div>
        ) : null}
        {props.chat === undefined ? null : <RunChat port={props.chat} locale={locale} />}
        <ConnectedLevelUp
          locale={locale}
          {...(props.resolveCopy === undefined ? {} : { resolveCopy: props.resolveCopy })}
        />
        <ConnectedPause
          locale={locale}
          {...(props.settings === undefined ? {} : { settings: props.settings })}
        />
        <ConnectedResults
          locale={locale}
          {...(props.persistence === undefined ? {} : { persistence: props.persistence })}
          {...(props.reduceMotion === undefined ? {} : { reduceMotion: props.reduceMotion })}
        />
        <RunLoading locale={locale} />
      </div>
    </RunUiProvider>
  );
}

/** Options for {@link mountRunUi}. */
export interface MountRunUiOptions {
  /** Override how an offered upgrade id resolves to card copy. Defaults to the shipped content. */
  readonly resolveCopy?: UpgradeCopyResolver;
  /** The persisted reduce-motion setting (`08` §12.3). */
  readonly reduceMotion?: boolean;
  /** The initial persistence state of the results screen. */
  readonly persistence?: ResultsPersistence;
  /** The settings store and port for the pause menu. */
  readonly settings?: { readonly store: SettingsStore; readonly port: SettingsPort };
  /** The co-op chat overlay. */
  readonly chat?: ChatPort;
}

/** A mounted run UI. */
export interface RunUiHandle {
  /** Show a new persistence state on the results screen. */
  setPersistence(persistence: ResultsPersistence): void;
  /** Remove the UI from the page and release the store subscription. */
  unmount(): void;
}

/**
 * Mount the run UI over the canvas inside `host`. The UI occupies a full-window layer that
 * ignores the pointer except on its overlays. Returns a handle that removes it.
 */
export function mountRunUi(
  host: HTMLElement,
  store: RunUiStore,
  bridge: RunUiBridge,
  options: MountRunUiOptions = {},
): RunUiHandle {
  const container = host.ownerDocument.createElement("div");
  container.setAttribute("data-run-ui-host", "");
  host.appendChild(container);
  const root = createRoot(container);
  const render = (persistence: ResultsPersistence | undefined): void => {
    root.render(
      <RunUiRoot
        store={store}
        bridge={bridge}
        {...(options.resolveCopy === undefined ? {} : { resolveCopy: options.resolveCopy })}
        {...(options.reduceMotion === undefined ? {} : { reduceMotion: options.reduceMotion })}
        {...(persistence === undefined ? {} : { persistence })}
        {...(options.settings === undefined ? {} : { settings: options.settings })}
        {...(options.chat === undefined ? {} : { chat: options.chat })}
      />,
    );
  };
  render(options.persistence);
  return {
    setPersistence(persistence) {
      render(persistence);
    },
    unmount() {
      root.unmount();
      container.remove();
    },
  };
}
