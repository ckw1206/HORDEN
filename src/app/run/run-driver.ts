/**
 * `app/run/run-driver` — the run's lifecycle and frame loop (`08` §3.2, §3.4; `02` §3, §9).
 * L6. No DOM: the host element is opaque here, handed to the renderer and input factories, so
 * the whole flow runs headless in a test.
 *
 * A driver owns at most one live run. A run owns a sim, a renderer, an input service and the
 * fixed-step loop around them, and is built and torn down as a unit:
 *
 * - **Frame.** Each animation frame samples the input service once, hands that latched
 *   frame to the `SimLoop` for every tick of the frame (R-14.6), reports the stepped-tick
 *   count back to the service so an edge no tick read is re-offered (R-18.2), publishes the
 *   render snapshot with the loop's `alpha` (R-2.12), draws it, and pushes the throttled UI
 *   projection into the store when one is due (`02` §9.2). Wall time enters only as the
 *   frame delta the loop turns into whole ticks; the sim never sees a clock (R-16.3).
 * - **One sim at a time.** Two sims must never step together, so a restart disposes the old
 *   run (its frame callback is cancelled, its loop and input and renderer released) before
 *   the new sim exists. {@link RunDriver.start} is the only place a run is built, and it
 *   begins by disposing the current one, so a repeated start (a hot reload, a double mount)
 *   leaves exactly one run stepping.
 * - **Results.** When the session reaches `RUN_RESULTS` the frozen `RunResult` the sim built
 *   is handed to the store as a `RunResultSummary` (`08` §8.3).
 * - **F2 tally.** The sim's events fan out to the hit-flash sink and to the UI-side build and
 *   run-stat tally (`08` §8.1). The tally is reset at each run start with the player's handle
 *   and the run seed, and its snapshot is pushed into the store with the frame's other figures.
 */

import type { BestiaryTracker } from "./bestiary-tracker";
import type { InputFrame } from "@/core/input";
import type { EventSink, RunResultSummary, RunUiBridge, UiProjection } from "@/core/contracts";
import {
  createUiProjection,
  publishRenderSnapshot,
  publishUiProjectionIfDue,
  stepSimulation,
} from "@/sim";
import type { RunResult, Sim } from "@/sim";
import { createSimLoop, type SimLoop } from "@/services/clock";
import type { CreateInputService, InputService } from "@/services/input";
import {
  CAMERA_CONFIG,
  IMPACT_KIND,
  REWARD_KIND,
  type CreateRunRenderer,
  type ImpactKind,
  type RewardKind,
  type LookSettings,
  type RunRenderer,
} from "@/render/scene";
import { ABILITY_DEFS, abilityDefsById } from "@/content/abilities";
import { playerHandleOf } from "@/sim/player";
import { createAbilityStats, fillAbilityStats } from "@/sim/abilities";
import type { EntityHandle } from "@/core/ids";
import { createRunTally, type RunUiStore } from "@/ui";
import { createRunAudio, type AudioPort, type RunAudio } from "./audio-sink";
import {
  createHitFlashSink,
  type CastRecord,
  type HitFlashRecord,
  type HitFlashSink,
  type ImpactRecord,
  type StatusRecord,
  type RewardRecord,
  type WispRecord,
} from "./hit-flash-sink";
import { createPresentationGate, type PresentationGate } from "./presentation-hold";
import { createMinimapProjector, type MinimapProjector } from "./minimap";
import { altarToTape } from "../replay/altar-codec";
import { buildDefenseView, defenseViewKey } from "./defense-view";
import { createReactionProjector, type ReactionProjector } from "./reactions";
import { copyProjection } from "./projection-copy";
import { createRunSim, loadRunContent, P1_RUN_SETUP } from "./create-run-sim";
import { currentRunDevTap } from "./run-dev-tap";
import { createRunUiBridge, type BridgeHost } from "./run-ui-bridge";
import { stateHash } from "@/sim/hash";
import { requireRegion } from "@/content/maps";
import {
  createRunRecorder,
  type RecordedTape,
  type RunRecorder,
  type RunRecorderInit,
} from "../replay";

/**
 * A scripted run (the `13` §10 stress scene, D-557): it builds the run's sim, supplies each
 * tick's input in place of the input service's, and does work at the tick's edges. The driver
 * steps one tick at a time under a scenario, so the work runs at every tick boundary.
 */
export interface RunScenario {
  /** Build the run's sim, publishing its events to `events`; the scenario owns the seed. */
  buildSim(events: EventSink): Sim;
  /** Runs before each tick. */
  beforeTick(sim: Sim): void;
  /** The input frame of the tick numbered `tick`. */
  inputAt(tick: number): InputFrame;
  /** Runs after each tick. */
  afterTick(sim: Sim): void;
}

/** The seams a {@link RunDriver} is built from. */
/** A lock loss this soon after a resume is the closing key press, not a pause request (ms). */
const RESUME_PAUSE_GUARD_MS = 300;

/**
 * D-704: how long a run waits for its models before its first frame. A presentation bound, not a
 * game rule: a slower load starts the run anyway, and a model that is still loading or failed
 * keeps its stand-in.
 */
export const MODELS_LOAD_WAIT_MS = 20_000;

export interface RunDriverDeps {
  /** Mount a renderer into a host; throws when WebGL is unavailable. */
  readonly createRenderer: CreateRunRenderer;
  /** Build the input service over a focusable target. */
  readonly createInput: CreateInputService;
  /**
   * Whether the player has asked for reduced motion, read from the live settings every
   * frame and handed to the renderer. The setting is live for rendering; only the sim's
   * copy is frozen at run start (`R-4.6`, `R-14.11`).
   */
  readonly reduceMotion: () => boolean;
  /** A millisecond clock for the resume guard; `Date.now` when absent. Never read by the sim. */
  readonly now?: () => number;
  /** The look-and-feel settings, read live like `reduceMotion` (`R-28.15`, `R-29.14`, `R-24.16`, `R-4.14`); the defaults when absent. */
  readonly look?: () => LookSettings;
  /** D-667: notes the Bestiary entries each published frame shows; none when absent. */
  readonly bestiary?: BestiaryTracker;
  /** A new u32 run seed, from the session RNG (R-1.2). */
  readonly newSeed: () => number;
  /**
   * Build the sim for a seed, publishing its events to `events`. Defaults to the Classic run
   * over the authored content.
   */
  readonly buildSim?: (runSeed: number, events: EventSink) => Sim;
  /** A scripted run in place of the player's (the stress scene); absent, the run is the player's. */
  readonly scenario?: RunScenario;
  /** Schedule `callback` for the next frame; returns a cancel token. */
  readonly requestFrame: (callback: (nowMs: number) => void) => number;
  /** Cancel a scheduled frame. */
  readonly cancelFrame: (token: number) => void;
  /**
   * Called when a Retry from the UI cannot build the next run (for example the WebGL context
   * was lost). The old run is already gone, so the caller must replace the page's content.
   * Absent, the error propagates to the Retry's caller. The first {@link RunDriver.start}
   * always throws instead: its caller owns the page.
   */
  readonly onRestartFailure?: (error: unknown) => void;
  /** The shell's and the save flow's commands, reached through the bridge. */
  readonly hostCommands?: Pick<BridgeHost, "quitToMenu" | "keepProgress">;
  /** Where the run finds the audio engine (`09` §9); absent, the run is silent. */
  readonly audio?: AudioPort;
  /**
   * The leaderboard tape's header for a run with this seed (`17` §15.2), or `null` for a run
   * that must not be recorded. Absent, no run is recorded.
   */
  readonly recordRun?: (runSeed: number) => RunRecorderInit | null;
}

/** The driver over one page's runs. */
export interface RunDriver {
  /** The command surface the UI holds. It reaches whichever run is live. */
  readonly bridge: RunUiBridge;
  /** Dispose the current run, if any, and build a fresh one with a new seed. */
  start(): void;
  /**
   * The frozen `RunResult` of the live run once it has reached `RUN_RESULTS`, else `null`
   * (`05` §6.4). The save flow settles from this, never from the summary.
   */
  currentResult(): RunResult | null;
  /**
   * The finished run's tape (`17` §15.2): gzip blob and the hash of the tick the run ended on.
   * `null` while the run is live, when recording is off, or when the run was modified.
   */
  finishRecording(): Promise<RecordedTape | null>;
  /** Request the pointer lock on the live run's input service (a user gesture's job). */
  requestPointerLock(): void;
  /** Forward `document.hidden` (R-14.5). */
  onVisibilityChange(hidden: boolean): void;
  /** Stop the run and release everything it holds. The driver starts no run afterwards. */
  dispose(): void;
}

/** Everything one run owns. */
const CAST_DEFS: ReadonlyMap<string, (typeof ABILITY_DEFS)[number]> = new Map(
  ABILITY_DEFS.map((def) => [def.id as string, def]),
);
const castStats = createAbilityStats();

/** The level-scaled radius of the player's own ability `skillId` (D-652), or 0 when it has none. */
function castRadiusM(sim: Sim, skillId: string): number {
  const slots = sim.world.slots;
  const def = CAST_DEFS.get(skillId);
  if (slots === null || def === undefined) return 0;
  for (let i = 0; i < slots.active.length; i += 1) {
    const instance = slots.active[i];
    if (instance !== null && instance !== undefined && instance.defId === skillId) {
      return fillAbilityStats(def, instance.level, castStats).radiusM;
    }
  }
  return 0;
}

interface ActiveRun {
  readonly sim: Sim;
  /** The sim's events: each frame drains its hit targets into the renderer's flash. */
  readonly hits: HitFlashSink;
  readonly renderer: RunRenderer;
  readonly input: InputService;
  readonly loop: SimLoop;
  /** The sim fills this in place; the store gets a copy of it. */
  readonly projection: UiProjection;
  /** The frame callback, bound to this run once and handed to `requestFrame` every frame. */
  readonly onFrame: (nowMs: number) => void;
  /**
   * Flashes one handle on this run's renderer and says whether the flash landed on the
   * player; bound once, and it fills one reused info record, so draining hits allocates
   * nothing (AGENTS.md §4).
   */
  readonly flashTarget: (handle: number, info: HitFlashRecord) => void;
  readonly castSkill: (info: CastRecord) => void;
  readonly bankEssence: (info: WispRecord) => void;
  readonly impact: (info: ImpactRecord) => void;
  /** The run's audio queue; `null` when the host wires no audio. */
  readonly audio: RunAudio | null;
  readonly status: (info: StatusRecord) => void;
  readonly reward: (info: RewardRecord) => void;
  /** The beat between a phase and its overlay (`R-28.9`, `R-28.12`). */
  readonly gate: PresentationGate;
  /** The HUD reaction view-model's builder (`R-28.13`). */
  readonly reactions: ReactionProjector;
  /** The HUD minimap view-model's builder (`R-28.16`). */
  readonly minimap: MinimapProjector;
  /** D-682: the last goddess defense view published, as its change key. */
  defenseKey: string;
  /** The run's tape recorder; `null` when the host asks for none. */
  readonly recorder: RunRecorder | null;
  frameToken: number | null;
  lastFrameMs: number | null;
  disposed: boolean;
}

const ABILITY_BY_ID = abilityDefsById(ABILITY_DEFS);

/**
 * D-652: tell the renderer which owned skills are at their maximum level, so their casts, bodies
 * and impacts draw the max-level look. Four active slots a frame, no allocation.
 */
function markMaxedSkills(sim: Sim, renderer: RunRenderer): void {
  if (renderer.setSkillMaxed === undefined) return;
  renderer.clearSkillsMaxed?.();
  const slots = sim.world.slots;
  if (slots === null) return;
  for (let i = 0; i < slots.active.length; i += 1) {
    const instance = slots.active[i];
    if (instance === null || instance === undefined) continue;
    const def = ABILITY_BY_ID.get(instance.defId as string);
    if (def !== undefined && instance.level >= def.levelMax) {
      renderer.setSkillMaxed(instance.defId as string, true);
    }
  }
}

/** Build the driver. `host` is the focusable element that holds the canvas and takes input. */
export function createRunDriver(
  host: HTMLElement,
  store: RunUiStore,
  deps: RunDriverDeps,
): RunDriver {
  const scenario = deps.scenario;
  const buildSim =
    (scenario === undefined
      ? undefined
      : (_seed: number, events: EventSink): Sim => scenario.buildSim(events)) ??
    deps.buildSim ??
    ((runSeed: number, events: EventSink): Sim =>
      createRunSim({ ...P1_RUN_SETUP, runSeed }, loadRunContent(), events));
  let current: ActiveRun | null = null;
  let disposed = false;
  // One tally for the driver's life; each run resets it (`08` §8.1).
  const tally = createRunTally();

  /** When the last resume happened, for the lock-loss pause guard below. */
  let lastResumeMs = Number.NEGATIVE_INFINITY;
  const innerBridge = createRunUiBridge({
    sim: () => current?.sim ?? null,
    onResumed: () => {
      lastResumeMs = deps.now?.() ?? Date.now();
      // R-14.9, R-18.9: resuming restarts the accumulator at 0. The loop clears it on the
      // visibility edge; resuming is that same "do not bank the time away" rule.
      current?.loop.onVisibilityChange(false);
      // Resume is a user gesture (a click or a key), so the lock may be asked for here
      // (`08` §10.3). A refusal leaves the player to click the canvas.
      void current?.input.requestPointerLock().catch(() => undefined);
    },
    restart: restartRun,
    ...(deps.hostCommands?.quitToMenu === undefined
      ? {}
      : { quitToMenu: deps.hostCommands.quitToMenu }),
    ...(deps.hostCommands?.keepProgress === undefined
      ? {}
      : { keepProgress: deps.hostCommands.keepProgress }),
  });

  // Each command that reaches the sim is also written to the run's tape, in order with the
  // steps, so a replay applies it at the same point (`17` §15.2).
  const bridge: RunUiBridge = {
    ...innerBridge,
    pause() {
      current?.recorder?.command({ op: "pause" });
      innerBridge.pause();
    },
    resume() {
      current?.recorder?.command({ op: "resume" });
      innerBridge.resume();
    },
    abandonRun() {
      current?.recorder?.command({ op: "abandon" });
      innerBridge.abandonRun();
    },
    selectUpgrade(upgradeDefId, replaceSlot) {
      current?.recorder?.command(
        replaceSlot === undefined
          ? { op: "select", upgradeDefId }
          : { op: "select", upgradeDefId, replaceSlot },
      );
      innerBridge.selectUpgrade(upgradeDefId, replaceSlot);
    },
    skipLevelUp() {
      current?.recorder?.command({ op: "skip" });
      innerBridge.skipLevelUp();
    },
    defense(command) {
      current?.recorder?.command({ op: "altar", ...altarToTape(command) });
      innerBridge.defense?.(command);
    },
  };

  function disposeRun(run: ActiveRun): void {
    if (run.disposed) return;
    run.disposed = true;
    currentRunDevTap()?.runEnded();
    if (run.frameToken !== null) deps.cancelFrame(run.frameToken);
    run.frameToken = null;
    run.loop.dispose();
    run.input.dispose();
    run.audio?.dispose();
    run.renderer.dispose();
  }

  /** The frozen result of a finished run that the store does not hold yet, else `null`. */
  function resultToHandOver(run: ActiveRun): RunResultSummary | null {
    if (run.sim.world.run.phase !== "RUN_RESULTS" || store.getState().result !== null) return null;
    // The termination system freezes the `RunResult` into the scratch the tick the session
    // enters `RUN_RESULTS` (`05` §6.4). Assigning it to the summary type is checked by the
    // compiler: every summary field has the name and type of the `RunResult` field.
    const result = run.sim.terminationScratch.result as RunResult | null;
    if (result === null) return null;
    const summary: RunResultSummary = result;
    return summary;
  }

  /**
   * Push what this frame produced into the store. The results screen opens on the projection's
   * phase and reads the result, so a frame that has both hands them over in one store update:
   * no render sees `RUN_RESULTS` without its figures.
   */
  function publishToStore(run: ActiveRun): void {
    const projectionDue = publishUiProjectionIfDue(run.sim, run.projection);
    const result = resultToHandOver(run);
    const state = store.getState();
    // The tally rides the projection's cadence (`08` §6.3: no HUD element reads a per-frame
    // source): the 10 Hz heartbeat, every edge (a pause or a level-up opening) and the result.
    if (projectionDue || result !== null) state.setTally(tally.snapshot());
    if (projectionDue && result !== null) {
      state.setProjectionAndResult(copyProjection(run.projection), result);
    } else if (projectionDue) {
      state.setProjection(copyProjection(run.projection));
    } else if (result !== null) {
      state.setResult(result);
    }
  }

  /** How the finished run ended, for the run-end beat; the beat is only a picture, so a missing result reads as a defeat. */
  function outcomeOf(run: ActiveRun): "victory" | "defeat" {
    const result = run.sim.terminationScratch.result as RunResult | null;
    return result?.outcome === "victory" ? "victory" : "defeat";
  }

  function frame(run: ActiveRun, nowMs: number): void {
    if (run.disposed) return;
    run.frameToken = null;
    const rawDeltaSeconds =
      run.lastFrameMs === null ? 0 : Math.max(0, (nowMs - run.lastFrameMs) / 1000);
    run.lastFrameMs = nowMs;
    // The dev admin overlay (absent in production) scales or holds the sim's time here and runs
    // its queued work at this tick boundary (`DECISIONS.md` D-541).
    const tap = currentRunDevTap();
    const plan = tap === null ? null : tap.beforeFrame(run.sim);
    if (tap !== null) run.recorder?.taint();
    const deltaSeconds = plan === null ? rawDeltaSeconds : rawDeltaSeconds * plan.timeScale;
    // The presentation sees at most the `09` §5.2 ceiling: a long stall must not move the
    // follow springs or the framing blend a whole step. The loop keeps the raw delta —
    // its sub-step clamp and discard policy are owned by `services/clock` (`R-14.2`).
    const drawDt = Math.min(CAMERA_CONFIG.maxDrawDtS, rawDeltaSeconds);

    const sim = run.sim;
    run.input.setSessionPhase(sim.world.run.phase);
    const input = run.input.sampleFrame(drawDt);
    // The stepped-tick count goes straight back to the service: a frame that
    // stepped no tick read no `pressed` edge, and its edges must reappear in the
    // next sample so the press still reaches exactly one tick (R-14.6, R-18.2).
    let stepped = run.loop.frame(deltaSeconds, input);
    if (plan !== null && plan.stepTicks > 0) {
      stepSimulation(sim, plan.stepTicks, input);
      stepped += plan.stepTicks;
    }
    run.input.noteTicksStepped(stepped);
    // The tick batch may have changed the phase (a level-up opens, the player dies); the
    // service releases the pointer lock on leaving a live phase, so tell it before the draw.
    run.input.setSessionPhase(sim.world.run.phase);

    run.hits.drain(run.flashTarget);
    run.hits.drainCasts(run.castSkill);
    run.hits.drainWisps(run.bankEssence);
    // After the hits, so a critical hit that killed a unit is known when its death arrives.
    run.hits.drainImpacts(run.impact);
    run.hits.drainStatuses(run.status);
    run.hits.drainRewards(run.reward);
    // The overlay of a phase waits for its beat; the hold is set before this frame's projection
    // can reach the store, so no render sees the overlay early (`R-28.9`, `R-28.12`).
    if (run.gate.observe(sim.world.run.phase, () => outcomeOf(run))) {
      run.renderer.runEnded?.(outcomeOf(run));
    }
    run.gate.step(drawDt);
    // Pause, and the level-up offer once its overlay is up, stop the picture along with the sim.
    const phaseNow = sim.world.run.phase;
    run.renderer.setPresentationFrozen?.(
      phaseNow === "PAUSED" || (phaseNow === "LEVEL_UP" && run.gate.hold === "none"),
    );
    store.getState().setHold(run.gate.hold);
    markMaxedSkills(sim, run.renderer);
    run.renderer.setReducedMotion?.(deps.reduceMotion());
    if (deps.look !== undefined) run.renderer.setLook?.(deps.look());
    // A clamped delta means the gap the springs would have eased across is gone; snap the
    // rig instead (`09` §5.2).
    if (drawDt < rawDeltaSeconds) run.renderer.resetView?.();
    const snapshot = publishRenderSnapshot(sim, run.loop.alpha);
    deps.bestiary?.observe(snapshot);
    run.renderer.draw(snapshot, drawDt, input);
    run.audio?.frame(snapshot, drawDt, input.aimYaw, sim.world.run.phase === "PAUSED");
    run.reactions.update(snapshot, input.aimYaw, drawDt);
    // A hit or a level changes the state outside `update`, so publish on any difference.
    if (run.reactions.state !== store.getState().reactions) {
      store.getState().setReactions(run.reactions.state);
    }
    if (run.minimap.update(snapshot, input.aimYaw, run.projection.regionNameKey || null, drawDt)) {
      store.getState().setMinimap(run.minimap.state);
    }

    if (sim.defense !== undefined) {
      const view = buildDefenseView(sim);
      const key = defenseViewKey(view);
      if (key !== run.defenseKey) {
        run.defenseKey = key;
        store.getState().setDefense(view);
      }
    }

    publishToStore(run);
    tap?.afterFrame(sim, rawDeltaSeconds * 1000);

    // The frame's own work (a UI callback it triggered) may have disposed the run.
    if (!run.disposed) run.frameToken = deps.requestFrame(run.onFrame);
  }

  function start(): void {
    if (disposed) return;
    // The old run goes first: two sims must never exist stepping at once.
    if (current !== null) disposeRun(current);
    current = null;
    store.getState().reset();

    const hits = createHitFlashSink();
    const runSeed = deps.newSeed();
    let audio: RunAudio | null = null;
    const sim = buildSim(runSeed, {
      emit(event) {
        hits.emit(event);
        tally.ingest(event);
        audio?.emit(event);
      },
    });
    // `08` §16.4: the dash pips show the run's class's dash style.
    store.getState().setDashStyle(sim.world.playerClass?.dashStyle ?? null);
    // The sim emits nothing while it is built, so the player exists before the first event.
    const playerHandle = playerHandleOf(sim.world);
    // A built sim always has its player; without one the tally cannot split damage or deaths
    // on the player, so a dev build says so instead of counting silently against handle -1.
    if (playerHandle === undefined && import.meta.env.DEV) {
      console.warn("run-driver: the built sim has no player entity; the F2 tally counts no player");
    }
    tally.reset(playerHandle ?? (-1 as EntityHandle), runSeed);
    if (deps.audio !== undefined) audio = createRunAudio(deps.audio, playerHandle ?? -1);
    const renderer = deps.createRenderer(host, {
      quality: deps.look?.().graphicsQuality ?? "auto",
    });
    // R-1.18: a Challenge may draw enemies at another size; the run's frozen effects say which.
    renderer.setEnemyScale?.(sim.world.progression.challenge.enemyRenderScale);
    let input: InputService;
    try {
      input = deps.createInput({
        target: host,
        onPauseRequest: () => {
          // The admin panel releases the pointer lock to be clickable; that is not a pause.
          if (currentRunDevTap()?.suppressLockPause() === true) return;
          // One Esc press must not close the menu and open it again: a lock that drops in the
          // same breath as a resume is that press, not a new pause request.
          if ((deps.now?.() ?? Date.now()) - lastResumeMs < RESUME_PAUSE_GUARD_MS) return;
          bridge.pause();
        },
      });
    } catch (error) {
      renderer.dispose();
      throw error;
    }
    const flashInfo = {
      amount: 0,
      wasCrit: false,
      self: false,
      evaded: false,
      element: "",
      abilityId: null as string | null,
      sourceHandle: -1,
    };
    const impactInfo = { cause: 0 as ImpactKind, handle: 0, self: false };
    // A scripted scene is not the player's run, and the dev overlay changes the sim between
    // ticks: neither may ever reach a leaderboard (`17` §15.2).
    const recordInit = scenario === undefined ? (deps.recordRun?.(runSeed) ?? null) : null;
    const recorder = recordInit === null ? null : createRunRecorder(recordInit);
    /** The tick the session enters `RUN_RESULTS` is the tape's last: keep its hash and stop. */
    const sealWhenOver = (): void => {
      if (recorder !== null && !recorder.sealed && sim.world.run.phase === "RUN_RESULTS") {
        recorder.seal(stateHash(sim.world).toString(16).padStart(16, "0"));
      }
    };
    const loop = createSimLoop({
      step: (dtTicks, latched) => {
        if (scenario !== undefined) {
          for (let i = 0; i < dtTicks; i += 1) {
            scenario.beforeTick(sim);
            stepSimulation(sim, 1, scenario.inputAt(sim.world.tick));
            scenario.afterTick(sim);
          }
          return;
        }
        const tap = currentRunDevTap();
        if (tap === null) {
          recorder?.step(dtTicks, latched);
          stepSimulation(sim, dtTicks, latched);
          sealWhenOver();
          return;
        }
        recorder?.taint();
        // One tick at a time, so the tap's per-tick modifiers run at every tick boundary.
        for (let i = 0; i < dtTicks; i += 1) {
          tap.beforeTick(sim);
          stepSimulation(sim, 1, latched);
          tap.afterTick(sim);
        }
      },
      session: {
        get phase() {
          return sim.world.run.phase;
        },
        forcePause: () => bridge.pause(),
      },
    });

    const projection = createUiProjection();
    const reactions = createReactionProjector();
    const minimap = createMinimapProjector();
    const gate = createPresentationGate();
    const run: ActiveRun = {
      sim,
      hits,
      renderer,
      input,
      loop,
      projection,
      onFrame: (nowMs) => frame(run, nowMs),
      // One record per run, filled per hit: the drain runs on the render path and may not
      // allocate (AGENTS.md §4). `self` is app-side knowledge — the run holds the player's
      // handle, the renderer does not (`09` §7.3).
      flashTarget: (handle, info) => {
        flashInfo.amount = info.amount;
        flashInfo.wasCrit = info.wasCrit;
        flashInfo.evaded = info.evaded;
        flashInfo.element = info.element;
        flashInfo.abilityId = info.abilityId;
        flashInfo.sourceHandle = info.sourceHandle;
        flashInfo.self = handle === playerHandle;
        if (flashInfo.self && !flashInfo.evaded) {
          reactions.playerHurt(info.amount, projection.hpMax);
        }
        renderer.flashHit?.(handle, flashInfo);
      },
      castSkill: (info) => {
        info.radiusM = castRadiusM(sim, info.skillId);
        renderer.skillCast?.(info);
      },
      status: (info) => renderer.statusChanged?.(info),
      bankEssence: (info) => renderer.essenceBanked?.(info),
      // One record per run, like `flashInfo`: the drain runs on the render path.
      impact: (info) => {
        impactInfo.cause = info.cause as ImpactKind;
        impactInfo.handle = info.handle;
        impactInfo.self = info.handle === playerHandle;
        if (impactInfo.self && info.cause === IMPACT_KIND.DIED) gate.playerDied();
        renderer.impact?.(impactInfo);
      },
      audio,
      reward: (info) => {
        if (info.cause === REWARD_KIND.LEVEL_UP) reactions.levelReached();
        renderer.reward?.({ cause: info.cause as RewardKind, value: info.value });
      },
      gate,
      reactions,
      minimap,
      defenseKey: "",
      recorder,
      frameToken: null,
      lastFrameMs: null,
      disposed: false,
    };
    current = run;
    host.focus();
    // D-704: the first frame waits for the run's models, so no stand-in shows when play begins.
    // The sim steps nothing meanwhile, and the first frame's delta is 0.
    const models = renderer.modelsLoaded?.(requireRegion(sim.world.stage.regionId).mapId);
    if (models === undefined) {
      run.frameToken = deps.requestFrame(run.onFrame);
    } else {
      store.getState().setHold("loading");
      let begun = false;
      const begin = (): void => {
        clearTimeout(timer);
        if (begun || run.disposed) return;
        begun = true;
        store.getState().setHold("none");
        run.frameToken = deps.requestFrame(run.onFrame);
      };
      const timer = setTimeout(begin, MODELS_LOAD_WAIT_MS);
      void models.then(begin);
    }
    currentRunDevTap()?.runStarted({
      sim,
      renderer,
      restart: restartRun,
      requestPointerLock: () => {
        void input.requestPointerLock().catch(() => undefined);
      },
    });
  }

  /** A Retry from the UI: a run that cannot be built is reported to the page, not thrown into a click. */
  function restartRun(): void {
    try {
      start();
    } catch (error) {
      if (deps.onRestartFailure === undefined) throw error;
      deps.onRestartFailure(error);
    }
  }

  return {
    bridge,
    start,
    currentResult(): RunResult | null {
      if (current === null || current.sim.world.run.phase !== "RUN_RESULTS") return null;
      return current.sim.terminationScratch.result as RunResult | null;
    },
    async finishRecording(): Promise<RecordedTape | null> {
      const run = current;
      if (run === null || run.recorder === null) return null;
      if (currentRunDevTap() !== null) run.recorder.taint();
      return run.recorder.finish();
    },
    requestPointerLock(): void {
      // A refusal leaves the player to click the canvas.
      void current?.input.requestPointerLock().catch(() => undefined);
    },
    onVisibilityChange(hidden: boolean): void {
      current?.loop.onVisibilityChange(hidden);
      // Coming back from hidden: no drawn frame saw the gap, so the rig must not ease
      // across it; the next frame snaps instead (`09` §5.2).
      if (hidden === false) current?.renderer.resetView?.();
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      if (current !== null) disposeRun(current);
      current = null;
    },
  };
}
