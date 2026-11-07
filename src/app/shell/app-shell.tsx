/**
 * `app/shell/app-shell` — the page's app: the DOM around {@link AppController} (`08` §3.1). L6.
 *
 * `mountApp` builds the real browser seams (the save service over IndexedDB, the WebGL run
 * renderer, the input service, `requestAnimationFrame`), mounts the notices strip and the hub
 * shell, and returns a handle that removes both. The hub shell draws `Start`, `Boot`, the main
 * menu, character select, mode select, settings, the collection, the laboratory and statistics;
 * a run is a separate route made when the hub begins one (`./app-controller`), so no canvas
 * exists until then (`08` §3.2).
 */

import { createRoot } from "react-dom/client";
import { createRunRenderer } from "@/render/scene";
import { createInputService } from "@/services/input";
import { SaveService } from "@/services/save";
import { HubShell } from "@/ui/shell";
import { createRunSurface, newRunSeed } from "@/app/run";
import { createAppController, type AppControllerDeps } from "./app-controller";
import { mountNotices } from "./notices";

/** A mounted app. */
export interface AppHandle {
  /** Stop any run, unmount the hub and remove everything the app mounted. */
  dispose(): void;
}

/** The seams {@link mountApp} takes: the controller's, less what the DOM layer supplies itself. */
export type AppShellDeps = Omit<AppControllerDeps, "createRunSurface" | "onNotice" | "onError">;

/** The real browser seams. */
export function browserShellDeps(): AppShellDeps {
  return {
    save: new SaveService(),
    createRenderer: createRunRenderer,
    createInput: createInputService,
    newSeed: () => newRunSeed(),
    requestFrame: (callback) => requestAnimationFrame(callback),
    cancelFrame: (token) => cancelAnimationFrame(token),
  };
}

/** Mount the app into `root`. */
export function mountApp(root: HTMLElement, deps: AppShellDeps = browserShellDeps()): AppHandle {
  const notices = mountNotices(root);
  const controller = createAppController({
    ...deps,
    createRunSurface: () => createRunSurface(root),
    onNotice: notices.notify,
    // A run that cannot start is told to the player; the cause also goes to the console.
    onError: (error) => console.error(error),
  });

  const container = root.ownerDocument.createElement("div");
  container.setAttribute("data-hub-host", "");
  root.appendChild(container);
  const hub = createRoot(container);
  hub.render(
    <HubShell
      store={controller.hubStore}
      port={controller.port}
      settingsStore={controller.settingsStore}
      loadContent={controller.loadContent}
      onBeginRun={controller.beginRun}
    />,
  );

  // A durable setting changed just before the page goes away still reaches the save (`12` §8.2).
  const onPageHide = (): void => {
    void controller.settings.flush().catch(() => undefined);
  };
  window.addEventListener("pagehide", onPageHide);

  return {
    dispose() {
      window.removeEventListener("pagehide", onPageHide);
      controller.dispose();
      hub.unmount();
      container.remove();
      notices.dispose();
    },
  };
}
