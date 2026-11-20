/**
 * `services/input` — the input service's public interface (`08` §10.1,
 * `09` §5.3). L3. Types only; the implementation exports a factory of type
 * {@link CreateInputService}.
 *
 * The service samples the keyboard and pointer once per rendered frame and latches
 * exactly one `InputFrame` (R-14.6) that `stepSimulation` consumes for every tick in
 * that frame (R-14.8: no input is sampled from the OS inside the sim). It owns the
 * yaw/pitch accumulator, the sensitivity and the pitch clamp (R-4.2); `aimYaw` and
 * `aimPitch` are derived from pointer deltas and nothing render-derived enters them
 * (`09` §5.3, R-14.7). `render/camera` reads those two fields and never writes.
 *
 * Keys the UI owns (menus, level-up selection, pause) never reach the service
 * (`08` §10.1). The service owns the gameplay keys of `08` §10.2.
 */

import type { SessionPhase } from "@/core/content-enums";
import type { InputFrame } from "@/core/input";
import type { InputDevices } from "./input-devices";

/** What the composition root hands the service at creation. */
export interface InputServiceDeps {
  /**
   * The element carrying the pointer-lock request (a click on it requests the lock,
   * `08` §10.3). Gameplay keys are listened at its owner document (`08` §10.7), not
   * on this element. Listeners are removed by {@link InputService.dispose}.
   */
  readonly target: HTMLElement;
  /**
   * Called when the pointer lock exits while the session is `RUN_ACTIVE` or
   * `BOSS_INTRO` and the exit was not the service's own (`08` §10.3). The caller
   * turns it into `RunUiBridge.pause()`. The service never mutates the session itself.
   */
  readonly onPauseRequest: () => void;
  /**
   * Called from `sampleFrame` with a mask of the pad buttons pressed this frame (bit = standard
   * index, R-33.10) while the phase is not live, so the overlay on screen can act on them. A
   * stick direction arrives as its d-pad button. Absent, the presses are dropped.
   */
  readonly onMenuPress?: (buttons: number) => void;
  /**
   * The app-lifetime device owner (R-33.1). Absent, the service reads the keyboard and
   * pointer only. `sampleFrame` polls it, once per rendered frame.
   */
  readonly devices?: InputDevices;
}

/** The input service (`08` §10.1, §10.3; R-14.6, R-18.2). */
export interface InputService {
  /**
   * Sample the devices and return this frame's latched `InputFrame` (R-14.6).
   * Called once per rendered frame, before the tick batch. `seq` increases by one per
   * call. `pressed` holds the rising edges since the last sample a tick read: edges
   * handed to a frame that stepped no tick come back through
   * {@link InputService.noteTicksStepped} and reappear in the next sample under a
   * fresh `seq`. Consuming each edge in exactly one tick is the sim's rule (R-18.2),
   * not the caller's.
   *
   * `frameDeltaS` is the rendered frame's delta in seconds. It scales the right stick's look
   * rate into `aimYaw` and `aimPitch` (R-33.4), after a clamp to the R-14.2 ceiling; the
   * mouse and the sim never read it. Absent, it is 0 and no stick look integrates.
   *
   * The returned object is owned by the service and valid until the next call: the
   * caller must not retain or mutate it. This keeps the frame allocation-free on the
   * render-loop hot path (`AGENTS.md` §4).
   */
  sampleFrame(frameDeltaS?: number): Readonly<InputFrame>;
  /**
   * Report how many ticks the sim ran for the frame returned by the latest
   * {@link sampleFrame} call — the count `SimLoop.frame` returned
   * (`services/clock`), called synchronously right after it.
   *
   * `0` means the frame stepped no tick, so nothing read the frame's `pressed`
   * edges: they return to the service and the next sample re-offers them under a
   * fresh `seq`, where `sim/input-edges`' per-`seq` dedupe hands each bit to
   * exactly one tick (R-18.2). One or more means a tick read them and nothing is
   * re-offered. The report is synchronous, and the phase-change and focus-loss
   * clears drop the edges with it, so no press is restored across a session-state
   * change or a blur (R-18.2, `08` §10.7).
   */
  noteTicksStepped(count: number): void;
  /**
   * Tell the service the session's current phase. While the phase is not
   * `RUN_ACTIVE` or `BOSS_INTRO` the frame has zero `move` and no `buttons`, and
   * pressed edges are cleared on every entry into a phase (R-18.2, `08` §10.1). The
   * service releases the pointer lock itself when the session leaves a live phase
   * (`08` §10.3).
   */
  setSessionPhase(phase: SessionPhase): void;
  /** Mouse sensitivity (R-4.2): scales yaw and pitch deltas, never the pitch limits. */
  setCamSensitivity(camSensitivity: number): void;
  /**
   * Invert the pointer's vertical axis (`08` §11.1, session-only). Flips the sign of the
   * pitch delta only: yaw, the pitch clamp and the key edges are untouched.
   */
  setInvertY(invertY: boolean): void;
  /**
   * Request the pointer lock. Must be called from a user gesture (`08` §10.3). The
   * promise rejects when the browser refuses; the caller does not retry
   * automatically.
   */
  requestPointerLock(): Promise<void>;
  /**
   * Release the pointer lock while one is held; a no-op while none is held. The
   * live-`P` pause alias (`08` §10.2, §10.3): the pause arrives on the
   * `pointerlockchange` edge below — this method never calls
   * {@link InputServiceDeps.onPauseRequest} and sets no button bit (`02` §3.5).
   */
  releasePointerLock(): void;
  /** Remove every listener and release the pointer lock. The service is unusable afterwards. */
  dispose(): void;
}

/** The factory the implementation exports. */
export type CreateInputService = (deps: InputServiceDeps) => InputService;
