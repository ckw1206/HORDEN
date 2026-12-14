/**
 * `app/run/run-lifecycle` — one run route's lifecycle: build the run from the hub's setup,
 * settle it at its results step, and leave (`08` §3.2–§3.4, §8.5; `12` §8.1.2). L6. No DOM:
 * the host element is opaque, so the whole flow runs headless in a test.
 *
 * - **Start.** {@link RunLifecycle.start} reads the settings once (difficulty, reduce-motion)
 *   and builds the sim from the hub's {@link RunSetup} plus the profile's owned creature ids,
 *   so a locked creature cannot start (R-15.7). The sensitivity and invert-Y reach the run's
 *   input service through the settings service's input port, which the shell wires.
 * - **Retry** keeps creature, mode and difficulty and draws a new seed (R-1.2, `08` §8.5): the
 *   driver rebuilds through the same closure, so the setup read at `start` is reused.
 * - **Results.** When the store receives the run's result, the creature's rank is written once
 *   (the guest settle). The write is made from a microtask after the frame that handed the
 *   result over, never inside the frame, and at most once per run (R-18.8).
 * - **Keep progress?** calls `settleRun` for the live run's frozen result once. A second call
 *   while it is in flight or after it committed does nothing, and a call for a run that has
 *   been replaced by a Retry reaches the new run, whose result does not exist yet (`12`
 *   §8.1.2: only the most recent run is offered). A failed commit shows a notice and leaves
 *   the action available again.
 * - **No writes** happen when the profile load was refused or unreadable (F4, F5, or a store
 *   that could not be read): the save is left as it is and the load's notice is shown again.
 */

import { createBestiaryTracker } from "./bestiary-tracker";
import type {
  EventSink,
  RunDifficulty,
  RunHistoryEntry,
  RunSetup,
  RunUiBridge,
} from "@/core/contracts";
import { challengeById } from "@/content/challenges";
import { baseItemById, type GearLevelled } from "@/content/gear";
import type { TreeAllocation } from "@/content/skill-trees";
import type { ContentRegistry } from "@/content/registry";
import type { SettingsModel } from "@/core/contracts";
import type { SealRunSetup } from "@/services/save";
import type { RunResult, Sim } from "@/sim";
import type { ResultsLootSettle, ResultsPersistence, ResultsRank } from "@/ui/overlays";
import { createRunUiStore, type RunUiStore } from "@/ui";
import { createRunSim, loadRunContent } from "./create-run-sim";
import { createRunDriver, type RunDriverDeps } from "./run-driver";
import type { RecordedTape } from "../replay";
import { currentRunDevTap } from "./run-dev-tap";
import { isRunModified, NOTICE_MODIFIED_RUN, subscribeRunModified } from "./run-modified";
import {
  foldCharacterRank,
  NOTICE_KEEP_FAILED,
  NOTICE_RANK_NOT_SAVED,
  type RunSaveSeam,
} from "./run-settlement";

/**
 * A finished, recorded run (`17` §15.2): the tape, the sim's own result and the setup it was
 * launched with. Handed to the shell, which decides whether to submit it.
 */
export interface RecordedRun {
  readonly tape: RecordedTape;
  readonly result: RunResult;
  readonly setup: RunSetup;
  readonly seed: number;
  readonly contentVersion: string;
  /** True when the run carried equipped gear or tree ranks. */
  readonly hasBuild: boolean;
}

/** What a lifecycle is built from. */
export interface RunLifecycleDeps extends Pick<
  RunDriverDeps,
  | "createRenderer"
  | "createInput"
  | "newSeed"
  | "requestFrame"
  | "cancelFrame"
  | "onRestartFailure"
  | "audio"
  | "scenario"
> {
  /** The save boundary the run settles through. */
  readonly save: RunSaveSeam;
  /** False when the profile load was refused or unreadable: nothing is written. */
  readonly saveWritable: () => boolean;
  /** The load's player-facing line for a refused save, shown when a write is skipped. */
  readonly saveRefusalNotice: () => string | null;
  /**
   * The settings as they stand now. The sim's copy is read once, at run start (`R-14.11`);
   * the render reduced-motion flag is re-read every frame (`R-4.6`).
   */
  readonly settings: () => SettingsModel;
  /** D-667: a Bestiary entry seen for the first time on this device; the owner saves it. */
  readonly onEnemySeen?: (id: string) => void;
  /** A non-blocking player-facing line. */
  readonly onNotice: (text: string) => void;
  /** Leave the run for the main menu. Supplied by the shell, which owns the menu. */
  readonly onQuitToMenu: () => void;
  /** The validated content; the shared page registry by default. */
  readonly content?: ContentRegistry;
  /** The client build id stamped into each tape (advisory); `"dev"` when absent. */
  readonly build?: string;
  /**
   * Called once when an unmodified run ends and its tape is ready. Absent, runs are not
   * recorded at all (no allocation for a recorder that nobody reads). `onRank` reports where the
   * run stands on its board, each time that changes, for the results screen.
   */
  readonly onRunRecorded?: (run: RecordedRun, onRank: (rank: ResultsRank) => void) => void;
  /** True while the player is signed in to cloud save; read as the run ends. */
  readonly signedIn?: () => boolean;
}

/** One run route's controller. */
export interface RunLifecycle {
  /** The view-model store the run UI reads. */
  readonly store: RunUiStore;
  /** The command surface the run UI holds. */
  readonly bridge: RunUiBridge;
  /** Where the live run's progress stands (`08` §2.5.5). */
  persistence(): ResultsPersistence;
  /** Listen for persistence changes; returns the unsubscribe. */
  subscribePersistence(listener: (persistence: ResultsPersistence) => void): () => void;
  /** The setup the live run was started with, difficulty as read at start; `null` before the first start. */
  setup(): RunSetup | null;
  /** Reduce-motion as read at start. */
  reduceMotion(): boolean;
  /**
   * Dispose any live run and start one from `setup`. Throws when the creature is unknown
   * or not owned (R-15.7) or the renderer cannot start; the page is then as it was.
   */
  start(
    setup: RunSetup,
    ownedCreatureIds: readonly string[],
    equippedGear?: readonly GearLevelled[],
    allocatedNodes?: TreeAllocation,
  ): void;
  /** Ask the live run's input service for the pointer lock (a user gesture's job). */
  requestPointerLock(): void;
  /** Forward `document.hidden` (R-14.5). */
  onVisibilityChange(hidden: boolean): void;
  /** Stop the run and release it. Writes already begun still finish. */
  dispose(): void;
}

/** The guest path before anything was asked of the save. */
const GUEST_IDLE: ResultsPersistence = { guest: true, saving: false, kept: false };

/** Everything the save flow tracks for one run. */
interface RunState {
  readonly seed: number;
  readonly creatureId: string;
  /** R-23.37 — the difficulty and challenge this run played, for the seals its settle pays. */
  readonly sealSetup: SealRunSetup;
  result: RunResult | null;
  rankStarted: boolean;
  keep: "idle" | "saving" | "kept";
  /** The profile balance the conversion committed (`08` §8.4 step 3); unknown until then. */
  balance: number | undefined;
  /** What the loot credit did at the caps (`R-23.8`, `R-23.17`); unknown until the conversion commits. */
  loot: ResultsLootSettle | undefined;
  /** Signed in to cloud save when the run ended. */
  cloud: boolean;
  /** The run's leaderboard submission; unknown until it is submitted. */
  rank: ResultsRank | undefined;
  /** `12` §17 — the play history entry, built at the results edge; `null` before it. */
  history: RunHistoryEntry | null;
}

/** What `start` fixed for this route: the setup the driver rebuilds from on every Retry. */
interface StartedConfig {
  readonly setup: RunSetup;
  readonly ownedCreatureIds: readonly string[];
  readonly reduceMotion: boolean;
  /** `R-23.15` — the class's equipped items as read at start; a Retry reuses them. */
  readonly equippedGear: readonly GearLevelled[];
  /** `R-22.8` — the class's tree ranks (node id to rank) as read at start; a Retry reuses them. */
  readonly allocatedNodes: TreeAllocation;
}

/** Build the lifecycle over `host`, the element that holds the canvas and takes input. */
export function createRunLifecycle(host: HTMLElement, deps: RunLifecycleDeps): RunLifecycle {
  const store = createRunUiStore();
  const listeners = new Set<(persistence: ResultsPersistence) => void>();
  let started: StartedConfig | null = null;
  let run: RunState | null = null;
  // A scenario never builds run state through this lifecycle, so its flag is set from the start.
  let persistence: ResultsPersistence =
    deps.scenario === undefined ? GUEST_IDLE : { ...GUEST_IDLE, stressScene: true };
  let disposed = false;

  /** The persistence as the run state set it, before the modified-run notice is added. */
  let basePersistence: ResultsPersistence = GUEST_IDLE;

  function setPersistence(base: ResultsPersistence): void {
    basePersistence = base;
    // A modified run says so on its results screen and offers no Keep progress (`D-541`).
    const owned = started === null ? base : { ...base, ownedAtStart: started.ownedCreatureIds };
    const flagged: ResultsPersistence = isRunModified()
      ? { ...owned, modifiedNotice: NOTICE_MODIFIED_RUN }
      : owned;
    // The stress scene says so in the HUD and on the results, and offers no Keep progress (D-557).
    const next: ResultsPersistence =
      deps.scenario === undefined ? flagged : { ...flagged, stressScene: true };
    if (
      next.stressScene === persistence.stressScene &&
      next.modifiedNotice === persistence.modifiedNotice &&
      next.ownedAtStart === persistence.ownedAtStart &&
      next.guest === persistence.guest &&
      next.saving === persistence.saving &&
      next.kept === persistence.kept &&
      next.balance === persistence.balance &&
      next.loot === persistence.loot &&
      next.cloud === persistence.cloud &&
      next.rank === persistence.rank
    ) {
      return;
    }
    persistence = next;
    for (const listener of listeners) listener(next);
  }

  /** Publish `state` only while it is still the live run: a Retry has moved on otherwise. */
  function publish(state: RunState): void {
    if (run !== state) return;
    setPersistence({
      guest: true,
      saving: state.keep === "saving",
      kept: state.keep === "kept",
      ...(state.balance === undefined ? {} : { balance: state.balance }),
      ...(state.loot === undefined ? {} : { loot: state.loot }),
      ...(state.cloud ? { cloud: true } : {}),
      ...(state.rank === undefined ? {} : { rank: state.rank }),
    });
  }

  function refusedWrite(): boolean {
    // A modified run (the dev admin overlay applied an override or a command) saves nothing and
    // unlocks nothing (`DECISIONS.md` D-541).
    if (isRunModified()) {
      deps.onNotice(NOTICE_MODIFIED_RUN);
      return true;
    }
    if (deps.saveWritable()) return false;
    const line = deps.saveRefusalNotice();
    if (line !== null) deps.onNotice(line);
    return true;
  }

  /** Returns whether the run may write at all (false: refused, the notice is already shown). */
  async function settleRank(state: RunState): Promise<boolean> {
    const result = state.result;
    if (result === null || refusedWrite()) return false;
    try {
      const base = await deps.save.getCharacter(state.creatureId);
      if (base.load.notice !== null) deps.onNotice(base.load.notice);
      const write = await deps.save.settleCharacterRank(
        state.creatureId,
        foldCharacterRank(base.doc, result),
      );
      if (!write.written && write.reason !== "unchanged") deps.onNotice(NOTICE_RANK_NOT_SAVED);
    } catch {
      deps.onNotice(NOTICE_RANK_NOT_SAVED);
    }
    return true;
  }

  function buildSim(runSeed: number, events: EventSink): Sim {
    if (started === null) throw new Error("RunLifecycle: a run was built before start()");
    const tap = currentRunDevTap();
    const setup =
      tap === null ? { ...started.setup, runSeed } : tap.adjustSetup({ ...started.setup, runSeed });
    // A class the dev admin overlay chose is the overlay's to grant: that run is modified, so it
    // saves nothing (`DECISIONS.md` D-541). Production passes the profile's list untouched.
    const owned =
      tap === null || started.ownedCreatureIds.includes(setup.creatureId)
        ? started.ownedCreatureIds
        : [...started.ownedCreatureIds, setup.creatureId];
    const sim = createRunSim(setup, deps.content ?? loadRunContent(), events, {
      ownedCreatureIds: owned,
      reduceMotion: started.reduceMotion,
      equippedGear: started.equippedGear,
      allocatedNodes: started.allocatedNodes,
    });
    const weaponBaseId = started.equippedGear.find(
      (item) => baseItemById(item.baseId)?.slot === "weapon",
    )?.baseId;
    // Only a sim that was built is a run: a refused creature leaves the previous state alone.
    run = {
      seed: runSeed,
      creatureId: started.setup.creatureId,
      sealSetup: {
        difficulty: setup.difficulty,
        ...(setup.challengeId === undefined ? {} : { challengeId: setup.challengeId }),
        // R-23.43: the equipped weapon's base, for its mastery at the settle.
        ...(weaponBaseId === undefined ? {} : { weaponBaseId }),
      },
      result: null,
      rankStarted: false,
      keep: "idle",
      balance: undefined,
      loot: undefined,
      cloud: false,
      rank: undefined,
      history: null,
    };
    setPersistence(GUEST_IDLE);
    return sim;
  }

  /**
   * `12` §17 — the play history entry for the finished run: the frozen result, the build picks in
   * order and the defense figures, as the results screen shows them. The id pairs the wall-clock
   * end time with the seed, so two devices never mint the same id for different runs.
   */
  function historyEntry(
    state: RunState,
    result: RunResult,
    ui: ReturnType<RunUiStore["getState"]>,
  ): RunHistoryEntry | null {
    if (started === null) return null;
    const endedAt = Date.now(); // wall clock at L6 is legal; the sim never reads it (R-16.3)
    return {
      id: `${endedAt}-${state.seed}`,
      endedAt,
      creatureId: state.creatureId,
      difficulty: started.setup.difficulty,
      summary: result,
      picks: ui.tally.picks.map((pick) => ({
        upgradeDefId: pick.upgradeDefId,
        category: pick.category,
        newLevel: pick.newLevel,
      })),
      defense:
        ui.defense === null
          ? null
          : { roundsCleared: ui.defense.roundsCleared, devotionEarned: ui.defense.devotionEarned },
    };
  }

  /** Hand the finished run's tape to the shell, unless the run was modified. */
  async function offerRecording(state: RunState, result: RunResult): Promise<void> {
    if (deps.onRunRecorded === undefined || started === null) return;
    const setup = started.setup;
    const hasBuild =
      started.equippedGear.length > 0 || Object.keys(started.allocatedNodes).length > 0;
    try {
      const tape = await driver.finishRecording();
      if (tape === null || isRunModified() || run !== state) return;
      deps.onRunRecorded(
        {
          tape,
          result,
          setup,
          seed: state.seed,
          contentVersion: (deps.content ?? loadRunContent()).contentVersion,
          hasBuild,
        },
        (rank) => {
          state.rank = rank;
          publish(state);
        },
      );
    } catch {
      // A tape that cannot be built is a run that is not ranked; the run itself is unaffected.
    }
  }

  /** Convert the finished run (Essence, unlocks, statistics) once; a failed write is retried once. */
  function keepRun(state: RunState, retriesLeft: number): void {
    if (disposed || state.result === null || state.keep !== "idle") return;
    state.keep = "saving";
    publish(state);
    deps.save.settleRun({ ...state.result, setup: state.sealSetup }).then(
      (committed) => {
        state.keep = "kept";
        // A re-delivered conversion commits nothing and reports no balance (`12` §8.1.2).
        if (!committed.alreadySettled) {
          state.balance = committed.newBalance;
          state.loot = committed.loot;
        }
        publish(state);
      },
      () => {
        // The conversion did not commit (`12` §8.1.2's guard makes a re-delivery safe).
        state.keep = "idle";
        if (retriesLeft > 0) {
          keepRun(state, retriesLeft - 1);
          return;
        }
        deps.onNotice(NOTICE_KEEP_FAILED);
        publish(state);
      },
    );
  }

  /** The bridge command; the results screen no longer offers it, the run end does it itself. */
  function keepProgress(): void {
    const state = run;
    if (state === null || state.result === null || state.keep !== "idle") return;
    if (refusedWrite()) return;
    keepRun(state, 0);
  }

  const driver = createRunDriver(host, store, {
    createRenderer: deps.createRenderer,
    createInput: deps.createInput,
    reduceMotion: () => deps.settings().reducedMotion,
    look: deps.settings,
    ...(deps.onEnemySeen === undefined
      ? {}
      : {
          bestiary: createBestiaryTracker(() => deps.settings().bestiarySeen, deps.onEnemySeen),
        }),
    newSeed: deps.newSeed,
    requestFrame: deps.requestFrame,
    cancelFrame: deps.cancelFrame,
    ...(deps.onRestartFailure === undefined ? {} : { onRestartFailure: deps.onRestartFailure }),
    ...(deps.audio === undefined ? {} : { audio: deps.audio }),
    ...(deps.scenario === undefined ? {} : { scenario: deps.scenario }),
    buildSim,
    ...(deps.onRunRecorded === undefined
      ? {}
      : {
          recordRun: (runSeed: number) => {
            if (started === null || currentRunDevTap() !== null) return null;
            const { setup } = started;
            return {
              contentVersion: (deps.content ?? loadRunContent()).contentVersion,
              build: deps.build ?? "dev",
              runSeed,
              mode: setup.mode,
              difficulty: setup.difficulty,
              creatureId: setup.creatureId,
              ...(setup.mapId === undefined ? {} : { mapId: setup.mapId }),
              ...(setup.challengeId === undefined ? {} : { challengeId: setup.challengeId }),
              reduceMotion: started.reduceMotion,
              gear: started.equippedGear,
              nodes: started.allocatedNodes,
            };
          },
        }),
    hostCommands: {
      quitToMenu: () => {
        if (!disposed) deps.onQuitToMenu();
      },
      keepProgress,
    },
  });

  // The run's result reaches the store once, atomically with its projection. That edge is the
  // results step: the rank is settled from a microtask, outside the frame that crossed it.
  const unsubscribeModified = subscribeRunModified(() => setPersistence(basePersistence));
  const unsubscribe = store.subscribe((state, previous) => {
    if (state.result === null || previous.result !== null) return;
    const live = run;
    if (live === null || live.rankStarted) return;
    const frozen = driver.currentResult();
    if (frozen === null) return;
    live.result = frozen;
    live.rankStarted = true;
    if (deps.signedIn?.() === true) {
      live.cloud = true;
      publish(live);
    }
    live.history = historyEntry(live, frozen, state);
    void offerRecording(live, frozen);
    // Every end path saves the run on its own: rank first, then the play history and the account
    // half (no prompt). The history shares the rank's write gate, so a modified run is not listed.
    queueMicrotask(() => {
      void settleRank(live).then((writable) => {
        if (!writable || run !== live) return;
        if (live.history !== null) void deps.save.appendRunHistory(live.history);
        keepRun(live, 1);
      });
    });
  });

  return {
    store,
    bridge: driver.bridge,
    persistence: () => persistence,
    subscribePersistence(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setup: () => started?.setup ?? null,
    reduceMotion: () => started?.reduceMotion ?? false,
    start(setup, ownedCreatureIds, equippedGear = [], allocatedNodes = {}) {
      if (disposed) return;
      const settings = deps.settings();
      // R-23.38: a challenge with a forced difficulty plays at it, whatever the setting says.
      const difficulty: RunDifficulty =
        challengeById(setup.challengeId)?.forcedDifficulty ?? settings.difficulty;
      started = {
        setup: { ...setup, difficulty },
        ownedCreatureIds,
        reduceMotion: settings.reducedMotion,
        equippedGear: equippedGear.slice(),
        allocatedNodes: { ...allocatedNodes },
      };
      driver.start();
    },
    requestPointerLock: () => driver.requestPointerLock(),
    onVisibilityChange: (hidden) => driver.onVisibilityChange(hidden),
    dispose() {
      if (disposed) return;
      disposed = true;
      unsubscribe();
      unsubscribeModified();
      listeners.clear();
      driver.dispose();
      run = null;
    },
  };
}
