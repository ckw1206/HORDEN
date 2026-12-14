/**
 * `app/shell/app-shell` — the page's app: the DOM around {@link AppController} (`08` §3.1). L6.
 *
 * `mountApp` builds the real browser seams (the save service over IndexedDB, the WebGL run
 * renderer, the input service, `requestAnimationFrame`), mounts the notices strip and the hub
 * shell, and returns a handle that removes both. The hub shell draws `Start`, `Boot`, the main
 * menu, character select, mode select, settings, the collection, the Armory, the Skill Tree and statistics;
 * a run is a separate route made when the hub begins one (`./app-controller`), so no canvas
 * exists until then (`08` §3.2).
 */

import { createRoot } from "react-dom/client";
import { createRunRenderer } from "@/render/scene";
import { createBrowserPadSource, createInputDevices, createInputService } from "@/services/input";
import { SaveService, selectSaveDatabase } from "@/services/save";
import { HEARTWOOD_EFFECTS } from "@/sim/heartwoods";
import { HubShell } from "@/ui/shell";
import { publishMenuPress } from "@/ui/store";
import {
  createRunSurface,
  createStressScenario,
  newRunSeed,
  STRESS_SETUP,
  stressSceneRequested,
} from "@/app/run";
import { createAppController, type AppControllerDeps } from "./app-controller";
import { cloudConfigured, saveDbName, startCloudSave } from "@/app/cloud";
import type { RecordedRun } from "@/app/run";
import type { ResultsRank } from "@/ui/overlays";
import { createAudioHost } from "./audio-host";
import { mountNotices } from "./notices";
import { mountPadPump } from "./pad-pump";

/** `R-22.7` — the heartwood effects by id, for the Tree tab's node card. */
const HEARTWOOD_INFO = Object.fromEntries(HEARTWOOD_EFFECTS.map((effect) => [effect.id, effect]));

/** A mounted app. */
export interface AppHandle {
  /** Stop any run, unmount the hub and remove everything the app mounted. */
  dispose(): void;
}

/** The seams {@link mountApp} takes: the controller's, less what the DOM layer supplies itself. */
export type AppShellDeps = Omit<
  AppControllerDeps,
  "createRunSurface" | "readViewport" | "onNotice" | "onError"
>;

/** The real browser seams. */
export function browserShellDeps(): AppShellDeps {
  // Each account plays its own local save, picked before the save first opens (D-707).
  selectSaveDatabase(saveDbName(localStorage));
  return {
    save: new SaveService(),
    createRenderer: createRunRenderer,
    createInput: createInputService,
    newSeed: () => newRunSeed(),
    requestFrame: (callback) => requestAnimationFrame(callback),
    cancelFrame: (token) => cancelAnimationFrame(token),
  };
}

/**
 * How long the first paint waits for the saved settings, so a returning player's language applies
 * before Start renders (UI v2 F9). A presentation bound, not a game rule: a read that is slower,
 * or fails, renders with the defaults, and the saved values then apply live when they arrive.
 */
export const SETTINGS_FIRST_PAINT_WAIT_MS = 1500;

/** Resolves when `promise` settles, either way, or after `ms`; it never rejects. */
export function settleWithin(promise: Promise<unknown>, ms: number): Promise<void> {
  return new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    const done = (): void => {
      clearTimeout(timer);
      resolve();
    };
    promise.then(done, done);
  });
}

/**
 * The first paint: `paint` runs once the saved settings have settled (or the bound passed), and
 * only while `alive()` holds, so Start never renders before the saved locale is known.
 */
export function paintAfterSettings(
  controller: { settingsReady(): Promise<void> },
  paint: () => void,
  alive: () => boolean,
): Promise<void> {
  return settleWithin(controller.settingsReady(), SETTINGS_FIRST_PAINT_WAIT_MS).then(() => {
    if (alive()) paint();
  });
}

const viteEnv = import.meta.env as Record<string, string | undefined>;

/** Mount the app into `root`. */
export function mountApp(root: HTMLElement, deps: AppShellDeps = browserShellDeps()): AppHandle {
  const notices = mountNotices(root);
  const audio = createAudioHost(root.ownerDocument, import.meta.env.BASE_URL);
  // One device owner for the page's life: the runs' input services and the pump share it (R-33.1).
  const devices = createInputDevices({
    padSource: createBrowserPadSource(root.ownerDocument.defaultView?.navigator ?? navigator),
    doc: root.ownerDocument,
  });
  // `?scene=stress` runs the `13` §10 stress scene instead of the hub (D-557): a scripted run that
  // saves nothing. Without the parameter the shell is built exactly as before.
  const stress = stressSceneRequested(root.ownerDocument.defaultView?.location.search ?? "");
  const controller = createAppController({
    ...deps,
    ...(stress
      ? {
          scenario: createStressScenario(),
          // Main Menu from the scene reloads the page without `scene`: a fresh hub, no scenario.
          leaveScene: () => {
            const location = root.ownerDocument.defaultView?.location;
            if (location === undefined) return false;
            const url = new URL(location.href);
            url.searchParams.delete("scene");
            location.replace(url.href);
            return true;
          },
        }
      : {}),
    createInput: (inputDeps) =>
      deps.createInput({ ...inputDeps, devices, onMenuPress: publishMenuPress }),
    audio,
    // Leaderboards (`17` §15): every finished, unmodified run is offered to the cloud controller,
    // which submits it only for a signed-in player who has joined.
    // Runs are recorded only where there is a backend to submit them to.
    build: viteEnv["VITE_BUILD_ID"] ?? "dev",
    ...(cloudConfigured()
      ? {
          onRunRecorded: (run: RecordedRun, onRank: (rank: ResultsRank) => void) =>
            cloud?.offerRun(run, onRank),
          signedIn: () => cloud?.getState().signedIn === true,
        }
      : {}),
    onForgeResult: (result) => audio.playForge(result),
    createRunSurface: () => createRunSurface(root, () => cloud?.chat),
    readViewport: () => {
      const view = root.ownerDocument.defaultView;
      return { width: view?.innerWidth ?? 0, height: view?.innerHeight ?? 0 };
    },
    onNotice: notices.notify,
    // A run that cannot start is told to the player; the cause also goes to the console.
    onError: (error) => console.error(error),
  });

  audio.bindSettings(controller.settingsStore);
  const pump = mountPadPump({
    devices,
    settingsStore: controller.settingsStore,
    runMounted: () => controller.activeRun() !== null,
    requestFrame: deps.requestFrame,
    cancelFrame: deps.cancelFrame,
    secureContext: root.ownerDocument.defaultView?.isSecureContext !== false,
  });

  // Cloud save (`17` §8): absent unless the Supabase variables are set and the save seam can sync.
  const cloud = startCloudSave({
    save: deps.save,
    selectedCreatureId: () => controller.hubStore.getState().selectedCreatureId,
    locale: () => controller.settingsStore.getState().settings.locale,
    notify: notices.notify,
    isRunLive: () => controller.activeRun() !== null,
    refreshProfile: async () => {
      controller.hubStore.getState().profileRefreshed(await controller.port.readProfile());
    },
    refreshSettings: async () => {
      controller.settingsStore.getState().replace(await controller.settings.load());
    },
  });

  const container = root.ownerDocument.createElement("div");
  container.setAttribute("data-hub-host", "");
  root.appendChild(container);
  const hub = createRoot(container);
  let disposed = false;
  if (stress) {
    controller.loadContent().then(
      () => {
        if (!disposed) controller.beginRun(STRESS_SETUP);
      },
      (error: unknown) => console.error(error),
    );
  } else {
    void paintAfterSettings(
      controller,
      () =>
        hub.render(
          <HubShell
            store={controller.hubStore}
            port={controller.port}
            settingsStore={controller.settingsStore}
            loadContent={controller.loadContent}
            onBeginRun={controller.beginRun}
            heartwoods={HEARTWOOD_INFO}
            cloud={cloud}
          />,
        ),
      () => !disposed,
    );
  }

  // A durable setting changed just before the page goes away still reaches the save (`12` §8.2).
  const onPageHide = (): void => {
    void controller.settings.flush().catch(() => undefined);
  };
  window.addEventListener("pagehide", onPageHide);

  return {
    dispose() {
      disposed = true;
      window.removeEventListener("pagehide", onPageHide);
      cloud?.dispose();
      controller.dispose();
      pump.dispose();
      devices.dispose();
      audio.dispose();
      hub.unmount();
      container.remove();
      notices.dispose();
    },
  };
}
