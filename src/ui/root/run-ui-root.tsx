/**
 * `ui/root/run-ui-root` — the run UI's root component and its mount function
 * (`08` §3.1, §3.4). Stage 3 (`app/run`) creates a store, feeds it from the sim's UI
 * projection at most once per frame, and calls {@link mountRunUi} once.
 */

import { createRoot } from "react-dom/client";
import { ConnectedHud } from "../hud";
import { ConnectedLevelUp, ConnectedResults, type UpgradeCopyResolver } from "../overlays";
import { RunUiProvider, type RunUiStore } from "../store";
import type { RunUiBridge } from "@/core/contracts";
import { RUN_UI_CSS } from "./run-ui-css";

/** The whole run UI, reading only the store and sending commands only through the bridge. */
export function RunUiRoot(props: {
  readonly store: RunUiStore;
  readonly bridge: RunUiBridge;
  readonly resolveCopy?: UpgradeCopyResolver;
  /** Turns the banner animation off (`08` §12.3); the media query covers the OS setting. */
  readonly reduceMotion?: boolean;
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
        <ConnectedResults />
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
}

/** A mounted run UI. */
export interface RunUiHandle {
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
  root.render(
    <RunUiRoot
      store={store}
      bridge={bridge}
      {...(options.resolveCopy === undefined ? {} : { resolveCopy: options.resolveCopy })}
      {...(options.reduceMotion === undefined ? {} : { reduceMotion: options.reduceMotion })}
    />,
  );
  return {
    unmount() {
      root.unmount();
      container.remove();
    },
  };
}
