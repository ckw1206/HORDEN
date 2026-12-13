/**
 * `app/shell/app-controller` — the app's composition root without the DOM (`08` §3.1, §3.1a,
 * §3.2). L6.
 *
 * It builds the settings service and the hub port over an injected save boundary, the hub and
 * settings stores, and the run route on demand. The screen flow is the hub store's
 * (`Start → Boot → MainMenu → CharacterSelect → ModeRegionSelect → Run`); the controller owns
 * the two edges the store leaves to the app: `Run` begins when the hub reports a setup
 * ({@link AppController.beginRun}), and ends when the run asks to leave
 * ({@link AppController.quitRun}), which returns to `MainMenu` with the profile as the run left it.
 *
 * - **Boot** validates the content, loads the profile and the settings, and surfaces the
 *   `NOTICE_F*` lines the save service attaches to a load. A refused save (F4, F5, or a store
 *   that could not be read) stays unwritten for the whole session.
 * - **No WebGL before the first run:** nothing here creates a renderer. The run route's
 *   surface and lifecycle are built inside {@link AppController.beginRun}, and a run that
 *   cannot start (no WebGL, a locked creature) leaves the player on the main menu with a notice.
 * - **Run-start floor (`R-1.22`, `08` §13):** the hub's Begin run and the results screen's Retry
 *   read the window first. Below the floor nothing of the run is built (no surface, lifecycle,
 *   renderer or input): the hub store goes back to Camp, a Retry's run is ended first, and the
 *   notices strip shows the required minimum and the measured window in the player's locale.
 *   A scripted run (the stress scene) and the dev admin's restart are tooling and skip the check.
 */

import { CHARACTER_DEFS } from "@/content/creatures";
import type { HubPort, RunSetup, SettingsModel } from "@/core/contracts";
import type { CreateInputService } from "@/services/input";
import { equippedGearFor, type RunDriverDeps, type RunLifecycleDeps } from "@/app/run";
import {
  createRunLifecycle,
  loadRunContent,
  RunStartRefusedError,
  START_FAILURE_MESSAGE,
  type RunLifecycle,
  type RunSaveSeam,
  type RunSurface,
} from "@/app/run";
import { createHubPort, type HubPortSave } from "@/app/hub";
import {
  createSettingsService,
  type SettingsSavePort,
  type SettingsService,
} from "@/services/settings";
import type { ForgeResult } from "@/services/audio";
import type { LoadOutcome } from "@/services/save";
import { createHubStore, createSettingsStore, type HubStore, type SettingsStore } from "@/ui/store";
import { refusesRunStart, runStartFloorNotice, type ViewportSize } from "@/ui";
import type { RunUiBridge } from "@/core/contracts";
import { createInputRelay, relayInputFactory } from "./input-relay";
import type { NoticeOptions } from "./notices";

/** The part of `SaveService` the shell uses. */
export interface AppSave extends RunSaveSeam, SettingsSavePort, HubPortSave {}

/** The notices-strip key of the run-start floor's line: a newer refusal replaces an older one (`R-1.22`). */
export const NOTICE_KEY_RUN_START_FLOOR = "run-start-floor";

/** Shown when a run is refused because its creature is locked or unknown (R-15.7). */
export const NOTICE_CREATURE_UNAVAILABLE = "That creature is not unlocked yet.";

/** The browser seams and services the controller is built from. */
export interface AppControllerDeps extends Pick<
  RunDriverDeps,
  "createRenderer" | "newSeed" | "requestFrame" | "cancelFrame" | "audio" | "scenario"
> {
  readonly save: AppSave;
  /** Build the input service over a run's host (relayed to the settings). */
  readonly createInput: CreateInputService;
  /** Make the DOM half of a run route. Called when a run begins, never before. */
  readonly createRunSurface: () => RunSurface;
  /** Told once when a finished, unmodified run's tape is ready (`17` §15.5); absent, runs are not recorded. */
  readonly onRunRecorded?: RunLifecycleDeps["onRunRecorded"];
  /** True while the player is signed in to cloud save (the results screen's wording). */
  readonly signedIn?: RunLifecycleDeps["signedIn"];
  /** The client build id stamped into each tape; `"dev"` when absent. */
  readonly build?: string;
  /** Read the window size in CSS px; read at a guarded run start only (`R-1.22`, `08` §13). */
  readonly readViewport: () => ViewportSize;
  /** A non-blocking player-facing line; `options` set its language and replacement key. */
  readonly onNotice: (text: string, options?: NoticeOptions) => void;
  /** Validate the content at boot; throws to show the Boot failure panel. */
  readonly validateContent?: () => void;
  /** Loads the physics engine before the Start screen is usable; defaults to the real loader (D-529). */
  readonly initPhysics?: () => Promise<void>;
  /**
   * Leave a scripted run (the stress scene) for the page without it. Called instead of the menu
   * return, because the controller holds the scenario for its whole life (D-557). Returns false
   * when it could not navigate, so the run is left standing.
   */
  readonly leaveScene?: () => boolean;
  /** Report an error that is also shown to the player (the console, in the browser). */
  readonly onError?: (error: unknown) => void;
  /** Sound a committed Armory forge result (`R-31.19`). */
  readonly onForgeResult?: (result: ForgeResult) => void;
}

/** The controller. */
export interface AppController {
  readonly hubStore: HubStore;
  readonly settingsStore: SettingsStore;
  readonly port: HubPort;
  readonly settings: SettingsService;
  /**
   * The saved settings, read once at construction so the locale applies before Start renders
   * (UI v2 F9). Resolves when the settings store holds them; safe to call again after a failure.
   */
  settingsReady(): Promise<void>;
  /** Boot's load: content, then profile and settings. Safe to call again after a failure. */
  loadContent(): Promise<void>;
  /** The hub's Begin run: start a run from `setup`. */
  beginRun(setup: RunSetup): void;
  /** Leave the run for the main menu; resolves once the hub shows the profile as the run left it. */
  quitRun(): Promise<void>;
  /** The live run's lifecycle, or `null` outside a run. */
  activeRun(): RunLifecycle | null;
  /** Release a live run, if any. */
  dispose(): void;
}

/** Whether a load left the profile unwritable for the session (`12` §7.3, §8.4). */
function refusesWrites(load: LoadOutcome): boolean {
  return (
    load.class === "F4-refused" ||
    load.class === "F5-refused" ||
    (load.class === "F1-fresh" && load.storeError)
  );
}

/** Build the controller over `deps`. */
export function createAppController(deps: AppControllerDeps): AppController {
  const relay = createInputRelay();
  const settings = createSettingsService({
    save: deps.save,
    input: relay,
    onNotice: deps.onNotice,
  });
  const port = createHubPort({
    save: deps.save,
    settings,
    // A purchase is hub-only: it is refused for as long as a run route exists (`R-18.15`).
    isRunLive: () => route !== null,
    onProfileChanged: (profile) => hubStore.getState().profileRefreshed(profile),
    isSaveWritable: () => writable,
    ...(deps.onForgeResult === undefined ? {} : { onForgeResult: deps.onForgeResult }),
    // The reset left a first-launch profile on disk, which is writable (`R-15.14`).
    onProgressReset: () => {
      writable = true;
      refusalNotice = null;
      hubStore.getState().progressReset();
    },
  });
  const first = CHARACTER_DEFS[0];
  if (first === undefined) throw new Error("AppController: the build has no creature records");
  const hubStore = createHubStore({
    difficulty: settings.read().difficulty,
    defaultCreatureId: first.id,
  });
  const settingsStore = createSettingsStore(settings.read());
  const createInput = relayInputFactory(deps.createInput, relay);

  let writable = true;
  let refusalNotice: string | null = null;
  let booted: Promise<void> | null = null;
  let route: { readonly surface: RunSurface; readonly lifecycle: RunLifecycle } | null = null;

  function teardownRoute(): void {
    const current = route;
    route = null;
    if (current === null) return;
    current.lifecycle.dispose();
    current.surface.dispose();
  }

  async function returnToMenu(): Promise<void> {
    const profile = await port.readProfile();
    hubStore.getState().returnToMainMenu(profile);
  }

  /** A run that cannot start or restart: say so, free the route, go back to the menu. */
  function failRun(error: unknown): void {
    deps.onError?.(error);
    deps.onNotice(
      error instanceof RunStartRefusedError ? NOTICE_CREATURE_UNAVAILABLE : START_FAILURE_MESSAGE,
    );
    teardownRoute();
    void returnToMenu();
  }

  /**
   * `R-1.22`, `08` §13: the one run-start floor check, for the hub's Begin run and the results
   * screen's Retry. True when the window is under the floor; the notice is then shown, and the
   * caller builds nothing. A scripted run is tooling and is never refused.
   */
  function refusedByFloor(): boolean {
    if (deps.scenario !== undefined) return false;
    const viewport = deps.readViewport();
    if (!refusesRunStart(viewport)) return false;
    const locale = settings.read().locale;
    deps.onNotice(runStartFloorNotice(locale, viewport), {
      lang: locale,
      key: NOTICE_KEY_RUN_START_FLOOR,
    });
    return true;
  }

  /**
   * The run's lifecycle as the run UI sees it: the results screen's Retry passes the floor check
   * first, and a refused Retry ends the run and returns to Camp. The dev admin's restart reaches
   * the driver directly and is not checked (`R-1.22`).
   */
  function guardRetry(lifecycle: RunLifecycle): RunLifecycle {
    const bridge: RunUiBridge = {
      ...lifecycle.bridge,
      restartRun() {
        if (refusedByFloor()) {
          void controller.quitRun();
          return;
        }
        lifecycle.bridge.restartRun();
      },
    };
    return { ...lifecycle, bridge };
  }

  /** The engine is its own lazy chunk: the Start screen does not wait on its download until boot. */
  const loadPhysics = async (): Promise<void> => (await import("@/sim/physics")).initPhysics();

  async function boot(): Promise<void> {
    (deps.validateContent ?? (() => void loadRunContent()))();
    // The physics engine's wasm loads here, in the content-loading phase the Start screen already
    // waits on, so a run never starts before it (D-529).
    await (deps.initPhysics ?? loadPhysics)();
    const loaded = await deps.save.load();
    refusalNotice = loaded.load.notice;
    writable = !refusesWrites(loaded.load);
    if (loaded.load.notice !== null) deps.onNotice(loaded.load.notice);
    await settingsReady();
  }

  // What the store held before the saved settings arrived: a field that differs from it by then
  // was changed by the player (a language picked on Start while the read was slow), and the
  // player's choice wins over the stored one.
  const beforeLoad = settingsStore.getState().settings;
  let settingsLoad: Promise<void> | null = null;
  function settingsReady(): Promise<void> {
    settingsLoad ??= settings.load().then(
      (model) => {
        const current = settingsStore.getState().settings;
        const changed: Partial<Record<keyof SettingsModel, unknown>> = {};
        let anyChanged = false;
        for (const key of Object.keys(current) as (keyof SettingsModel)[]) {
          if (current[key] === beforeLoad[key]) continue;
          changed[key] = current[key];
          anyChanged = true;
        }
        const patch = changed as Partial<SettingsModel>;
        const merged: SettingsModel = { ...model, ...patch };
        settingsStore.getState().replace(merged);
        hubStore.setState({ selectedDifficulty: merged.difficulty });
        if (anyChanged) settings.write(patch);
      },
      (error: unknown) => {
        settingsLoad = null;
        throw error;
      },
    );
    return settingsLoad;
  }
  // Started now, before Start renders; a failure here is reported by Boot's own call.
  void settingsReady().catch(() => undefined);

  const controller: AppController = {
    hubStore,
    settingsStore,
    port,
    settings,
    settingsReady,
    loadContent() {
      booted ??= boot().catch((error: unknown) => {
        booted = null;
        throw error;
      });
      return booted;
    },
    beginRun(setup) {
      if (route !== null) return;
      // The run-start floor is read before anything of the run is built (`R-1.22`, `08` §13).
      if (refusedByFloor()) {
        // Nothing changed since Camp, so the hub returns at once with the profile it holds and
        // stays mounted, focus included; only a store without a profile waits for a fresh read.
        const { profile } = hubStore.getState();
        if (profile === null || profile === undefined) void returnToMenu();
        else hubStore.getState().returnToMainMenu(profile);
        return;
      }
      // The pending settings write goes down before the run starts (`12` §8.2).
      void settings.flush().catch(() => undefined);
      const surface = deps.createRunSurface();
      const built = createRunLifecycle(surface.host, {
        createRenderer: deps.createRenderer,
        createInput,
        newSeed: deps.newSeed,
        requestFrame: deps.requestFrame,
        cancelFrame: deps.cancelFrame,
        onRestartFailure: failRun,
        ...(deps.audio === undefined ? {} : { audio: deps.audio }),
        ...(deps.scenario === undefined ? {} : { scenario: deps.scenario }),
        save: deps.save,
        // A scripted run is not a real run: it writes no progress and settles nothing (D-557).
        saveWritable: () => writable && deps.scenario === undefined,
        saveRefusalNotice: () => refusalNotice,
        settings: () => settings.read(),
        onEnemySeen: (id) => {
          // A scripted run is not a real run, and an unwritable save keeps nothing (D-667).
          if (deps.scenario !== undefined || !writable) return;
          const next = [...new Set([...settings.read().bestiarySeen, id])].sort();
          settingsStore.getState().update({ bestiarySeen: next });
          port.writeSettings({ bestiarySeen: next });
        },
        onNotice: deps.onNotice,
        ...(deps.onRunRecorded === undefined ? {} : { onRunRecorded: deps.onRunRecorded }),
        ...(deps.signedIn === undefined ? {} : { signedIn: deps.signedIn }),
        ...(deps.build === undefined ? {} : { build: deps.build }),
        onQuitToMenu: () => {
          if (deps.scenario !== undefined && deps.leaveScene?.() === true) {
            teardownRoute();
            return;
          }
          void controller.quitRun();
        },
      });
      const lifecycle = guardRetry(built);
      route = { surface, lifecycle };
      try {
        const { ownedCreatureIds, profile } = hubStore.getState();
        const classId = CHARACTER_DEFS.find((def) => def.id === setup.creatureId)?.classId;
        lifecycle.start(
          setup,
          ownedCreatureIds,
          profile === null || profile === undefined
            ? []
            : equippedGearFor(profile.inventory, classId),
          profile === null || profile === undefined || classId === undefined
            ? {}
            : (profile.skillTrees[classId]?.allocated ?? {}),
        );
        surface.attach(lifecycle, { settings: { store: settingsStore, port } });
      } catch (error) {
        failRun(error);
      }
    },
    async quitRun() {
      if (route === null) return;
      teardownRoute();
      await returnToMenu();
    },
    activeRun: () => route?.lifecycle ?? null,
    dispose: teardownRoute,
  };
  return controller;
}
