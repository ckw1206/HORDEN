/**
 * `app/run/run-surface` — the DOM around one run (`08` §3.2). L6.
 *
 * A run route is one focusable host element that holds the canvas and takes input, and the run
 * UI mounted over it (HUD, level-up, pause, results). It exists only while a run does: the shell
 * makes one when the player begins a run and removes it when the run is left, so no WebGL
 * context exists before the first run begins. Everything with logic is in
 * {@link RunLifecycle}; this file only mounts, forwards `visibilitychange` and unmounts.
 */

import type { ChatPort, SettingsPort } from "@/ui/settings";
import { mountRunUi, type RunUiHandle } from "@/ui";
import type { SettingsStore } from "@/ui/store";
import type { RunLifecycle } from "./run-lifecycle";

/** What the run UI needs besides the lifecycle. */
export interface RunSurfaceUi {
  /** The settings store and port the pause menu's Settings step edits. */
  readonly settings: { readonly store: SettingsStore; readonly port: SettingsPort };
}

/** The DOM half of a run route. */
export interface RunSurface {
  /** The focusable element the renderer and the input service are built over. */
  readonly host: HTMLElement;
  /** Mount the run UI over the host for `lifecycle`. Called once. */
  attach(lifecycle: RunLifecycle, ui: RunSurfaceUi): void;
  /** Remove everything the surface mounted. */
  dispose(): void;
}

/** Create the surface inside `root`; the host is appended to it at once. */
export function createRunSurface(
  root: HTMLElement,
  /** The co-op chat, read when a run's UI mounts; absent without a social backend. */
  chat?: () => ChatPort | undefined,
): RunSurface {
  const doc = root.ownerDocument;
  const host = doc.createElement("div");
  host.setAttribute("data-game-host", "");
  host.tabIndex = 0;
  root.appendChild(host);

  let ui: RunUiHandle | null = null;
  let stopPersistence: (() => void) | null = null;
  let onVisibility: (() => void) | null = null;

  return {
    host,
    attach(lifecycle, options) {
      const chatPort = chat?.();
      ui = mountRunUi(root, lifecycle.store, lifecycle.bridge, {
        reduceMotion: lifecycle.reduceMotion(),
        persistence: lifecycle.persistence(),
        settings: options.settings,
        ...(chatPort === undefined ? {} : { chat: chatPort }),
      });
      const handle = ui;
      stopPersistence = lifecycle.subscribePersistence((next) => handle.setPersistence(next));
      onVisibility = () => lifecycle.onVisibilityChange(doc.hidden);
      doc.addEventListener("visibilitychange", onVisibility);
    },
    dispose() {
      if (onVisibility !== null) doc.removeEventListener("visibilitychange", onVisibility);
      onVisibility = null;
      stopPersistence?.();
      stopPersistence = null;
      ui?.unmount();
      ui = null;
      host.remove();
    },
  };
}
