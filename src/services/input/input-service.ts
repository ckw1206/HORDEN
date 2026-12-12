/**
 * `services/input` — the input service (`08` §10, `09` §5.3; R-4.2, R-14.6–R-14.8,
 * R-18.2). L3: it imports no three/react/zustand (IR-10) and never mutates the session.
 *
 * Keyboard and pointer events only update held-key state, the pending rising edges
 * and the yaw/pitch accumulator. {@link InputService.sampleFrame} folds that state
 * into the one reused `InputFrame` the sim consumes for every tick of the frame
 * (R-14.6). An edge handed to a frame that stepped no tick is returned by
 * {@link InputService.noteTicksStepped}, so the next sample offers it again and the
 * press still reaches exactly one tick (R-18.2). Nothing render-derived enters
 * `aimYaw` (`09` §5.3, R-14.8).
 */

import type { SessionPhase } from "@/core/content-enums";
import { CAM_PITCH_MAX_RAD, CAM_PITCH_MIN_RAD, DEFAULT_CAMERA_PITCH_RAD } from "@/core/contracts";
import type { InputFrame } from "@/core/input";
import { clamp } from "@/core/math";
import { MAX_SUB_STEPS, TICK_DURATION } from "@/services/clock";
import { createCamTrace } from "./cam-trace";
import { buildKeyBitMap, keyBinds, keyBindingsVersion } from "./action-bindings";
import {
  BUTTON_MASK,
  CAM_SENSITIVITY_DEFAULT,
  CAM_SENSITIVITY_MAX,
  CAM_SENSITIVITY_MIN,
  LOOK_RAD_PER_PIXEL,
  MOVE_BIT,
} from "./constants";
import { createNavIntents, type NavOutput } from "./pad/nav-intent";
import { createPadOutput, createPadProducer, defaultPadSettings } from "./pad/pad-producer";
import type { CreateInputService, InputService, InputServiceDeps } from "./types";

/** R-33.4: the longest frame delta a stick look may integrate (the R-14.2 sub-step ceiling). */
const MAX_LOOK_DT_S = MAX_SUB_STEPS * TICK_DURATION;

/** u32 range for `InputFrame.seq` (R-14.6): the counter wraps rather than leaving it. */
/** The largest mouse delta, pixels, one event may carry; larger is a glitch (no rulebook ID). */
const MAX_LOOK_EVENT_PX = 400;

const SEQ_MODULUS = 0x1_0000_0000;

/** The phases in which gameplay input is live (`08` §10.1, R-18.2). */
function isLivePhase(phase: SessionPhase): boolean {
  return phase === "RUN_ACTIVE" || phase === "BOSS_INTRO";
}

/**
 * Build the input service over `deps.target`. Listeners installed here are all removed
 * by `dispose` (`08` §10.3).
 */
export const createInputService: CreateInputService = (deps: InputServiceDeps): InputService => {
  const { target, onPauseRequest, onMenuPress, devices } = deps;
  const doc = target.ownerDocument;
  const trace = createCamTrace(doc.defaultView);

  // The single frame handed out by `sampleFrame` (valid until the next call).
  const frame: InputFrame = {
    move: { x: 0, y: 0 },
    aimYaw: 0,
    aimPitch: DEFAULT_CAMERA_PITCH_RAD,
    buttons: 0,
    pressed: 0,
    seq: 0,
  };

  let phase: SessionPhase = "BOOTSTRAP";
  let live = false;
  let held = 0; // every bound key currently down (tracked in every phase, so a key held across a pause is still held on resume)
  let pending = 0; // rising edges waiting for the next sample; a zero-tick frame hands its edges back here (R-14.6, R-18.2)
  let unreadPressed = 0; // the edges of the last sampled frame, until noteTicksStepped says whether a tick read them
  let yaw = 0;
  let pitch = DEFAULT_CAMERA_PITCH_RAD;
  let sensitivity = CAM_SENSITIVITY_DEFAULT;
  let pitchSign = 1; // -1 while Invert Y is on (`08` §11.1)
  let seq = 0;
  // The key map is read from the bindings table once per service, so a rebinding is followed
  // by the next run's service (R-33.6).
  let keyBits = buildKeyBitMap();
  let keyBitsVersion = keyBindingsVersion();
  /** The key map follows a rebinding made while the service lives (the pause menu's Settings, D-670). */
  const currentKeyBits = (): Map<string, number> => {
    const version = keyBindingsVersion();
    if (version !== keyBitsVersion) {
      keyBits = buildKeyBitMap();
      keyBitsVersion = version;
    }
    return keyBits;
  };
  const padProducer = createPadProducer();
  const nav = createNavIntents();
  const navOut: NavOutput = { pressed: 0 };
  let padHeldLast = 0; // the pad's held gameplay bits at the last sample, before any swallow
  let swallowed = 0; // held gameplay bits a live phase started under: ignored until released (R-33.8)
  const padOut = createPadOutput();
  const padSettings = defaultPadSettings();
  let padEpoch = devices?.epoch ?? 0;
  let locked = doc.pointerLockElement === target;
  let disposed = false;

  function onKeyDown(event: KeyboardEvent): void {
    if (event.code === "Escape") escDown = true;
    // A browser chord (Ctrl+W, Ctrl+R, ...) is not a gameplay key (`08` §10.5).
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    // Live `P` is the pause alias (`08` §10.2, §10.3): while a live phase holds the
    // lock it releases the lock, and the pause arrives on the existing lock→unlock
    // edge below — never as a direct pause request from a keydown. `P` sets no button
    // bit (`02` §3.5) and changes no frame. Every other `P` acts on nothing and is
    // prevented on nothing (`08` §10.8): outside a live phase the UI owns the key.
    // `Escape` is excluded by code, not read from the table: under a pointer lock the browser
    // itself exits the lock on `Esc` and the pause arrives on that edge (`08` §10.3, R-14.9),
    // so a second release from this handler would race it.
    if (
      event.code !== "Escape" &&
      keyBinds("pause", event.code) &&
      !event.repeat &&
      live &&
      locked
    ) {
      event.preventDefault();
      service.releasePointerLock();
      return;
    }
    const bit = currentKeyBits().get(event.code);
    if (bit === undefined) return;
    // Rising edge: a repeat, or a key already down, is not a new press (R-18.2).
    const isEdge = (held & bit) === 0 && !event.repeat;
    held |= bit;
    if (!live) return; // the UI owns the key outside a live phase (`08` §10.1)
    event.preventDefault();
    if (isEdge) pending |= bit & BUTTON_MASK;
  }

  function onKeyUp(event: KeyboardEvent): void {
    if (event.code === "Escape") {
      escDown = false;
      if (lockAfterEscUp) {
        lockAfterEscUp = false;
        if (live && !locked) void service.requestPointerLock().catch(() => undefined);
      }
    }
    const bit = currentKeyBits().get(event.code);
    if (bit === undefined) return;
    held &= ~bit;
  }

  /** Focus loss drops every key: the matching `keyup` would go to another element. */
  function onBlur(): void {
    escDown = false;
    held = 0;
    pending = 0;
    padProducer.reseed();
    nav.reseed();
    // An edge a zero-tick frame would hand back is dropped too (`08` §10.7, R-18.2).
    unreadPressed = 0;
  }

  /** A hidden tab is a whole-window focus loss; a visible one is not (`08` §10.7). */
  function onVisibilityChange(): void {
    if (doc.hidden) onBlur();
  }

  function onMouseMove(event: MouseEvent): void {
    if (!locked || !live) return;
    // Mouse right turns right: with forward `(sin yaw, 0, cos yaw)` (R-14.7), yaw falls to
    // face −X — screen-right at yaw 0 (`09` §5.3).
    // Mouse down raises the eye, a larger pitch (`09` §5.2); Invert Y flips this axis only (`08` §11.1).
    // A single event this large is a driver or browser glitch (a trace caught one of -1790 px that
    // turned the view 270 degrees in one frame), never a hand movement: drop it whole.
    if (
      Math.abs(event.movementX) > MAX_LOOK_EVENT_PX ||
      Math.abs(event.movementY) > MAX_LOOK_EVENT_PX
    ) {
      trace?.dropped(event.movementX, event.movementY, locked, event.timeStamp - lastLockChangeMs);
      return;
    }
    const scale = LOOK_RAD_PER_PIXEL * sensitivity;
    yaw -= event.movementX * scale;
    trace?.mouse(event.movementX, event.movementY, -event.movementX * scale);
    pitch = clamp(
      pitch + event.movementY * scale * pitchSign,
      CAM_PITCH_MIN_RAD,
      CAM_PITCH_MAX_RAD,
    );
  }

  let relockOnLive = false;
  let lastLockChangeMs = 0; // debug trace only
  // `Escape` is both the browser's lock exit and the menu's close key. While it is physically
  // down, a lock request is held back until its `keyup`: asking for the lock inside the very
  // keystroke that closed the menu let the same press exit the fresh lock and pause again.
  let escDown = false;
  let lockAfterEscUp = false;

  function onPointerLockChange(lockEvent?: Event): void {
    const wasLocked = locked;
    locked = doc.pointerLockElement === target;
    lastLockChangeMs = lockEvent?.timeStamp ?? 0;
    // `08` §10.3: lock -> unlock while live is the pause request. The service's own exit
    // (`setSessionPhase`) happens after the phase left the live set, so it is outside
    // this gate by construction.
    if (wasLocked && !locked && live) onPauseRequest();
  }

  function onClick(): void {
    // A click on the target is the user gesture that requests the lock (`08` §10.3).
    // A refusal is the caller's to see through `requestPointerLock`; here the player
    // simply clicks again.
    if (live && !locked) void service.requestPointerLock().catch(() => undefined);
  }

  // Gameplay keys are listened at the document: a key event arrives there whatever
  // element has focus, so a blurred canvas does not stop movement (`08` §10.7).
  doc.addEventListener("keydown", onKeyDown);
  doc.addEventListener("keyup", onKeyUp);
  target.addEventListener("blur", onBlur);
  target.addEventListener("mousemove", onMouseMove);
  target.addEventListener("click", onClick);
  doc.addEventListener("pointerlockchange", onPointerLockChange);

  // Window-wide focus-loss hygiene (`08` §10.7): clear key state, never pause —
  // R-14.5 gives the hidden-tab pause to the clock service (`08` § Deferred item 15).
  const win = doc.defaultView;
  win?.addEventListener("blur", onBlur);
  doc.addEventListener("visibilitychange", onVisibilityChange);

  // R-33.2: the active pad going away while the player is on the pad and a live phase runs
  // is a pause; a replacement pad, or a keyboard-mouse player, is not.
  const stopPads = devices?.subscribePads((event) => {
    if (event.change !== "disconnected" || !event.wasActive || event.replaced) return;
    if (live && devices.getMethod() === "gamepad") onPauseRequest();
  });

  const service: InputService = {
    sampleFrame(frameDeltaS = 0): Readonly<InputFrame> {
      // The pad (R-33.7): the same held, pending and yaw state the keyboard writes, merged here.
      if (devices !== undefined) {
        devices.poll(); // once per rendered frame: sampleFrame is called once per frame (R-14.6)
        if (devices.epoch !== padEpoch) {
          padEpoch = devices.epoch;
          padProducer.reseed();
          nav.reseed();
        }
        const pad = devices.getActivePad();
        padProducer.step(pad, padSettings, padOut);
        nav.step(pad, navOut);
        // R-33.8: a button down as a live phase started stays out of the frame until released.
        padHeldLast = padOut.held;
        swallowed &= padOut.held;
        padOut.held &= ~swallowed;
        padOut.edges &= ~swallowed;
      }
      // R-33.10: outside a live phase the pad's presses belong to the overlay on screen.
      if (!live && navOut.pressed !== 0) onMenuPress?.(navOut.pressed);
      if (padOut.startEdge && live) {
        // R-33.2: Start pauses. With a lock held the pause arrives on the lock-to-unlock
        // edge, as live `P` does; a pad-only player holds no lock and pauses directly.
        if (locked) service.releasePointerLock();
        else onPauseRequest();
      }
      if (live) {
        const dt = frameDeltaS > MAX_LOOK_DT_S ? MAX_LOOK_DT_S : frameDeltaS > 0 ? frameDeltaS : 0;
        // Stick right turns right: yaw falls, as for the mouse (`09` §5.3, R-33.4).
        yaw -= padOut.yawRate * dt;
        trace?.pad(padOut.yawRate, padOut.pitchRate, -padOut.yawRate * dt);
        pitch = clamp(
          pitch + padOut.pitchRate * dt * pitchSign,
          CAM_PITCH_MIN_RAD,
          CAM_PITCH_MAX_RAD,
        );
        pending |= padOut.edges & BUTTON_MASK;
      }
      let x = 0;
      let y = 0;
      if (live) {
        if ((held & MOVE_BIT.RIGHT) !== 0) x += 1;
        if ((held & MOVE_BIT.LEFT) !== 0) x -= 1;
        if ((held & MOVE_BIT.FORWARD) !== 0) y += 1;
        if ((held & MOVE_BIT.BACK) !== 0) y -= 1;
        // R-3.3: magnitude never exceeds 1, so a diagonal gets no speed bonus. Every
        // value here is 0, ±1 or ±√½, well outside `INPUT_DEADZONE` (R-14.6).
        if (x !== 0 && y !== 0) {
          x *= Math.SQRT1_2;
          y *= Math.SQRT1_2;
        }
        // R-33.7: the sum of the two devices never exceeds length 1. A keyboard-only frame
        // is left exactly as it was.
        if (padOut.moveX !== 0 || padOut.moveY !== 0) {
          x += padOut.moveX;
          y += padOut.moveY;
          const lengthSq = x * x + y * y;
          if (lengthSq > 1) {
            const length = Math.sqrt(lengthSq);
            x /= length;
            y /= length;
          }
        }
      }
      frame.move.x = x;
      frame.move.y = y;
      frame.aimYaw = yaw;
      trace?.flush(frameDeltaS, yaw, pitch, locked, live);
      frame.aimPitch = pitch;
      frame.buttons = live ? (held | padOut.held) & BUTTON_MASK : 0;
      frame.pressed = live ? pending : 0;
      // The edges belong to this frame now; noteTicksStepped decides whether a
      // tick read them (R-14.6, R-18.2).
      unreadPressed = frame.pressed;
      frame.seq = seq;
      pending = 0;
      seq = (seq + 1) % SEQ_MODULUS;
      return frame;
    },

    noteTicksStepped(count: number): void {
      // A frame whose accumulator held no whole tick ran no step, so nothing read
      // its `pressed` edges: they return to `pending`, and the next sample
      // re-offers them under a fresh `seq`, where `sim/input-edges`' per-`seq`
      // dedupe hands each bit to exactly one tick (R-18.2). One or more ticks
      // read the frame, so the edges are consumed. Either way this report owns
      // them no longer, and a second report of the same frame restores nothing.
      if (count <= 0) pending |= unreadPressed;
      unreadPressed = 0;
    },

    setSessionPhase(next: SessionPhase): void {
      if (disposed || next === phase) return;
      const wasLive = live;
      phase = next;
      live = isLivePhase(next);
      // R-33.8: a held button does not carry over a phase change, in either direction.
      nav.reseed();
      swallowed = live && !wasLive ? padHeldLast : 0;
      pending = 0; // R-18.2: no press survives a session-state change
      unreadPressed = 0; // ...not one a zero-tick frame would hand back either
      if (wasLive && !live && locked) {
        relockOnLive = true;
        doc.exitPointerLock();
      } else if (!wasLive && live && relockOnLive) {
        // The lock was dropped only because a menu (the level-up cards) took over, and the
        // click that closed it is a fresh gesture, so ask for the lock back. A refusal
        // leaves the player to click the canvas.
        relockOnLive = false;
        if (!locked) void service.requestPointerLock().catch(() => undefined);
      }
    },

    setCamSensitivity(camSensitivity: number): void {
      if (!Number.isFinite(camSensitivity)) return;
      sensitivity = clamp(camSensitivity, CAM_SENSITIVITY_MIN, CAM_SENSITIVITY_MAX);
    },

    setInvertY(invertY: boolean): void {
      pitchSign = invertY ? -1 : 1;
    },

    async requestPointerLock(): Promise<void> {
      if (disposed) throw new Error("input service is disposed");
      if (escDown) {
        lockAfterEscUp = true;
        return;
      }
      // Focus belongs to the pointer-lock gesture (`08` §10.3); the gameplay keys
      // are listened at the document, not on this element (`08` §10.7).
      target.focus();
      // Platform-default (accelerated) deltas: the delta mode R-4.2's sensitivity is
      // specified against is an open question (`08` § Deferred item 10).
      // Raw (unaccelerated) movement also avoids the OS pointer-acceleration spikes; a browser or
      // platform without it answers `NotSupportedError`, and the plain lock is asked for instead.
      try {
        await (
          target.requestPointerLock as (options?: { unadjustedMovement?: boolean }) => Promise<void>
        ).call(target, { unadjustedMovement: true });
      } catch (error) {
        if (!(error instanceof Error) || error.name !== "NotSupportedError") throw error;
        await target.requestPointerLock();
      }
    },

    releasePointerLock(): void {
      // No held lock means no call, so no exit, no state change, no pause (`08` §10.3).
      if (locked) doc.exitPointerLock();
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      doc.removeEventListener("keydown", onKeyDown);
      doc.removeEventListener("keyup", onKeyUp);
      target.removeEventListener("blur", onBlur);
      target.removeEventListener("mousemove", onMouseMove);
      target.removeEventListener("click", onClick);
      doc.removeEventListener("pointerlockchange", onPointerLockChange);
      win?.removeEventListener("blur", onBlur);
      doc.removeEventListener("visibilitychange", onVisibilityChange);
      stopPads?.();
      if (doc.pointerLockElement === target) doc.exitPointerLock();
      held = 0;
      pending = 0;
      unreadPressed = 0;
      locked = false;
      live = false;
    },
  };

  return service;
};
