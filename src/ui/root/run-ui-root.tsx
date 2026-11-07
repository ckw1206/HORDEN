/**
 * `ui/root/run-ui-root` — the run UI's root component and its mount function
 * (`08` §3.1, §3.4). Stage 3 (`app/run`) creates a store, feeds it from the sim's UI
 * projection at most once per frame, and calls {@link mountRunUi} once.
 */

import { createRoot } from "react-dom/client";
import { ConnectedHud } from "../hud";
import {
  ConnectedLevelUp,
  ConnectedPause,
  ConnectedResults,
  type ResultsPersistence,
  type UpgradeCopyResolver,
} from "../overlays";
import type { SettingsPort } from "../settings";
import { RunUiProvider, type RunUiStore } from "../store";
import type { SettingsStore } from "../store/settings-store";
import type { RunUiBridge } from "@/core/contracts";
import { RUN_UI_CSS } from "./run-ui-css";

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
}) {
  return (
    <RunUiProvider store={props.store} bridge={props.bridge}>
      <style>{RUN_UI_CSS}</style>
      <div
        className="hz-root"
        data-testid="run-ui"
        data-reduce-motion={props.reduceMotion === true ? "true" : "false"}
      >
        <ConnectedHud />
        <ConnectedLevelUp
          {...(props.resolveCopy === undefined ? {} : { resolveCopy: props.resolveCopy })}
        />
        <ConnectedPause {...(props.settings === undefined ? {} : { settings: props.settings })} />
        <ConnectedResults
          {...(props.persistence === undefined ? {} : { persistence: props.persistence })}
          {...(props.reduceMotion === undefined ? {} : { reduceMotion: props.reduceMotion })}
        />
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
