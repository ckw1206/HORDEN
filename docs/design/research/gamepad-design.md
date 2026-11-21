# Gamepad support: design proposal for owner approval

**Status:** decided, not built (D-555, `DECISIONS.md`: the owner delegated the design decisions to the coordinator on 2026-11-20; the rulings are recorded in §12). Nothing here is built, and no rulebook row or code is changed by this document. Every number below is a *proposed* rulebook row (`AGENTS.md` §1, charter §6.1): section 33 is **provisional** and lands in the rulebook with P1, and its numbers stay provisional until tuned in the feel harness.
**Role:** Researcher plus Planner (`AGENTS.md` §2.1). **Owner requirement, in their words:** "comprehensively support controller, auto detect, and HUD changes for diff input method, for example, show 1/2/3/4/R for skills, show buttons for controller".
**Scope override needed:** the init brief (§3.3) says "Optional controller support after the desktop controls are stable", `08` §10.4 declares gamepad out of MVP, and charter §5 lists "gamepad" under "Not requested, so not built". The owner's request lifts all three for this feature only; D-555 records the scope, and charter §5 is amended when P1 lands (§11.1).

## 0. What the repository says today, and four findings that shape the design

**Facts read from the code and docs (all at this branch's HEAD):**

- `src/services/input/input-service.ts` (L3, 251 lines) folds held keys, rising edges and a yaw/pitch accumulator into one reused `InputFrame` per rendered frame (`sampleFrame`), and hands back edges a zero-tick frame did not consume (`noteTicksStepped`, R-14.6, R-18.2). It reads no clock. `src/app/run/run-driver.ts:262-271` calls it once per frame.
- `InputFrame` (`src/core/input/index.ts`): `move`, `aimYaw`, `aimPitch`, `buttons` (u16: `JUMP=1`, `DASH=2`, `ULTIMATE=4`, `LOCK_ON=8`, `INTERACT=16`), `pressed`, `seq`. `INTERACT` and `LOCK_ON` have no consumer and no key (`08` §10.2).
- The sim sees only `InputFrame` (R-14.8). A pad producer therefore cannot change determinism or replay validity, provided it only writes that struct.
- The only manual combat key is the **ultimate** (R-5.15, `R`). Standard abilities are `trigger: "interval"` or `"cooldown"` and fire automatically (R-5.3); the four active slots (`SLOTS_ACTIVE_MAX`, R-5.1) have **no key**. Only `directional` abilities (R-5.6 row 5, a 45° cone around aim) and a dash with no move input (R-3.15) read aim.
- Keys are shown in three places that read a static table: the ultimate keycap (`src/ui/hud/ability-bar.tsx`, via `ultimateKeyLabel()` in `src/ui/root/run-ui-root.tsx`), the read-only Controls list (`src/ui/settings/controls-data.ts`) and literal text in the level-up, hub, pause and results screens (`08` §7.4, §10.2).
- `SettingsDoc` has thirteen fields; additive fields need no `saveVersion` bump (`12` §5.2 A5, D-475). Settings sit in sections Controls, Display, Look and feel, Accessibility, Audio (`src/ui/settings/settings-panel.tsx`).
- Input is created **per run** (`deps.createInput` in `run-driver.ts`). There is no input object while the player is in the hub or on `Start`.

**Four findings the owner should know before reading the rest:**

1. **Skills 1 to 4 have no key to show.** The owner's example ("show 1/2/3/4/R for skills") assumed manual casting. In this game slots 1 to 4 are automatic, and only `R` (the ultimate) is pressed. `1/2/3` exist, but as **level-up card shortcuts** (`08` §7.4). The design supports all of it: the prompt system (§4) is data-driven, so a key label on a slot is one table row. What it cannot do without a rulebook and sim change is invent a key for an automatic skill. **Ruling Q1 (§12): option (a).** Slots show no key (AGENTS.md §5, no fake controls); the HUD shows `R` / the ultimate button, dash, jump and pause prompts, and the level-up `1/2/3` row switches to pad prompts.
2. **"Twin-stick aim" does not fit this camera.** Aim is `aimYaw`, which *is* the camera yaw (R-14.7, R-4.7); movement is camera-relative. The right stick therefore does what the mouse does: it turns the camera and the aim together. An aim that is independent of the camera would break R-14.7. So there is no "stick at rest" problem: the yaw simply stays where it was (§2.4).
3. **A stick needs a frame delta; the mouse does not.** Mouse deltas are already angles per event. A stick is a rate, so `yaw += rate × dt`. `sampleFrame()` has no `dt` today. This design adds one argument (`sampleFrame(frameDeltaS)`), clamped to the R-14.2 sub-step ceiling. The result is written into `aimYaw`, which is recorded in the `InputFrame`, so replays stay valid; the sim still never sees a clock (§2.5).
4. **Pointer lock is not needed for a pad.** The current pause trigger is the pointer-lock exit (`08` §10.3). A pad-only player never locks the pointer, so the pad's Start button must raise the pause itself, reusing the existing live-`P` path where a lock is held (§1.5).

## 1. Detection and the active input method

### 1.1 Decisions

| # | Decision | Reason |
|---|---|---|
| D1 | Detection and the active method live in one **app-lifetime** object, `InputDevices` (`services/input`), created once by `app/shell`, not per run. | Menus, `Start` and the hub need pad prompts and navigation. The per-run `InputService` receives `InputDevices` as a dependency. |
| D2 | The pad is **polled once per rendered frame** with `navigator.getGamepads()`, never from events. `gamepadconnected` / `gamepaddisconnected` only update the roster and raise notices. | The W3C spec returns a *snapshot* and says to sample "immediately before the animation callbacks" (source in §8). MDN says to call it every frame and read the latest object for the index. |
| D3 | The method is `"keyboard-mouse"` or `"gamepad"`. **Last input wins**, with a threshold and a lockout (R-33.1 below). The method drives **prompts and menu navigation only**. It does not gate gameplay: both devices always contribute to the frame (§2.6). | A player who switches hands mid-fight loses nothing; the HUD just follows. |
| D4 | Only pads with `mapping === "standard"` drive gameplay and menus. Others are listed in Settings as "layout not supported" and are ignored. | The standard mapping is the one layout the W3C spec fixes. Remapping odd pads is a separate, later feature. |
| D5 | One pad is the **active pad** at a time: the one that last produced activity (below). The others are ignored, so a second pad's drift cannot move the player. | Predictable; no merging of two sticks. |
| D6 | A disconnect of the active pad while the method is `gamepad` and the phase is live pauses the run and shows a notice. A disconnect while the method is `keyboard-mouse` does nothing. | Never lose a run to a dead controller; never interrupt a keyboard player for a pad they are not using. |
| D7 | The first pad appears only after a button press or stick move (browser rule). The design says so in Settings text and never asks the player to "plug in" without that hint. | Verified in the W3C spec and MDN (§8). |

### 1.2 Module placement (`AGENTS.md` §3)

All L3, under `src/services/input/`, no `three`, `react` or `zustand` (IR-10). Each file one job:

| File | Job | Public through `index.ts` |
|---|---|---|
| `pad/pad-source.ts` | `PadSource` interface (`poll()`, `onConnect`, `onDisconnect`) and `createBrowserPadSource(win)` over `navigator.getGamepads` and the two events. The only file that touches `navigator`. | `PadSource`, `createBrowserPadSource` |
| `pad/pad-state.ts` | Normalise one `Gamepad` to `PadState`: `lx, ly, rx, ry`, `lt, rt` analog, `buttons` bitmask of the 17 standard indices, `connected`, `idVendor`, `idProduct`. Reused object, no per-frame allocation. | `PadState` (type) |
| `pad/pad-profile.ts` | `Gamepad.id` to `{vendor, product, family}` (R-33.9). Pure. | `classifyPad` |
| `pad/pad-roster.ts` | The list of connected standard pads and the **active pad** rule (§1.4). | internal |
| `input-method.ts` | The method state machine and its thresholds (§1.3). Pure given its inputs: `observePad(activity)`, `observeKeyboardMouse(activity)`, `frame()`. | `InputMethod` (type) |
| `input-devices.ts` | `createInputDevices({ padSource, doc })`: wires the above, owns `poll()`, exposes `getMethod()`, `subscribeMethod(fn)`, `getActivePad()`, `subscribePads(fn)`. | `createInputDevices`, `InputDevices` |

`ui` never imports these files. The composition root (`app/shell`) subscribes to `InputDevices` and writes a small `ui/store/input-store.ts` slice (`method`, `padFamily`, `padConnected`, `bindings`). This mirrors how `onPauseRequest` reaches `RunUiBridge` today (commands down, events up, IR-12).

### 1.3 "Last input wins" without flicker

Activity events, counted in **polled frames**, never in wall time (no clock):

| Source | Counts as activity when | Switches to |
|---|---|---|
| Active or any standard pad | a button rising edge, or a stick whose deflection (after the pad deadzone) is at least `PAD_SWITCH_STICK` for one polled frame | `gamepad` |
| Keyboard | any `keydown` that is not a repeat and not a bare modifier | `keyboard-mouse` |
| Mouse | a `mousedown`, **or** cumulative `|movementX| + |movementY|` of at least `PAD_SWITCH_MOUSE_PX` inside `PAD_SWITCH_WINDOW_FRAMES` polled frames | `keyboard-mouse` |

After any switch the opposite switch is ignored for `PAD_SWITCH_LOCKOUT_FRAMES` polled frames. Stick noise that stays under the threshold, a mouse nudge under the pixel budget, and a hand resting on a jittery trackpad while a pad is in use all fail to switch. The lockout stops a flicker when both devices are touched at once. Pointer-lock deltas (`movementX/Y`) feed the same counter, so mouse look in a run still counts as mouse use.

**Proposed rulebook rows** (new section `33. Gamepad and input method`, appended after `32`, so no existing ID moves; IDs `R-33.1` onward):

| Constant | Value | Unit | Rule ID |
|---|---|---|---|
| `PAD_SWITCH_STICK` | 0.5 | deflection (0 to 1) | R-33.1 |
| `PAD_SWITCH_MOUSE_PX` | 40 | px | R-33.1 |
| `PAD_SWITCH_WINDOW_FRAMES` | 30 | polled frames | R-33.1 |
| `PAD_SWITCH_LOCKOUT_FRAMES` | 30 | polled frames | R-33.1 |

### 1.4 Several pads, and which one drives the player

- The roster holds every connected pad whose `mapping` is `"standard"`, in `Gamepad.index` order.
- The **active pad** is the one with the latest activity event (same threshold as §1.3). A different pad takes over only after `PAD_SWITCH_LOCKOUT_FRAMES` polled frames without activity on the current one, so two people poking two pads do not ping-pong; the same lockout constant is reused (no new number).
- If the active pad disconnects and another standard pad is connected, that pad becomes active **without** a pause notice (the player can keep going), and the prompts re-classify to the new pad's family. If none remains, D6 applies.
- Settings (§6) shows the active pad's name and family. The player can pick another pad there; the choice lasts until that pad disconnects.
- A pad the browser has not yet exposed (no gesture) is invisible by design. Nothing in the UI claims "no controller found" before the first press; the line says "Press any button on a controller to connect it".

### 1.5 Disconnect, pause and pointer lock

- **Pad Start pauses.** In a live phase with the lock held, a Start rising edge calls `releasePointerLock()`, and the pause arrives on the existing lock-to-unlock edge (`08` §10.3, the live-`P` branch). With no lock held (a pad-only player), the same edge calls `onPauseRequest()` directly. Both paths end in `RunUiBridge.pause()`; the clock service's R-14.5 hidden-tab pause is unchanged.
- **Disconnect of the active pad while the method is `gamepad` and the phase is live** calls `onPauseRequest()` through the same dependency. `PauseMenu` shows one line above Resume: "Controller disconnected. Reconnect it and press Start, or press Esc or P, to keep playing." Those three are what resumes the pause: a key press or a click alone does not (a click on the canvas re-requests the lock only once the pause is gone), and Start resumes only once the pad is back. The line is a notice in the §7.5 class of `08` (not a modal) and is removed on reconnect or when the method changes.
- **Resume** by pad button never needs a pointer lock. If the method is `keyboard-mouse` the existing click-to-relock rule is unchanged (`08` §10.3).
- **Pad-only runs show no lock.** While the method is `gamepad`, the run root hides the OS cursor (CSS on `[data-input-method="gamepad"]`), and `onClick` still requests the lock if the player then clicks.
- **Hidden tab:** the spec exposes no state to a hidden document, and haptics stop (§7). The existing hidden-tab pause covers it. On return the producer re-seeds previous-button state with no edges (§2.3).
- Held-button state is cleared on window blur, `visibilitychange` to hidden, active-pad change and disconnect, exactly as `onBlur` clears held keys today (`input-service.ts:98`).

### 1.6 Tests that prove section 1

| Test | Level | Fails if |
|---|---|---|
| Method switches on a button press and on a keydown | unit, fake `PadSource` | the switch rule is deleted |
| A stick at 0.3 for 100 frames, and 39 px of mouse travel, switch nothing | unit | thresholds are ignored |
| A pad press inside the lockout after a mouse switch is ignored, then accepted at the lockout edge | unit | lockout missing or off by one |
| Two pads: later activity wins only after the lockout; active-pad drift on the idle pad moves nothing | unit | the idle pad leaks into the frame |
| Active pad disconnect, live, method `gamepad`: one `onPauseRequest`; method `keyboard-mouse`: zero | unit | policy inverted |
| Start edge with lock held calls `releasePointerLock` and no direct pause; with no lock calls pause once | unit | double pause |
| Non-standard `mapping` is listed and never drives the frame | unit | any non-standard pad moves the player |

## 2. Mapping to `InputFrame`

### 2.1 Decisions

| # | Decision | Reason |
|---|---|---|
| D8 | The pad producer is a second writer into the **same private state** the keyboard writes (`held`, `pending`, `yaw`, `pitch`) inside the existing `InputService`, not a second `InputService`. `sampleFrame` stays the single latch. | One latch keeps R-14.6 (one frame per render frame) and the zero-tick edge hand-back (R-18.2) correct with no new code path. |
| D9 | Keyboard and pad **both contribute every frame** (§2.6). | No method gate on gameplay; switching hands mid-fight loses nothing. |
| D10 | The right stick **is the mouse look**: it rotates `yaw`/`pitch`, which become `aimYaw`/`aimPitch` (§0 finding 2). | R-14.7 and R-4.7. |
| D11 | Every button has one default plus at most one alias (§2.2). Triggers carry the *ultimate* (the most important manual press); bumpers carry the dash. | Thumbs stay on the sticks; the index fingers do the work. |
| D12 | A trigger is a button with hysteresis (R-33.5). It reads `button.value` when present and falls back to `button.pressed`. | The spec calls buttons 6 and 7 "bottom front buttons" that "most commonly take the form of spring-loaded triggers" but does **not** promise an analog `value` for them (unverified for the standard mapping); the fallback covers a digital trigger. |
| D13 | Only the standard mapping is read: buttons 0 to 16 and axes 0 to 3, as the W3C spec's Remapping section lists them (note: **17 buttons, indices 0 to 16**; the brief's "0-17" is one too many). | §8. |

### 2.2 Default layout

Pad names below are **positions** of the standard mapping (index in brackets), not brand letters; §4 turns them into glyphs.

| Action | Keyboard today | Pad default | Pad alias | Reaches | Rule |
|---|---|---|---|---|---|
| Move | `W A S D` | Left stick (axes 0, 1) | none | `InputFrame.move` | R-3.3, R-14.6 |
| Look and aim | mouse (pointer lock) | Right stick (axes 2, 3) | none | `aimYaw`, `aimPitch` | R-4.2, R-14.7 |
| Jump | `Space` | Bottom face [0] | none | `JUMP` | R-3.8 |
| Dash | `Left Shift` | Right bumper [5] | Right face [1] | `DASH` | R-3.13 |
| Ultimate (the `R` slot) | `R` | Right trigger [7] | Top face [3] | `ULTIMATE` | R-5.15 |
| Interact | unbound | Left face [2], **unbound until a consumer exists** | none | `INTERACT` | `08` §10.2 |
| Lock-on | unbound (`Q` ratified, R-4.4) | Right stick press [11], **unbound until lock-on is built** | none | `LOCK_ON` | R-4.4 |
| Pause | `Esc`, `P` | Start [9] | none | UI (§1.5) | R-14.9 |
| Menu confirm | `Enter`, click | Bottom face [0] | none | UI | `08` §10.2 |
| Menu back, cancel | `Esc` | Right face [1] | none | UI | `08` §10.2 |
| Hub tab previous, next | `Q`, `E` | Left bumper [4], right bumper [5] | none | UI | `08` §10.2 |
| Focus move | `Tab`, arrows | D-pad [12 to 15], left stick | none | UI (§5) | `08` §7.4 |
| Level-up pick | `1 2 3` | Confirm on the focused card | none | UI | `08` §7.4 |
| Level-up reroll, banish, skip | `R`, `B`, `Esc` | Left face [2], top face [3], right face [1] | none | UI | `08` §7.4 |
| Results retry, keep progress, Camp | `R`, `K`, `Esc` | Left face [2], top face [3], right face [1] | none | UI | `08` §10.2 |
| Unbound by default | none | Left trigger [6], Back [8], left stick press [10] | | | |

`Guide`/`Home` [16] is never read: the OS or Steam owns it. A dash on the right bumper and on the right face button lets either thumb or finger do it. The same physical button carries different actions in different phases (dash in a run, back in a menu); phase ownership decides, as it does for keys (`08` §10.1), and the producer sets **no button bit** outside a live phase.

`INTERACT` and `LOCK_ON` stay unbound for the same reason they are unbound on the keyboard (`08` §10.2, `01` Deferred item 16): a binding with no consumer is fake functionality (`AGENTS.md` §5). The Settings list does not show them either.

### 2.3 Hold versus press, and the edge rules

- Each standard button is **level** (held bit) and **edge** (rising edge). A rising edge exists only when the previous polled state was up, so a held button never repeats (the same rule as `event.repeat` for keys, R-18.2, `08` §10.6).
- Edges go into the **same `pending` mask** as key edges. A zero-tick frame hands them back through `noteTicksStepped`, exactly as for keys, with no pad-specific code (R-18.2).
- The first poll after connect, reconnect, blur, a hidden tab or an active-pad change **seeds** the previous state and produces **no edges**. A button already down when a pad appears is held, not pressed.
- `setSessionPhase` still clears `pending` on every phase entry (R-18.2). Held pad bits persist across a pause as held key bits do, so a trigger held through a level-up is held, not re-pressed, on resume.
- Outside a live phase the pad produces no `move`, no look, no buttons and no edges (the existing `live` gate), and the UI navigator (§5) owns the pad instead.
- Press and hold meanings are the keyboard's: dash and jump are edges, the ultimate is an edge, `move` and look are levels.

### 2.4 Sticks: radial deadzone, response curve, and the stick at rest

Let `(x, y)` be a stick with `y` negated so up is forward, `m = sqrt(x² + y²)`, `dz` the deadzone setting, `t` the curve weight from the setting, `s = clamp01((m − dz) / (PAD_STICK_OUTER − dz))` and `c = (1 − t)·s + t·s²`.

- **Move.** If `s = 0` the output is `(0, 0)`. Otherwise the output magnitude is `INPUT_DEADZONE + (1 − INPUT_DEADZONE)·c` along the stick's direction. `INPUT_DEADZONE` (R-14.6) says `move` is *already dead-zoned*, so the producer never emits a nonzero vector shorter than it. Magnitude never exceeds 1 (R-3.3). The deadzone setting may be larger than `INPUT_DEADZONE` (worn sticks), never smaller than its own floor.
- **Look.** The rate is `c × PAD_LOOK_RATE_RAD_S × padLookSensitivity` for yaw, times `PAD_PITCH_RATE_RATIO` for pitch, applied as `yaw += rate_x × dt` and `pitch = clamp(pitch + rate_y × dt × pitchSign)`. The pitch clamp is R-4.2's. `invertY` (existing, `08` §11.1) flips the pad's pitch too; a pad-only invert-Y setting is §6.
- **At rest.** The look rate is 0, so `aimYaw` and `aimPitch` hold their last values. There is no "face the move direction" rule: aim is the camera, move is camera-relative, and a dash with no move input uses the held aim (R-3.15). Nothing else moves the camera in a run except the existing render-side springs (R-4.8 to R-4.11), which never write the input yaw.
- **Curves** use `sqrt` and multiplication only. `sqrt` is correctly rounded in IEEE 754, so the result is identical on every engine; no `sin`, `cos`, `atan2` or `pow` appears (§2.5).

### 2.5 Determinism

- The sim only ever reads an `InputFrame` (R-14.8, R-14.12). A pad run and a keyboard run that produce the same frame sequence produce the same R-16.5 hash, and a recorded pad session replays exactly because the tape stores frames, not devices.
- The producer lives in L3, outside the deterministic core, but it follows the core's habits anyway: no `Date.now`, no `performance.now`, no `Math.random`, no `Map` or `Set` iteration for outcomes. Time is **polled frames** and the one `frameDeltaS` argument. The edge and roster logic iterate fixed-size arrays by index.
- **`sampleFrame(frameDeltaS)`** is the one interface change: `run-driver.ts:262` already holds `drawDt` (the clamped delta). The service clamps it again to the R-14.2 ceiling (`MAX_SUB_STEPS` ticks of `1/60 s`) so a stalled frame cannot spin the camera. `dt` enters only `yaw` and `pitch`, which the frame records. The mouse path ignores it.
- Float32 write: `aimYaw` is stored into the frame as today; no new rounding is introduced. If the replay format quantises yaw, the same quantiser applies (the tape test in §2.9 proves both).
- Golden tapes are unaffected: no new `buttons` or `pressed` bits are added (`LOCK_ON` and `INTERACT` already exist), and a keyboard-only run never touches the pad path.

### 2.6 Merging the two devices

Each frame: `move = clamp1(kb_move + pad_move)` (one `sqrt`, one divide when the sum exceeds 1); `yaw` and `pitch` take the mouse deltas and the stick integral together; `buttons = held_kb | held_pad`; `pressed = pending_kb | pending_pad`. Opposing inputs cancel (`W` against a down stick gives zero). Both devices write the same fields, so there is no mode flag in the sim path and nothing to desynchronise on a method switch.

### 2.7 Proposed rulebook rows (section 33, continued)

| Constant | Value | Unit | Rule ID |
|---|---|---|---|
| `PAD_STICK_OUTER` | 0.95 | deflection | R-33.3 |
| `PAD_DEADZONE_DEFAULT` | `INPUT_DEADZONE` (by reference, R-14.6) | deflection | R-33.3 |
| `PAD_DEADZONE_RANGE` | 0.05 to 0.40 | deflection | R-33.3 |
| `PAD_CURVE_CHOICES` | linear 0, smooth 0.5, precise 1 (default smooth) | blend weight `t` | R-33.3 |
| `PAD_LOOK_RATE_RAD_S` | 3.0 | rad/s at full deflection, sensitivity 1 | R-33.4 |
| `PAD_PITCH_RATE_RATIO` | 0.6 | × yaw rate | R-33.4 |
| `PAD_LOOK_SENS_RANGE` | 0.25 to 3.0, default 1.0 | × | R-33.4 |
| `PAD_TRIGGER_PRESS` | 0.5 | trigger value | R-33.5 |
| `PAD_TRIGGER_RELEASE` | 0.35 | trigger value | R-33.5 |

R-33.2 (no number) states the disconnect and pause policy of §1.5; R-33.6 states the default layout of §2.2 as data owned by the binding table of §4.4, with this section's table as its first draft; R-33.7 states the merge rule of §2.6. **Measured reason for the numbers:** none yet. They are common defaults for third-person action games (about 170 degrees per second at full deflection, a 0.35 trigger release gap), chosen so the first build is playable, and **must be tuned in the feel harness** (`tests/browser/m2-feel-harness.spec.ts`, `15` §11) before the rows are ratified. This document does not claim they are right.

### 2.8 Module placement

- `services/input/pad/pad-producer.ts`: `PadState`, previous state, settings (deadzone, curve, sensitivity, bindings) to `held` / `pending` / look rates. Pure given `(PadState, dt, settings, live)`.
- `services/input/pad/stick-shape.ts`: the §2.4 maths as two pure functions. One file, one job, tested alone.
- `services/input/input-service.ts` grows by the merge only (about 60 lines), and `services/input/types.ts` gains the `devices` dependency and the `frameDeltaS` argument. `constants.ts` gains the `PAD_*` constants read from the rulebook.
- `app/run/run-driver.ts` passes `drawDt` and the shared `InputDevices`; `app/shell/app-shell.tsx` creates `InputDevices` once.

### 2.9 Tests that prove section 2

| Test | Level | Rule | Fails if |
|---|---|---|---|
| `stick-shape`: zero below the deadzone, a nonzero move never shorter than `INPUT_DEADZONE`, magnitude at most 1 at the corners, monotone in `s` for all three curves | unit | R-14.6, R-3.3, R-33.3 | the shaping is deleted or the floor is dropped |
| A full-right stick for 60 polled frames at `dt = 1/60` adds `PAD_LOOK_RATE_RAD_S` radians of yaw; at `dt = 1/30` and 30 frames adds the same | unit | R-33.4 | yaw depends on frame rate |
| A huge `dt` (5 s) is clamped to the R-14.2 ceiling | unit | R-14.2 | no clamp |
| Pitch clamps to R-4.2 under a held stick, with invert on and off | unit | R-4.2 | clamp missing |
| A button held across 10 frames gives one `pressed` bit; release and press gives a second | unit | R-18.2 | repeat edges |
| A zero-tick frame returns the pad edge and the next sample re-offers it once (reuse the shape of `zero-tick-edge-handoff.test.ts`) | unit | R-18.2 | edge lost or doubled |
| A pad connecting with a button already down yields no edge | unit | R-18.2 | phantom press |
| Phase change to `LEVEL_UP` clears pad `pending`; a held trigger does not re-press on resume | unit | R-18.2 | press leaks across a phase |
| Keyboard `W` plus a down stick cancels; keyboard right plus stick right clamps to length 1 | unit | R-3.3 | no merge clamp |
| **Pad tape**: a scripted pad session sampled to frames, run through the sim twice, gives equal R-16.5 hashes; a mutated frame changes it (vacuity control, as `test:determinism` does) | headless | R-14.8, R-16.5 | the pad path breaks replay |
| **Equivalence**: a pad script and a keyboard script that give the same frame sequence give the same hash | headless | R-14.8 | the producer writes anything the sim reads besides the frame |
| Boundary: `services/input/pad/**` imports no `three`, `react` or `zustand`, no upward layer | architecture (existing `services-no-*` rules) | IR-3, IR-10 | an upward import appears |

## 3. Aim assist

### 3.1 Decision: **none, now**; build a measurement first; lock-on is the better tool

| # | Reason |
|---|---|
| 1 | **Aim is the camera.** An assist that rotates `aimYaw` turns the player's view. Without a rulebook design for how much, how fast and when it yields to the player, it fights the stick. |
| 2 | **Most targeting is automatic.** Six of seven strategies (R-5.6) pick targets by distance, health, chance or position, not by aim. Only `directional` abilities and the no-input dash (R-3.15) read aim, and `directional` already has a 45° half-angle cone (`DIRECTIONAL_CONE_DEG`). |
| 3 | **The data is in the wrong layer.** `services` reads the sim only through a type-only barrel (IR-3a); an assist needs enemy bearings each frame, so `app` would have to feed a render-snapshot view into the input service. That is a new seam for an unmeasured need. |
| 4 | **Feel is unmeasured.** No data says pad aim loses shots against the mouse. Adding a hidden bias without that data is a tuning risk (`AGENTS.md` §4, caps and numbers come from rules and measurement). |
| 5 | **Scope.** The init brief §3.3 calls controller support optional; assist is an extra on an extra (`AGENTS.md` §5). |

What exists instead, with no new mechanism: the response curves (a "precise" curve for fine aim), the pad look sensitivity, the 45° cone, and the dash's use of held aim.

### 3.2 The measurement that decides (part of P1's gate, not a feature)

A headless bot (the `tests/browser/p15-bot.ts` style) plays the same seeds with scripted mouse-like and pad-like look noise and reports, for each device, the directional casts per minute (fires per minute; a fire is a `directional` ability's cooldown starting). The sim waits rather than casting at nothing, so a share of casts that find no target is degenerate: a device that lines targets up slower does not miss more, it casts less. **P3 builds the §3.3 assist if and only if the lower bound of the 95% paired t-interval of the per-seed gap (mouse minus pad, as a percent of the mouse's fires per minute) exceeds `PAD_ASSIST_TRIGGER_GAP_PCT`, over `PAD_ASSIST_MEASURE_SEEDS` paired seeds (1 to 120); otherwise assist stays off the roadmap.** Eight seeds cannot resolve a 5% line (over seeds 1 to 24 the gap is 0.37% with a standard error of 2.8%, and seeds 9 to 24 alone give -2.8%), hence the interval and the seed count (R-33.15). The tolerance is the owner-delegated ruling Q4, re-stated in fires per minute by the coordinator's later ruling (D-555 update).

| Constant | Value | Unit | Rule ID |
|---|---|---|---|
| `PAD_ASSIST_TRIGGER_GAP_PCT` | 5 | percent of the mouse's fires per minute | R-33.15 |
| `PAD_ASSIST_MEASURE_SEEDS` | 120 | paired seeds, 1 to 120 | R-33.15 |

**Measured (P1 gate, 120 paired seeds, 12,000 ticks each, modelled noise, `pnpm run measure:aim`, report `artifacts/gamepad-p1/AIM-MEASUREMENT.md`):** mean gap 0.83%, standard error 1.53%, 95% paired t-interval [-2.19%, 3.85%]. The whole interval is below the 5% line, so the verdict is **no assist: P3 builds none and assist stays off the roadmap** (this replaces the earlier 8-seed reading of 6.4%, which was inside the noise: individual seeds range from -58% to +48%). The noise is modelled, not recorded from players; the owner may weigh that when P3 is scoped. The per-cast and per-tick figures are diagnostics, not the trigger.

### 3.3 If the measurement says build it: the rule-bound shape (no other values proposed)

- Where: `services/input/pad/aim-assist.ts`, a pure function `assistYawDelta(candidates, yaw, stickDeflection, strength, dt)`. `app/run` feeds `candidates` (a preallocated array of at most `PAD_ASSIST_CANDIDATES_MAX` bearings of the nearest live enemies, built from the render snapshot, never from the camera object: R-4.7).
- It only adds to the yaw accumulator, so the sim still sees only an `InputFrame` and replays stay valid. It is active only while the method is `gamepad`, the stick look deflection is under a release threshold (the player is not steering), and a candidate sits inside a cone; the pull per second is capped, and it is off while the player is dashing.
- Constants to be set by the owner from the measurement, each as a rulebook row before code: `PAD_ASSIST_CONE_DEG`, `PAD_ASSIST_PULL_RAD_S`, `PAD_ASSIST_RELEASE_STICK`, `PAD_ASSIST_CANDIDATES_MAX`, and the strength choices (Off default). Bearings use `atan2`; that is allowed in L3 because the result is recorded in the frame, and the sim's `sin`/`cos` use is unchanged (`sinCosOf`, R-16.6).
- The Settings control is a three-choice segmented row, **Off** by default (§6), and a `padAimAssist` field joins `SettingsDoc` in the same change.

### 3.4 Lock-on (R-4.4) and the pad

Lock-on is specified and deferred (`01` Deferred item 16). It is the natural pad-friendly assist: one press snaps the camera to a target, with release rules the rulebook already has. If the owner wants assist, **building lock-on is the cheaper route** than a new assist system, and it needs no new numbers except one: R-4.4 re-acquires on "a horizontal mouse delta exceeding `LOCKON_BREAK_DELTA_DEG`", which has no stick meaning, so a pad flick-to-retarget threshold (a stick rate) would be a new row in that decision, not here. Until lock-on is built the pad's `LOCK_ON` binding (right stick press) stays unbound (§2.2).

## 4. HUD and prompt glyphs

### 4.1 Decisions

| # | Decision | Reason |
|---|---|---|
| D14 | **One seam** shows every key and button: `InputPrompt` in `ui/root/kit`. It takes an action id and renders a keycap (keyboard-mouse method) or a glyph (gamepad method). No screen writes a key name itself again. | Today 16 `<kbd className="hz-key">` sites and several catalog strings hard-code key names (inventory in §4.2). One component means one place to switch live and one architecture test to hold the line. |
| D15 | **Bindings are data**, one table owned by `services/input/action-bindings.ts`: `ActionId` to `{ keyboard: code[], pad: buttonIndex[] }`. The UI never owns a key. The player's remaps (P3) edit this table, so a remapped binding shows its remapped glyph with no extra code (§4.5). | Behaviour is data plus a registry (`AGENTS.md` §3); the same table feeds the Controls list, the prompts and the producer. |
| D16 | The family is chosen from the active pad's `Gamepad.id` (§4.4) with a manual override in Settings: `Auto` (default), `Letters`, `Swapped letters`, `Plain`. | The owner asked for Xbox-style, PlayStation-style, Switch-style and generic layouts. Three families ship: letters, swapped letters and a positional plain family. **There is no shapes family** (ruling Q3, §4.3). Player-visible names avoid platform brand words. |
| D17 | **Glyph art is original and self-made** (a committed script that writes one SVG sprite), through `tools/glyphs/build-glyphs.mjs`; Kenney's CC0 pack is not used (§4.3). | Original IP only (`AGENTS.md` §5, charter §5); no source cleared platform button symbols (§4.3). |
| D18 | A pad glyph is a **position**, not a brand picture: the binding says "bottom face button", and the family says how that position is drawn (`✕`, `A`, `B`, a dot). | The standard mapping is positional (W3C Remapping section), and the Nintendo layout swaps A/B and X/Y against Xbox. One binding, four drawings. |
| D19 | The switch is live and cheap: a React context carries `{method, family, bindings}`; it changes only on a method switch, a family change or a remap, never per frame. | "No per-frame React state" (charter §6.4). |

### 4.2 Every place a key is shown today, and what it becomes

| Place | Today (file) | Keyboard | Pad (default) | Action id |
|---|---|---|---|---|
| Ultimate slot corner | `ui/hud/ability-bar.tsx` (`useUltimateKey`, `ultimateKeyLabel()` in `run-ui-root.tsx`) | `R` | right trigger glyph | `ultimate` |
| Ability slots 1 to 4 | no key (automatic, R-5.3) | none | none | none (ruling Q1, §12) |
| Dash and jump prompts | none on screen today | none | none (a prompt appears only where the HUD already names the action) | `dash`, `jump` |
| Level-up cards `1 2 3`, reroll `R`, banish `B`, skip `Esc` | `ui/overlays/level-up/level-up-overlay.tsx:106,164,178,189` | digits, letters | the card shows a confirm glyph on the focused card, plus the reroll, banish and skip glyphs | `cardPick`, `reroll`, `banish`, `skip` |
| Pause menu Resume `Esc` | `ui/overlays/pause/pause-menu.tsx:156` | `Esc` | start glyph | `pause` |
| Results: keep `K`, retry `R`, Camp `Esc`, reveal skip | `ui/overlays/results/results-screen.tsx:387,400,409` | letters | three face glyphs, any button skips the reveal | `keep`, `retry`, `camp` |
| Hub tab keys `Q` `E` | `ui/shell/top-bar.tsx:48,65` | `Q`, `E` | left and right bumper glyphs | `tabPrev`, `tabNext` |
| Camp: roster arrows, Begin run `Enter` | `ui/hub/camp.tsx:144,145,211` | arrows, `Enter` | d-pad left/right glyph, confirm glyph | `rosterPrev`, `rosterNext`, `confirm` |
| Start screen Play `Enter`; boot failure Retry `Enter`, Back `Esc` | `ui/start/start-screen.tsx:78`, `boot-screen.tsx:56,65,84` | `Enter`, `Esc` | confirm and back glyphs | `confirm`, `back` |
| Skill tree: allocate key, zoom, fit hints | `ui/hub/tree/skill-tree.tsx:303`, `tree-canvas.tsx` | keys | face glyph, trigger glyphs | `allocate`, `zoomIn`, `zoomOut`, `fit` |
| Laboratory enter keys (retired with the Lab, `DECISIONS.md` D-576) | `ui/hub/lab/laboratory.tsx:142` | keys | confirm glyph | `confirm` |
| Settings Controls list | `ui/settings/controls-list.tsx`, `controls-data.ts` | all bindings | **both columns always shown** (§6.2) | every action |
| Hints in strings (for example `rosterHint`, the Controls `note` and `escFact`) | catalogs in `*-strings.ts` | literal key names | tokens (§4.6) | per hint |
| Admin overlay toggle | `ui/admin/admin-panel.tsx:87` | dev-only, **stays a literal keycap** | none | none |

No tutorial screen exists in the repository, so there is no tutorial to convert. If one is added, it uses `InputPrompt` and tokens like every other screen.

### 4.3 Assets: licence, primary sources and the open questions

**Primary sources read for this document** (fetched 2026-11-20; formats and file contents were **not** opened, since no zip was downloaded):

| Source | Licence as the page states it | What it holds | Verified | Not verified |
|---|---|---|---|---|
| Kenney, Input Prompts: https://kenney.nl/assets/input-prompts | "Creative Commons CC0" (https://creativecommons.org/publicdomain/zero/1.0/). Kenney's support page, https://kenney.nl/support, says all assets are CC0, commercial use is allowed and attribution is not required | Xbox 360/One/Series, PlayStation 1 to 5, Steam Deck/Controller, Nintendo Switch/Wii/GameCube, keyboard and mouse, generic controls, touch; 64×64 tiles; spritesheets from v1.4 | licence line, contents list, tile size | file formats (SVG, PNG, XML), download size, whether any tile is a platform logo or console artwork |
| Kenney, Input Prompts Pixel: https://kenney.nl/assets/input-prompts-pixel | CC0 | 16×16 tiles; keyboard/mouse, Xbox, Nintendo, PS3/4/5, Steam, arcade, generic | licence line, tile size | formats, size, logos |
| "Free Controller & Keyboard Prompts" (Xelu, 2021 update): https://thoseawesomeguys.com/prompts/ | the page states CC0 / public domain, "free to use in any personal or commercial project" | one zip with a Readme | licence line | contents, formats, logos. The OpenGameArt copy (https://opengameart.org/content/free-keyboard-and-controllers-prompts-pack) could not be fetched (HTTP 403); a search snippet says it omits the PlayStation face buttons "out of an abundance of caution" over Sony's trademark on those symbols, which is a secondary report, not a Sony statement |
| game-icons.net | believed CC BY 3.0, **not** CC0 | not read | none | everything: do not use without a read |

**CC0 waives the author's copyright only, not third-party trademarks** (a general fact about CC0; the legal reading for this game is the owner's). The agents found no official Sony, Microsoft or Nintendo page that covers button symbols: that question is **unverified**, and it is why the design ships no shapes family (ruling Q3, §12).

**Decision (ruling Q3): self-made glyphs, no `shapes` family.** A script `tools/glyphs/build-glyphs.mjs` (committed, run like the model scripts under `tools/models/`) writes one `public/assets/input/glyphs.svg` of `<symbol>` elements, drawn in the game's ink and cream tokens with `currentColor`, so the high-contrast HUD (`08` §11.1) and the UI scale apply for free. About 30 shapes cover everything: four face positions in each of the three families (12), bumpers and triggers with text labels (`LB RB LT RT`), the d-pad and its four directions (5), the two sticks, their presses and eight directions (6 or so), start and back. Every glyph is original.

**Why no shapes family:** the cross, circle, square and triangle face-button symbols are associated with a platform holder, no source read for this document cleared their use, and a search snippet about one CC0 pack reports that it omits them for that reason (a secondary report, §4.3 table). The `plain` family covers Sony-vendor pads instead.

**Not chosen: Kenney Input Prompts.** Its page states CC0, but its file list, formats and any platform logos were not opened (unverified), it would need an audit before use, and it carries the same shapes question. The audit steps (unzip into a new empty directory, read `License.txt`, list the files, drop any logo or console artwork, record the URL and licence in `DECISIONS.md`, put a licence file beside the assets, as for Kenney's other packs in `docs/STATUS.md`) remain the route if the owner ever wants a drawn set.

### 4.4 Families, detection by `Gamepad.id`, and the override

- **Three families:** `letters` (A B X Y at bottom, right, left, top), `swapped` (the same letters with A/B and X/Y swapped by position, B A Y X), and `plain` (a diamond of four dots with the active position filled, no letters). `plain` is the default for Sony-vendor pads and the fallback if a glyph is missing.
- **The id is not standardised.** The W3C spec leaves the format unspecified and recommends vendor and product ids; Firefox gives `vendorhex-producthex-name` (MDN, `Gamepad/id`, example `054c-09cc-Wireless Controller`; MDN's own other example `810-3-USB Gamepad` shows the hex is not always zero-padded). Chrome's format is **unverified** from a primary source (search summaries claim `Name (Vendor: 054c Product: 09cc)` and `Name (STANDARD GAMEPAD Vendor: …)`, and no vendor on Windows XInput or macOS pads). Safari's format is unverified. WebKit bug 273981 (status NEW) proposes explicit `vendorId` and `productId`; treat it as not shipped. So `classifyPad` must be tolerant: two regular expressions (`Vendor: ([0-9a-f]{1,4}) Product: ([0-9a-f]{1,4})` and `^([0-9a-f]{1,4})-([0-9a-f]{1,4})-`), a numeric compare of the parsed hex, then a **name match** as a fallback (`xbox|xinput`, `dualsense|dualshock|wireless controller|playstation`, `pro controller|joy-con|switch`), then `unknown`.
- **Auto mapping:** Sony vendor to `plain`; Nintendo vendor to `swapped`; Microsoft vendor, or a name match for Xbox or XInput, to `letters`; **unknown standard pads to `letters`** (most third-party pads copy that layout). A Steam Input virtual pad is documented to appear as an emulated Xbox controller (Valve, `steam_input_gamepad_emulation_bestpractices`), so it classifies as `letters`; its browser-visible id string is **unverified**.
- **Manual override:** Settings, `glyphStyle`: `Auto`, `Letters`, `Swapped letters`, `Plain`. The override wins (so a Sony-pad player can choose `Letters`) over detection and survives a pad change. A mislabelled pad is therefore a one-click fix.
- **Player-visible names avoid platform brand words.** The Settings copy says "Letters (A B X Y)", "Swapped letters (B A Y X)" and "Plain (dots)"; no console name is used. The pad's own name from the id is shown once, as plain text, in the Controller group of Settings (a product name the browser reports, not our artwork).

**Proposed rows (section 33, continued):**

| Constant | Value | Unit | Rule ID |
|---|---|---|---|
| `PAD_VENDOR_SONY`, `PAD_VENDOR_MICROSOFT`, `PAD_VENDOR_NINTENDO` | 0x054c, 0x045e, 0x057e | USB vendor id | R-33.9 (the implementer checks these against the USB-IF vendor list before ratifying) |
| `PAD_GLYPH_FAMILIES` | letters, swapped, plain | choices | R-33.9 |
| `PAD_GLYPH_STYLE_DEFAULT` | auto | choice | R-33.9 |

### 4.5 Remapped bindings

`InputPrompt` resolves `action` through the **current** bindings table (defaults plus the player's remaps), takes the **primary** binding for the active method, and draws it. The alias shows only in the Controls list. If an action has no binding for the active method (the player cleared it), the prompt draws a dash and the control's accessible name says "not bound". The same function feeds the keyboard keycap, so keyboard remaps (§6) behave identically. Keyboard labels come from a `KeyboardEvent.code` to label table (`KeyR` to `R`, `Digit1` to `1`, `ShiftLeft` to `Left Shift`) in US-QWERTY names, as `08` §10.2 does today; `navigator.keyboard.getLayoutMap()` is not relied on (unverified cross-browser).

### 4.6 Hints in strings: tokens

A catalog string may contain `{key:<actionId>}`. `Hint` splits the string on tokens and renders text and `InputPrompt` in order, so the zh-Hant catalog and every locale reuse the mechanism (`08` C17). `resolveStrings` is unchanged. A token for an unknown action fails the catalog test at load (the content rule: errors name file, field and rule).

### 4.7 Accessibility of prompts, layout stability, switching feedback

- A glyph is `aria-hidden`; the control's accessible name carries the action and the key or button name ("Ultimate, right trigger"). Screen readers never read an icon.
- A glyph and a keycap occupy the same box height; width is fixed per family, so the dock and the cards do not reflow on a method switch (tested, §4.8).
- First connect shows one short notice in the §7.5 class ("Controller connected"); a disconnect shows one ("Controller disconnected"). With reduced motion the notice cross-fades (`08` §12.3).
- `data-input-method="keyboard-mouse|gamepad"` is set on the UI root, which also drives the cursor hide (§1.5) and the focus ring (§5.6).

### 4.8 Proposed rows and tests

R-33.9 carries the family and vendor rows above. R-33.11 states the prompt rule: **every on-screen key or button name comes from `InputPrompt`**, and the keyboard-mouse and gamepad prompts for an action name the same action.

| Test | Level | Fails if |
|---|---|---|
| `classifyPad` table: ids in Firefox form (`054c-09cc-Wireless Controller`), Chrome form (`Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)`), Windows XInput (`Xbox 360 Controller (XInput STANDARD GAMEPAD)`), macOS style with no vendor, Safari trimmed hex (`57e-2009-Pro Controller`), junk | unit | the parser is deleted or one browser form fails |
| Every `ActionId` has a keyboard label and a glyph in all four families (catalog completeness) | unit | a prompt would render empty |
| `InputPrompt`: keyboard method gives text, gamepad method gives a glyph, a remapped action shows the remapped one, an unbound action shows a dash with "not bound" | component | any branch removed |
| Architecture: no `className="hz-key"` and no `<kbd` outside `ui/root/kit` (admin overlay allow-listed by path) | architecture | a literal key returns |
| Catalog test: every `{key:…}` token names a real action in both locales | unit | typo ships |
| Playwright with a stubbed pad (§10): the ultimate slot shows `R`, a stick move switches it to the trigger glyph, a keydown switches it back; dock bounding box differs by at most 1 px between the two states | browser | live switch or layout shift broken |
| Playwright: changing the glyph style in Settings redraws every prompt on screen at once | browser | stale prompts |

## 5. Menus and UI navigation by pad

### 5.1 Decisions

| # | Decision | Reason |
|---|---|---|
| D20 | A `ui/nav` module (L5) owns pad navigation. It receives **intents** (`up down left right confirm back tabPrev tabNext aux1 aux2 panX panY zoom`), never raw pad state and never synthetic keyboard events as its main route. | The UI is plain DOM buttons with native focus; moving DOM focus and calling `click()` reuses every existing control, and it keeps `AGENTS.md` §3 (UI reads a published state, owns no device). |
| D21 | Intents come from `services/input/pad/nav-intent.ts`: sticks become digital directions with hysteresis and auto-repeat counted in **polled frames** (R-33.10). | Same no-clock rule as §2.5; one file, one job. |
| D22 | **Screens that already have a key dispatcher register actions** instead of being driven by geometry: level-up, hub tab cycling, the skill tree. Every other panel uses the generic geometry mover. | Where a screen has meaning for left and right (cards, tabs, a graph), geometry would be wrong. |
| D23 | **One poller at a time.** While a run is mounted `run-driver` polls; otherwise a small `app/shell/pad-pump` rAF loop polls. Intents are produced whenever the phase is **not live** (or no run exists), so the same code serves `Start`, hub, level-up, pause and results. | `run-driver` already samples every frame in every phase (`run-driver.ts:262`). |
| D24 | A pad button that is down as a live phase starts is **swallowed until released** (R-33.8). | Otherwise the `A` that confirmed "Begin run" would also be the first jump. Keys keep their existing behaviour so no golden tape moves. |

### 5.2 Focus movement (generic mover)

- **Scope.** The mover works inside the nearest `[data-nav-scope]`, or the topmost open overlay (`role="dialog"` or the existing overlay roots), so focus cannot leave a modal. Closing it returns focus to the control that opened it.
- **Candidates:** visible, enabled `button`, `a[href]`, `input`, `select`, `[role=button|radio|tab|menuitem]` and `[tabindex="0"]`. A disabled control is not focusable already (`08` §2.4), so it is skipped without a rule.
- **Rule (`pickNext`, pure):** for a direction, take candidates whose centre lies in a 90 degree cone on that side of the focused rectangle; score = distance along the axis + 2 × the perpendicular offset; the lowest score wins; ties go to DOM order. No candidate in the cone means focus stays (no wrap), except in a one-row tab strip, which wraps.
- **First press only reveals.** With nothing focused, the first intent focuses the scope's `[data-nav-default]` (the primary action, or the first candidate) and moves nothing else, so the player sees where they are before they move.
- **Confirm** calls `click()` on the focused control (a toggle flips, a button runs). **Back** runs the top registered back handler, else clicks a `[data-nav-back]` control in scope, else nothing, so `Camp` and `Start` stay inert on back like `Esc` (`08` §2.1 N1).

### 5.3 Controls that are not buttons

| Control | Pad behaviour |
|---|---|
| Slider (`input[type=range]`) | left/right changes the value by one `step` (or one twentieth of the range when `step` is `any`), through the native setter and an `input` event so the existing `onChange` and live preview run; up/down moves focus. Hold repeats at the R-33.10 rate. |
| Segmented control (`role=radiogroup`: UI scale, shake, camera distance, difficulty, glyph style) | left/right moves and applies the selection as arrow keys do natively; up/down leaves the group. |
| Toggle | confirm flips it. |
| Menu (the language menu C17) | confirm opens, up/down moves, confirm selects, back closes and returns focus. |
| Settings section nav | bumpers cycle the five sections; the rows list is the scope. |
| Level-up cards | d-pad or stick left/right moves card focus (the existing `focusCard`), confirm picks the focused card, `X` reroll, `Y` banish the focused card, `B` skip (§2.2). The `1 2 3` shortcuts stay. |
| Hub tabs | bumpers call the existing `cycleTab`. |
| Skill tree | the graph container is `data-nav="keys"`: direction intents are forwarded as arrow `keydown` to the focused node, which the tree already turns into "move to the linked node, camera follows" (`tree-canvas.tsx` header); right stick pans (a registered `pan` action calling `panBy`), triggers zoom out and in, `X` allocates the focused node (the `allocateKey` the card already shows), `Y` fits the view, bumpers switch the class tab, confirm opens the node detail, back closes it. |
| Results reveal | any button skips to the end, as any key does (`08` §10.2). |
| Text entry | none exists (only the dev-only admin search box, `src/ui/admin/admin-panel.tsx:126`, which the pad does not target). Every shipped flow is reachable without text. |

### 5.4 Intent shaping

A direction becomes "pressed" when the stick crosses `PAD_NAV_STICK_PRESS` and "released" below `PAD_NAV_STICK_RELEASE`; a held direction repeats after `PAD_NAV_REPEAT_DELAY_FRAMES` polled frames and then every `PAD_NAV_REPEAT_FRAMES`. The d-pad uses the same machine. When both the d-pad and the stick are held, the most recent wins. Repeats stop on any release, blur, disconnect or phase change.

### 5.5 Mouse and pad together

- Hover never moves focus. A click focuses the clicked control (native).
- A pad intent while the method is `keyboard-mouse` **switches the method first** (the §1.3 rule counts it as activity) and is then applied, so the first press never feels ignored.
- In `gamepad` method the focus ring is drawn (§5.6); a mouse nudge past the §1.3 threshold switches back, and the pad ring disappears.

### 5.6 Focus visibility

`[data-input-method="gamepad"] :focus` draws a 3 px outline in the gold token with a 2 px offset, never colour alone (a notch at the corner, `08` §12.1), and the high-contrast HUD setting thickens it. The keyboard's existing `:focus-visible` stays as it is. A script `focus()` after a pad press would not show `:focus-visible` in some browsers, which is why the pad ring keys off the method attribute and not `:focus-visible`.

### 5.7 Proposed rows (section 33, continued) and module placement

| Constant | Value | Unit | Rule ID |
|---|---|---|---|
| `PAD_NAV_STICK_PRESS` | 0.6 | deflection | R-33.10 |
| `PAD_NAV_STICK_RELEASE` | 0.4 | deflection | R-33.10 |
| `PAD_NAV_REPEAT_DELAY_FRAMES` | 24 | polled frames | R-33.10 |
| `PAD_NAV_REPEAT_FRAMES` | 6 | polled frames | R-33.10 |

R-33.8 states the swallow-until-release rule of D24.

| File | Layer | Job |
|---|---|---|
| `services/input/pad/nav-intent.ts` | L3 | sticks and d-pad to intents (§5.4) |
| `ui/nav/pick-next.ts` | L5 | the §5.2 geometry as a pure function |
| `ui/nav/pad-navigator.tsx` | L5 | scope handling, focus, click, slider and radio handling, back stack |
| `ui/nav/use-nav-actions.ts` | L5 | `useNavActions({tabPrev, tabNext, back, pan, zoom, aux1, aux2})` registration |
| `ui/nav/nav-css.ts` | L5 | focus ring |
| `app/shell/pad-pump.ts` | L6 | the rAF poll outside a run; wires `InputDevices` to `ui/nav` and to `ui/store/input-store` |

Edits to existing files are small and listed in §11 (data attributes, registered actions, the `InputPrompt` swap).

### 5.8 Tests that prove section 5

| Test | Level | Fails if |
|---|---|---|
| `pickNext`: a 3×3 grid in every direction, a disabled cell skipped, a tie broken by DOM order, no wrap off the edge, wrap in a one-row strip | unit | the geometry is deleted |
| Focus trap: with a dialog open, no intent reaches a control outside it; closing restores focus | component | scope leaks |
| `nav-intent`: press at 0.6 not 0.59, release at 0.4, repeat at frames 24, 30, 36, stops on release | unit | hysteresis or repeat wrong |
| Slider: one right intent changes the value by one step and fires `onChange`; a held intent repeats by frames | component | slider ignored |
| Radio group: right moves and applies; down leaves | component | segmented control ignored |
| Swallow rule: `A` down at a live phase start gives no `JUMP` edge until released and pressed again | unit | confirm leaks into play |
| Playwright, pad only (stubbed `getGamepads`, no keyboard, no mouse): `Start` Play, Camp tab cycle with bumpers, Begin run, level-up pick, pause with Start, Resume, results retry | browser | any step needs a key or click |
| Playwright: skill tree walk, pan with the right stick, zoom with triggers, allocate a node with `X` | browser | tree not reachable |
| Playwright: Settings slider and segmented row changed by pad, and the changed value persists after a reload | browser | control or save broken |

## 6. Settings

### 6.1 Decisions

| # | Decision | Reason |
|---|---|---|
| D25 | The **Controls** section of Settings (`src/ui/settings/settings-panel.tsx`, `ControlsRows`) gains a **Controller** group under the existing bindings list. The group is always shown, with or without a pad connected, so a player can set it up first. The line "Press any button on a controller to connect it" shows while none is connected (§1.4). | The browser hides a pad until its first press (§8). |
| D26 | The bindings list becomes **two columns, Keyboard and mouse, Controller**, built from the one bindings table (§4.1 D15). The note "Read-only: keys cannot be rebound in this version" is replaced in the phase that ships remapping (P3). `08` §10.4 and §12.4 amendments land in the same change (`AGENTS.md` §5). | A prompt and the list can never disagree. |
| D27 | Every control is **live** and **persisted**; none is session-only. | All have harmless defaults (`12` §10.1 item 4), so the "not saved between sessions" helper text (`08` §11.1) is not needed. |
| D28 | **Remapping is a capture flow with conflict handling** (§6.3), covers pad **and** keyboard, and can never leave a screen unleavable (R-33.13). | Owner scope (§9): "remapping for everything". Keyboard rebinding is in (ruling Q5). |

### 6.2 The controls

| Control | Type | Values | Default | Field |
|---|---|---|---|---|
| Glyph style | segmented | Auto, Letters, Swapped letters, Plain | Auto | `padGlyphStyle` |
| Stick deadzone | slider | `PAD_DEADZONE_RANGE` | `INPUT_DEADZONE` | `padDeadzone` |
| Stick response | segmented | Linear, Smooth, Precise (`PAD_CURVE_CHOICES`) | Smooth | `padCurve` |
| Look sensitivity | slider | `PAD_LOOK_SENS_RANGE` | 1.0 | `padLookSensitivity` |
| Invert look Y (controller) | toggle | on or off | off | `padInvertY` |
| Swap sticks | toggle | on or off (left stick looks, right stick moves) | off | `padSwapSticks` |
| D-pad moves | toggle | on or off (digital eight-way, diagonals scaled like the keyboard's, R-3.3) | off | `padDpadMove` |
| Vibration | segmented | Off, Low, Normal, High (`PAD_VIBRATION_CHOICES`) | Normal (ruling Q6) | `padVibration` |
| Test vibration | button | plays one Normal-strength pulse | n/a | none |
| Controller (read-out) | text | the browser's pad name, its glyph family, and "layout not supported" for any non-standard pad | n/a | none |
| Reset controller settings | button | restores every field above and every pad binding to its default | n/a | none |
| Keyboard and controller bindings | capture rows (§6.3) | per action | defaults (§2.2) | `padBindings`, `keyBindings` |

**Aim assist has no control** until the §3.2 measurement calls for it (§3). A field is added when and if assist is built; this document does not reserve one (`AGENTS.md` §5).

The existing `invertY` stays **session-only and mouse-only** (`08` §11.1); the pad has its own saved `padInvertY` because players often invert one device and not the other. The existing `camSensitivity` stays the mouse slider (R-4.2).

### 6.3 Remapping: capture, conflicts, safety

1. The player focuses a binding row and confirms. The row shows "Press a button" (or "Press a key" for a keyboard row), and `InputDevices` enters **capture**: the next rising edge from the active pad (or the next `keydown`) is the candidate. Capture is the only mode in which a button reaches the settings UI as a raw edge.
2. **Cancel:** the controller's Start button, `Esc`, a click on the visible Cancel button, or `PAD_REMAP_CAPTURE_FRAMES` polled frames without a press. Start and `Esc` are therefore not capturable as a candidate; they are the pause binding anyway.
3. **Conflict groups.** Actions that can be pressed in the same phase must not share a button. Group A (live phase): jump, dash, ultimate, interact, lock-on, pause. Group B (menus): confirm, back, tab previous and next, the level-up reroll, banish and skip, results retry, keep and Camp, tree allocate and fit. A group A binding and a group B binding may share a button (phase ownership already separates them, `08` §10.1, the same reason one button is dash in a run and back in a menu).
4. **On a conflict inside a group** the row shows "That button is already <action>. Swap, or Cancel." **Swap** is the default focus: the other action takes the button this action gave up. No action is silently left without a binding.
5. **Never unleavable (R-33.13):** confirm, back and pause each keep at least one pad binding and one keyboard binding; the UI refuses to clear the last one. A fixed, non-remappable **reset chord**, Back plus Start held for `PAD_RESET_HOLD_FRAMES` polled frames in any menu, restores the default pad bindings, so a player who somehow made menus unusable can recover without a mouse.
6. **Reserved and never rebindable:** `Esc` as the pointer-lock unlock gesture (`08` §10.5.1: the browser's, not ours), browser chords (`08` §10.5), `Tab` focus navigation, and the Guide button (not readable). A keyboard rebind to a modifier chord or a browser-reserved key is rejected with the reason.
7. A remap applies at once and is saved debounced like any setting (R-18.8, `12` §8.1 T3). The prompts everywhere redraw (§4.5).

### 6.4 Persistence, `12-save.md` §5.2 A5, and the version question

**Answer: no `saveVersion` bump is needed.** `12` §5.2 A5 and D-475 say an additive settings field with a harmless default needs no bump: a record without the field reads it as its default through the §7.4 `missing-field-default` repair, and the settings loader walks its own chain. All fields below are additive with defaults.

Proposed additions to `SettingsDoc` (`12` owns the schema; this is the amendment to hand it, as D-551 did):

| Field | Type | Default | Validation and repair |
|---|---|---|---|
| `padGlyphStyle` | `"auto" \| "letters" \| "swapped" \| "plain"` | `"auto"` | not one of the four: `out-of-grammar-defaulted` |
| `padDeadzone` | number in `PAD_DEADZONE_RANGE` | `INPUT_DEADZONE` | outside: `out-of-range-clamped` |
| `padCurve` | `"linear" \| "smooth" \| "precise"` | `"smooth"` | grammar repair |
| `padLookSensitivity` | number in `PAD_LOOK_SENS_RANGE` | 1.0 | clamp |
| `padInvertY`, `padSwapSticks`, `padDpadMove` | boolean | false | grammar repair |
| `padVibration` | one of `PAD_VIBRATION_CHOICES` | Normal | snap to nearest choice, a midpoint to the larger (the D-551 rule for `shakeIntensity`) |
| `padBindings` | sparse map `ActionId` to `number[]` of standard button indices 0 to 16 | `{}` (defaults) | **per entry**: an unknown action is dropped, an out-of-grammar entry defaults that action, a conflict (§6.3) or a clear of confirm/back/pause (R-33.13) defaults the affected actions; the rest of the record is kept |
| `keyBindings` (ruling Q5: yes) | sparse map `ActionId` to `KeyboardEvent.code[]` | `{}` | per entry, against an allow-list of codes that excludes the §6.3 item 6 reserved set |

Sparse maps store only overrides, so a later change of a default reaches players who never remapped. Iteration uses the registry order of `ActionId`, never the object's key order. The implementer verifies, in `12` §7.4 and its loader tests, that **rolling back to a build without these fields still loads the record** (unknown keys ignored); that is a safety check, not a bump trigger. `padBindings` and `keyBindings` are never read by a run and never enter the R-16.5 hash (the sim sees frames, R-14.8).

### 6.5 Proposed rows (section 33, continued)

| Constant | Value | Unit | Rule ID |
|---|---|---|---|
| `PAD_VIBRATION_CHOICES` | 0, 0.4, 0.7, 1.0 (Off, Low, Normal, High) | × cue magnitude | R-33.12 |
| `PAD_VIBRATION_DEFAULT` | 0.7 | × cue magnitude | R-33.12 |
| `PAD_REMAP_CAPTURE_FRAMES` | 300 | polled frames | R-33.13 |
| `PAD_RESET_HOLD_FRAMES` | 120 | polled frames | R-33.13 |

R-33.13 also states conflict groups (§6.3 item 3) and the never-unleavable rule (item 5).

### 6.6 Module placement and tests

`services/input/action-bindings.ts` (table, defaults, `applyOverrides`, `findConflict`; pure), `services/settings` (the new fields through the existing port), `services/save` (loader repairs, `12` §5.2), `ui/settings/controller-group.tsx` and `ui/settings/binding-row.tsx` (capture UI), `ui/store/settings-store.ts` (fields), `services/input/pad/pad-capture.ts` (the capture mode of `InputDevices`).

| Test | Level | Rule | Fails if |
|---|---|---|---|
| Record with none of the new fields loads every default with `missing-field-default`; no `saveVersion` change | unit (`tests/save`) | `12` §5.2 A5 | a bump or a refusal appears |
| Junk values: `padDeadzone: 9`, `padCurve: "x"`, `padVibration: 0.55`, a binding `[99]`, a binding of an unknown action | unit | `12` §7.4 | a repair is missing; `0.55` snaps to `0.7` |
| Per-entry repair: one bad binding does not reset the others | unit | R-33.13 | whole-record reset |
| `findConflict`: swap gives both actions a binding; group A against group B does not conflict | unit | R-33.13 | silent unbinding |
| Clearing the last confirm, back or pause binding is refused | unit | R-33.13 | a player can lock themselves out |
| Reset chord held `PAD_RESET_HOLD_FRAMES` restores defaults; one frame short does not | unit | R-33.13 | chord off by one |
| Capture: next edge binds; Start and the timeout cancel; the Guide index is never offered | unit | R-33.13 | capture leaks or never ends |
| Playwright: remap Dash to the left bumper, reload, the HUD and the Controls list show the left bumper glyph, and the left bumper dashes in a run | browser | R-33.11 | remap not applied, saved or shown |

## 7. Haptics

### 7.1 What the browsers support (sources in §8)

| Capability | Chrome | Firefox | Safari macOS | Safari iOS |
|---|---|---|---|---|
| `Gamepad.vibrationActuator` | 68 | **no** | 16.4 | **no** |
| `GamepadHapticActuator.playEffect()` and `reset()` | 68 | **no** | 16.4 | **no** |
| legacy `hapticActuators` / `pulse()` | never | 55, flagged to be removed | never | never |

(MDN browser-compat-data `api/Gamepad.json` and `api/GamepadHapticActuator.json`, read 2026-11-20; Edge mirrors Chrome.) `hapticActuators` is "Experimental" on MDN and "does not appear to be defined in any specification"; `vibrationActuator` is marked "Limited availability". Which physical pads honour the effect on which OS is **unverified**; a hardware matrix is part of P3 (§8.5).

**Decision:** use `vibrationActuator.playEffect("dual-rumble", …)` only. Never call the legacy `pulse()`. **Firefox and iOS players get no rumble**; the Vibration control then shows disabled with "Not available in this browser" (`08` §2.4 disabled-and-labelled) and no claim of support is made anywhere.

### 7.2 The spec facts the design depends on (https://w3c.github.io/gamepad/, read 2026-11-20)

- `playEffect(type, params)` returns a promise resolving `"complete"` or `"preempted"`. A new call preempts the running one; `reset()` stops it.
- `dual-rumble` takes `startDelay`, `duration` (ms), `weakMagnitude`, `strongMagnitude` (0 to 1). Out-of-range values reject with `TypeError`; an unsupported type with `NotSupportedError`; a hidden or inactive document with `InvalidStateError`. A document that becomes hidden stops the effect.
- The user agent may cap total duration and "RECOMMENDED … a maximum of 5 seconds".

So the module catches every rejection, treats `InvalidStateError` as "drop", and keeps every effect far below 5 s.

### 7.3 Which events rumble

Haptics is a **presentation sink**, the sibling of audio and screen shake: it reads the sim's events (lane S) and never writes the sim, so hashes cannot move. It mirrors the shake table (R-28.x) and the audio bindings (`services/audio/bindings.ts`, R-31.15).

| Cue | Event (`02` §8.2) | Weak | Strong | Duration | Priority |
|---|---|---|---|---|---|
| `hurt` | `DamageDealt` on the player; strong rises with the damage fraction as the shake does (`SHAKE_HURT_FULL_AMOUNT`) | 0.4 | 0.3 to 0.7 | 120 ms | 2 |
| `heavy_hit` | `KnockbackApplied` on the player (boss slam, charge) | 0.6 | 1.0 | 250 ms | 3 |
| `boss_phase` | `BossPhaseChanged` | 0.8 | 0.8 | 400 ms | 3 |
| `ultimate` | `UltimateUsed` | 0.9 | 0.6 | 200 ms | 2 |
| `level_up` | `LevelUpOffered` | 0.7 | 0 | 150 ms | 1 |
| `death` | `RunEnded` on a defeat | 1.0 | 1.0 | 500 ms | 4 |

The player's own critical hits do **not** rumble: they are frequent, and a constant buzz is the exact failure haptics design avoids. These magnitudes are proposals tuned by feel; there is no measurement behind them, and they are to be set on real hardware in P3.

### 7.4 Cap and duration rules

- **One effect at a time.** A new cue plays only if it has a **higher or equal priority** than the one still running, or the running one has finished; otherwise it is dropped. (The browser would preempt anyway; this rule picks the winner instead of "last wins".)
- **Minimum gap** of `PAD_RUMBLE_MIN_GAP_FRAMES` polled frames between two accepted cues of any kind, and each cue keeps the cooldown of the shake event it mirrors (`SHAKE_HURT_COOLDOWN_S`, `SHAKE_HEAVY_COOLDOWN_S`, referenced, not copied).
- **Maximum duration** `PAD_RUMBLE_MAX_MS` for any effect; the cue table above is validated against it at load (a longer record fails with file, field and rule ID).
- **Strength** scales both magnitudes by the `padVibration` choice and clamps to 1; Off plays nothing.
- **`reset()`** on pause, on leaving a live phase, on a pad change, on disconnect and on `visibilitychange` to hidden. No cue plays outside a live phase except `death`, which plays on the run's end beat.
- **Reduced motion does not disable haptics** (it governs motion, `08` §12.3); the Vibration control does. Haptics are never the only channel for information (§9).
- Frames, not wall time, count the gap: `run-driver` passes the rendered-frame counter, and the effect's own `duration` is handed to the browser, never measured.

**Proposed rows (section 33, continued):**

| Constant | Value | Unit | Rule ID |
|---|---|---|---|
| `PAD_RUMBLE_MAX_MS` | 500 | ms | R-33.12 |
| `PAD_RUMBLE_MIN_GAP_FRAMES` | 6 | polled frames | R-33.12 |
| the cue table of §7.3 | as above | magnitude, ms, priority | R-33.12 (a record in `services/haptics/cues.ts` is the definition site, `charter §6.1`) |

### 7.5 Module placement and tests

`services/haptics/` (L3, imports `core` only, no DOM types beyond a small `HapticActuatorLike` interface): `cues.ts` (records), `bindings.ts` (event kind to cue, like audio), `haptics.ts` (priority, gap, cap, scale, reset), `index.ts`. `app/run/haptics-sink.ts` (sibling of `audio-sink.ts`) feeds events and owns the actuator lookup on the active pad.

| Test | Level | Fails if |
|---|---|---|
| Cue records validate: duration at most `PAD_RUMBLE_MAX_MS`, magnitudes in 0 to 1, every cue has a binding | unit | a bad record loads |
| Fake actuator records calls: priority winner, minimum gap, scale by choice, Off plays nothing | unit | any rule deleted |
| `reset()` on pause, phase exit, pad change, hidden | unit | rumble continues after pause |
| No actuator, `playEffect` rejecting `InvalidStateError` or `NotSupportedError`: no throw, no unhandled rejection | unit | an error escapes |
| Hash equality: a run with a haptics sink and one without give equal R-16.5 hashes (the sink is read-only) | headless | the sink writes the sim |
| Playwright: stubbed pad with a recording `vibrationActuator`; a player hit calls `playEffect` with the table's magnitudes at Normal; Off calls nothing | browser | wiring or setting broken |

## 8. Browser support and limits

All facts below were read from the cited source on 2026-11-20 by research agents; each is marked **verified** (read on the page) or **unverified**. Nothing is run on a real pad or a real Safari in this document (`AGENTS.md` §6: platform claims need the CI platform or are reported unverified; CI is Linux x64 and has no pad).

### 8.1 Verified

| Fact | Source |
|---|---|
| Gamepad API support: Chrome 21, Edge 12, Firefox 29, Safari macOS 10.1, Safari iOS 10.3 (Firefox Android 32) | https://caniuse.com/gamepad ; https://github.com/mdn/browser-compat-data/blob/main/api/Gamepad.json |
| Standard mapping: **17 buttons, indices 0 to 16**, and 4 axes: 0 left horizontal, 1 left vertical, 2 right horizontal, 3 right vertical. `mapping` is `"standard"` only when the layout matches, else `""` | https://w3c.github.io/gamepad/ (Remapping section) |
| `getGamepads()` returns a **snapshot** of connected and interacted-with pads; sample as closely as possible before animation callbacks; MDN says call it every frame and read the latest object for the index | https://w3c.github.io/gamepad/ ; https://developer.mozilla.org/en-US/docs/Web/API/Gamepad_API/Using_the_Gamepad_API |
| `gamepadconnected` and `gamepaddisconnected` fire on `Window` | https://w3c.github.io/gamepad/ |
| **Gamepad user gesture:** `getGamepads()` returns an empty list until a pad button goes from up to down, or an axis crosses a user-agent threshold, while the document is fully active with user attention. The connect event fires only after that. A pad already connected at page load fires it on the first press or move | https://w3c.github.io/gamepad/ ; Chromium `device/gamepad/gamepad_provider.cc` (`ever_had_user_gesture_`) |
| Firefox exposes pads only when the user interacts with one **with the page visible** | https://developer.mozilla.org/en-US/docs/Web/API/Gamepad_API/Using_the_Gamepad_API |
| Permissions Policy feature `gamepad`, default allowlist `*`; if disallowed `getGamepads()` throws `SecurityError` and no events fire (matters only if the game is ever embedded cross-origin) | https://w3c.github.io/gamepad/ |
| `Gamepad.id` format is unspecified; the spec recommends vendor and product ids and forbids serial numbers and Bluetooth addresses. Firefox: `vendorhex-producthex-name` | https://w3c.github.io/gamepad/ ; https://developer.mozilla.org/en-US/docs/Web/API/Gamepad/id |
| `index` is first-come, first-served from 0 and a disconnected index is not given to a still-connected pad | https://w3c.github.io/gamepad/ |
| Hidden documents expose no state and haptics stop; `playEffect` rejects with `InvalidStateError` when the document is hidden | https://w3c.github.io/gamepad/ |
| Haptics matrix of §7.1 | MDN browser-compat-data `api/Gamepad.json`, `api/GamepadHapticActuator.json` |
| On Windows the Steam overlay hooks the gamepad APIs and injects an emulated Xbox controller; on macOS and Linux a driver provides one; extra inputs on other pads can collide (the PlayStation touchpad click and Options both map to Start) | https://partner.steamgames.com/doc/features/steam_controller/steam_input_gamepad_emulation_bestpractices |
| Chrome ships a Switch Pro mapper to the standard layout (`MapperSwitchPro`) | Chromium `device/gamepad/gamepad_standard_mappings.cc` |
| WebKit has an open proposal (status NEW) to add `vendorId`, `productId` and `name`; the id differs per engine today | https://bugs.webkit.org/show_bug.cgi?id=273981 |

### 8.2 Unverified (do not rely on these; each has a guard in the design)

| Claim | Guard |
|---|---|
| Whether buttons 6 and 7 carry an analog `value` in the standard mapping (the spec does not say) | D12: read `value`, fall back to `pressed`, hysteresis |
| Whether a **secure context** is required: Mozilla Hacks announced it for Firefox 81 (planned dates, not confirmed shipped), the W3C text read does not mention it, and Chrome and Safari are unverified | Serve production over HTTPS (localhost is a secure context); a unit-testable `isSecureContext` read gives a Settings line "Controllers need a secure page" when false |
| Chrome's and Safari's exact `Gamepad.id` strings; Firefox's and Safari's mapping of a DualShock 4 or Switch Pro | tolerant `classifyPad`; ignore `mapping !== "standard"`; hardware matrix in §8.5 |
| The browser-visible id of a Steam Input virtual pad, and whether Steam's desktop-config mode gives keyboard and mouse instead of a pad | classify by name as well as vendor; no claim in the UI |
| Whether Chrome stops polling a backgrounded tab (the spec and Firefox hide state from a hidden page; the Chromium files read show no visibility logic) | the existing hidden-tab pause (R-14.5) and held-state clear |
| `timestamp` support (MDN contradicts itself) | not used; time is frames |
| Safari behaviour on page load, iOS controller types and the standard mapping there | iOS is **not a target**: the charter lists mobile and touch as "not requested" (`DESIGN-CHARTER.md` §5), pointer lock and the run UI are desktop |
| Which physical pads honour `dual-rumble` on which OS | hardware matrix (§8.5) |

Two source quirks worth recording: MDN's *Using the Gamepad API* says the first value of `getGamepads()` is "always null", which conflicts with the spec's index-0 rule (the producer skips `null` entries and trusts `index`); and MDN's `hapticActuators` page marks the property experimental and absent from any specification (the reason the haptics module never calls it).

### 8.3 Limits the player will meet, and what the UI says

| Situation | Behaviour | Copy (new strings, both locales) |
|---|---|---|
| Pad not pressed yet | invisible to the page | "Press any button on a controller to connect it." |
| Non-standard mapping | ignored for play, listed | "This controller's layout is not supported." |
| No `vibrationActuator` | Vibration disabled | "Not available in this browser." |
| Not a secure context | the API may be refused | "Controllers need a secure (HTTPS) page." |
| Tab hidden | pause (R-14.5), no input | none |
| Steam Input on | the pad looks like an Xbox pad, prompts show letters | none |

### 8.4 Pointer lock and the pad

A pad never needs the lock (§1.5). A player who uses both devices keeps the existing click-to-relock rule. Pad input is read whether or not the canvas has focus **while the page is visible and focused**, which is the browsers' own rule; the existing blur handler clears held state when focus leaves.

### 8.5 Verification debt, stated plainly

The headless and stubbed-API tests (§10) prove the logic. They do **not** prove any real controller works. Before P1 is called done, the owner or a tester runs this matrix on hardware and records the result in `docs/STATUS.md` as "verified on <pad> in <browser>":

| Pads | Browsers |
|---|---|
| an Xbox-layout pad, a DualSense or DualShock 4, a Switch Pro pad, a third-party pad, a Steam Deck or Steam Input session | Chrome, Firefox, Safari on macOS; plus the wired and wireless variants available |

Until then P1's status word is **complete-sim / unverified-render** (charter §6.5), never DONE.

## 9. Accessibility

| Need | Provision | Where |
|---|---|---|
| Remap everything | every pad and keyboard action is in the bindings table; capture flow, conflict swap, never-unleavable rule, reset chord | §6.3, R-33.13 |
| One-handed play | all actions remappable to one side; "D-pad moves" gives eight-way movement on the d-pad; "Swap sticks" for a dominant hand. **Camera look still needs a stick or the mouse.** A look assist that turns the camera toward the move direction ("auto-turn") would remove that, but changes how aim is produced and needs rulebook values, so it is **not built now (ruling Q7)** and is not specified here | §6.2 |
| Hold-to-toggle | **no gameplay action requires holding a button**: jump, dash and ultimate are presses (R-18.2), and the only sustained inputs are movement and look. So there is nothing to toggle today. **R-33.14** makes it a rule: a future action that needs a hold ships with a toggle option in the same change | R-33.14 |
| On-screen indicators | glyphs in the active family on every prompt; a "Controller connected / disconnected" notice; the pause notice on a disconnect; the active pad's name and family in Settings; a visible gold focus ring in pad mode | §1.5, §4.7, §5.6 |
| Not colour alone | glyphs differ by letter and position, not only colour; the focus ring has a corner notch; `08` §12.1 stands | §4.4, §5.6 |
| Not haptics alone | no information is carried only by rumble; each cue has a screen and sound channel already | §7 |
| Tremor and drift | deadzone up to `PAD_DEADZONE_RANGE`'s top, a precise curve, a look-sensitivity floor; no timing-critical or rapid-repeat press exists in the game | §6.2 |
| Low vision and scale | glyphs are SVG with `currentColor`, scale with `UI scale`, and follow the high-contrast HUD | §4.3 |
| Screen readers | glyphs are `aria-hidden`; every control's name states the action and the key or button | §4.7 |
| Motion sensitivity | pad notices cross-fade under reduced motion; stick look adds no new shake; the look rate has a setting | §4.7, §2.4 |
| Recovery | reset chord, a Reset button, a capture timeout, Cancel on every capture | §6.3 |

**Proposed row (section 33):** R-33.14, the hold-to-toggle rule above (no number).

## 10. Testing

### 10.1 Headless: a fake pad source feeding the producer

- `tests/harness/fake-pad-source.ts` implements `PadSource` (§1.2). A script is a list of steps: `{ frames: 60, lx: 1 }`, `{ press: [0] }`, `{ release: [0] }`, `{ connect: id }`, `{ disconnect: true }`, `{ hidden: true }`. The harness advances one polled frame per step frame and calls `devices.poll()` then `input.sampleFrame(dt)`, with `dt` fixed (`1/60`) or varied on purpose.
- It needs no DOM beyond what `tests/unit/services/input/input-service.test.ts` already uses for the keyboard.
- **Pad tape:** the script's frames are recorded and replayed through `stepSimulation` twice (the `tests/determinism` and `control-tape.test.ts` shape); the R-16.5 hashes must match, and a mutated tick must change the hash (the vacuity control `pnpm run test:determinism` already enforces). A new tape is recorded from a pad script and stored beside, never over, `golden.bin` and `rich.bin`; recording follows the existing practice of recording on linux/amd64 (`docs/STATUS.md`).
- **Equivalence:** a pad script and a keyboard script chosen to give the same frame sequence give the same hash.

### 10.2 Playwright: stubbing `navigator.getGamepads`

- `tests/browser/support/pad-stub.ts` installs, through `page.addInitScript`, a `navigator.getGamepads` that returns one object per connected stub pad (`id`, `index`, `mapping: "standard"`, `connected`, `axes`, `buttons: [{pressed, value}]`, an optional recording `vibrationActuator`) and exposes `window.__pad` with `connect(id)`, `disconnect()`, `axis(i, v)`, `press(i)`, `release(i)`. `connect` dispatches a real `gamepadconnected` event. The stub honours the user-gesture rule (nothing is returned until the first `press` or axis move), so the "Press any button" path is tested.
- New specs run in the existing `chromium` project against the dev server; the phase gate for P1 and P2 adds a production-build spec, which means adding its filename pattern to `GATE_SPEC` in `playwright.config.ts` (a change for the implementer, not this document).
- The stub proves **our** use of the API. It cannot prove any real pad or browser behaves as the spec says (§8.5).

### 10.3 The tests that prove each owner-visible claim

| Claim | Proof |
|---|---|
| Method switching | §1.6 unit tests; Playwright: connect and press, `data-input-method` becomes `gamepad`; a keydown returns it to `keyboard-mouse`; a 39 px mouse nudge and a 0.3 stick do neither |
| Glyph switching | §4.8: the ultimate slot shows `R`, then the trigger glyph, then `R`; the family follows the stub id (`054c-…` gives plain, `045e-…` letters, `057e-…` swapped letters); the manual override wins; a remap redraws |
| Determinism of pad-driven replays | §2.9 pad tape and equivalence tests, plus the existing `test:determinism` unchanged (a keyboard-only run must not move) |
| Zero-tick and edge rules for the pad | §2.9: the hand-back test for a pad edge |
| Menu navigation | §5.8: pure unit tests for the geometry and repeat machine, component tests for slider and radio, and the Playwright pad-only walk from `Start` to results |
| Pause and disconnect | §1.6; Playwright: Start pauses with and without a lock; a stub disconnect pauses and shows the notice; reconnect clears it |
| Haptics | §7.5 with the recording actuator |
| Save | §6.6 |
| Layering | the existing dependency-cruiser rules plus one architecture test that `services/input/pad/**` and `services/haptics/**` import no `three`, `react` or `zustand` |

### 10.4 The evidence line for each phase

`AGENTS.md` §6 and charter §6.5: a phase is complete only when the headless suite passes **and** the user-facing flow has a named artifact (a screenshot or short capture) made by an exact command. Each phase below names its capture (a Playwright screenshot of the HUD in each method, and of the focus ring) and its command.

## 11. Phasing and effort

Sizes are rough lines of new or changed code, tests included; they are estimates, not measurements.

### P1: play with a pad, and the HUD follows (about 2,000 lines of code, 1,100 of tests)

- **Files (new):** `services/input/pad/{pad-source,pad-state,pad-profile,pad-roster,pad-producer,stick-shape}.ts`, `services/input/{input-method,input-devices,action-bindings,key-labels}.ts`, `ui/store/input-store.ts`, `ui/root/kit/{input-prompt.tsx,hint.tsx,glyph-css.ts}`, `tools/glyphs/build-glyphs.mjs`, `public/assets/input/glyphs.svg` (generated), `tests/harness/fake-pad-source.ts`, `tests/browser/support/pad-stub.ts`.
- **Files (edited):** `services/input/{input-service,types,constants,index}.ts` (merge, `frameDeltaS`, `devices` dependency), `app/run/run-driver.ts`, `app/shell/app-shell.tsx`, `ui/root/run-ui-root.tsx`, `ui/hud/{ability-bar,hud-context}.ts*`, the 16 keycap sites of §4.2, the strings catalogs that name keys, `ui/settings/controls-*` (two columns, read-only), `ui/overlays/pause/pause-menu.tsx` (disconnect notice).
- **Rulebook rows:** R-33.1 to R-33.7, R-33.9, R-33.11, R-33.15 (section 33 is added to `01-core-rules.md` with this phase, provisional until its numbers are tuned).
- **Gate:** typecheck, lint, headless suite, `test:determinism`, the pad tape, the equivalence test; the §3.2 aim measurement run and its result recorded; a browser spec in which a stub pad plays a run (the player moves under stick input, the ultimate fires from the trigger, Start pauses, a disconnect pauses) and screenshots of the HUD in both methods. **Condition (D-555): the owner runs the §8.5 hardware matrix on real pads before P1 is called done**; until the owner records it, the status word stays complete-sim / unverified-render.
- **In P1, by a later ruling (D-555 update):** the three in-run overlays are pad-driven (pause, level-up, results; §5.1 D20 to D24 for those three only: `services/input/pad/nav-intent.ts`, the swallow rule, the repeat delays), through `ui/store/menu-press` rather than `ui/nav`; the keyboard and the pad handlers read the one bindings table; `padDriven` (`"all"`, `"in-run"`, `"none"`) makes every other prompt keep its keycap under the pad.
- **Not in P1:** menu navigation by pad outside a run (a pad player starts the run with a mouse click, as today), remapping, haptics.

### P2: menus by pad (about 900 lines of code, 600 of tests)

- **Files (new):** `services/input/pad/nav-intent.ts`, `ui/nav/{pick-next,pad-navigator,use-nav-actions,nav-css}.ts*`, `app/shell/pad-pump.ts`.
- **Files (edited):** `ui/shell/hub-shell.tsx` (bumper tab cycling), `ui/overlays/level-up/*` (registered actions), `ui/hub/tree/{tree-canvas,skill-tree}.tsx` (`data-nav`, pan and zoom registration), `ui/settings/settings-panel.tsx` (scope, section bumpers), `data-nav-default` and `data-nav-back` attributes on the main panels, the swallow-until-release rule in `pad-producer.ts`.
- **Rulebook rows:** R-33.8, R-33.10.
- **Gate:** the unit and component tests of §5.8 and the pad-only Playwright walk from `Start` to results, with screenshots of the focus ring on three screens.

### P3: settings and remapping, and aim assist if P1's measurement calls for it (about 1,100 lines of code, 800 of tests; assist adds about 300 and 200)

- **Files (new):** `services/input/pad/pad-capture.ts`, `ui/settings/{controller-group,binding-row}.tsx`.
- **Files (edited):** `services/settings`, `services/save` (loader repairs for the new fields, no `saveVersion` bump), `ui/store/settings-store.ts`, `ui/settings/*`, the bindings table (overrides), `12-save.md` §5.2, `08-ui-ux.md` §10.2, §10.4, §11, §12.4.
- **Rulebook rows:** R-33.12 (the vibration choices only; the cue table is P4), R-33.13, R-33.14.
- **Aim assist (conditional):** built here only if the §3.2 measurement's interval has its lower bound above `PAD_ASSIST_TRIGGER_GAP_PCT` (measured over 120 paired seeds: it does not, so no assist is built). It follows §3.3, strength defaults to Off, and its constants become rulebook rows before code.
- **Gate:** the §6.6 tests and the remap, reload and play Playwright spec; if assist is built, its tests and a re-run of the measurement.

### P4: haptics and hardware tuning (about 600 lines of code, 400 of tests)

- **Files (new):** `services/haptics/{cues,bindings,haptics,index}.ts`, `app/run/haptics-sink.ts`.
- **Gate:** the §7.5 tests, the recording-actuator Playwright spec, and a hand tuning pass on real hardware recorded in `DECISIONS.md`.

### 11.1 Amendments the approval triggers (each lands in the change that builds the phase)

Charter §5 ("Not requested, so not built" loses "gamepad" and "key rebinding" (ruling Q5)); `08` §10.2 (a pad column), §10.4 (rewritten, no longer "out of MVP"), §11.1 (new rows), §12.4 (rebinding); `12` §5.2 A5 (the fields of §6.4); `10-modules.md` (the new modules and their layers); `14-testing.md` (the pad stub); `15-roadmap.md` (the four phases); `01-core-rules.md` (section 33, and Deferred item 16 note on the pad's lock-on binding); `DECISIONS.md` (one decision with the source URLs of §8, `AGENTS.md` §10); `docs/STATUS.md`.

### 11.2 Risks the owner should weigh

1. **Real-pad behaviour is unverified** until the §8.5 matrix is run on hardware; the stub cannot catch id-format or mapping surprises.
2. **Number provenance:** every `PAD_*` value is a proposal tuned by feel, not measured (§2.7, §7.3).
3. **`sampleFrame(frameDeltaS)`** is a small interface change in a determinism-adjacent file; it only feeds `aimYaw`/`aimPitch` and is covered by the pad tape test.
4. **Firefox and iOS get no rumble**, and iOS is not a target.
5. **Glyph legality** is not a technical question and no source cleared platform button symbols, so none ships (ruling Q3).
6. **Skills 1 to 4** (ruling Q1): the owner's example did not match how the game plays; keys show only for actions that exist.

## 12. Summary and rulings

### 12.1 Summary

| Area | Decision | Phase | Proposed rule IDs |
|---|---|---|---|
| Detection | one app-lifetime `InputDevices`, polled once per frame; last input wins with a stick, pixel and lockout threshold; standard-mapping pads only; one active pad | P1 | R-33.1, R-33.2 |
| Mapping | pad writes the same `held`/`pending`/yaw state as the keyboard, merged each frame; sticks with radial deadzone and curve; right stick is the camera and aim; triggers carry the ultimate, bumpers the dash | P1 | R-33.3 to R-33.7 |
| Aim assist | none now; the §3.2 measurement is in P1's gate; P3 builds the rule-bound assist only if the pad's fires per minute are more than 5% below the mouse's (measured: 6.4%, so P3 builds it) | P1 measure, P3 conditional | R-33.15 |
| Prompts | one `InputPrompt`, bindings as data, three self-made glyph families (letters, swapped letters, plain; no shapes), auto by vendor id with override | P1 | R-33.9, R-33.11 |
| Menus | `ui/nav`, intents from the pad, geometry focus, registered actions for level-up, tabs and the skill tree, swallow-until-release | P2 | R-33.8, R-33.10 |
| Settings | Controller group, remap with conflict swap and a reset chord, nine additive `SettingsDoc` fields (plus `padAimAssist` only if assist is built), **no version bump** | P3 | R-33.12 to R-33.14 |
| Haptics | `dual-rumble` only (Chrome, Safari macOS); six cues, one at a time, 500 ms cap | P4 | R-33.12 |
| Browser limits | pad hidden until first press; id format varies; secure-context and several quirks unverified; iOS not a target | all | none |
| Accessibility | full remap, d-pad move, swap sticks, no required holds, reset chord, glyph names for screen readers | P3 | R-33.14 |
| Testing | `FakePadSource` headless, stubbed `getGamepads` in Playwright, pad tape and equivalence tests, hardware matrix | all | none |

**Proposed section 33 (`Gamepad and input method`), by rule ID:** R-33.1 method switching thresholds; R-33.2 disconnect and pause policy; R-33.3 stick shaping; R-33.4 look rate and sensitivity; R-33.5 trigger hysteresis; R-33.6 default layout; R-33.7 device merge; R-33.8 swallow until release; R-33.9 families and vendor ids; R-33.10 menu intents; R-33.11 prompts come from one component; R-33.12 vibration and cue caps; R-33.13 remap, conflicts and the never-unleavable rule; R-33.14 no required holds; R-33.15 the aim-assist trigger gap. New constants: `PAD_SWITCH_STICK`, `PAD_SWITCH_MOUSE_PX`, `PAD_SWITCH_WINDOW_FRAMES`, `PAD_SWITCH_LOCKOUT_FRAMES`, `PAD_STICK_OUTER`, `PAD_DEADZONE_DEFAULT`, `PAD_DEADZONE_RANGE`, `PAD_CURVE_CHOICES`, `PAD_LOOK_RATE_RAD_S`, `PAD_PITCH_RATE_RATIO`, `PAD_LOOK_SENS_RANGE`, `PAD_TRIGGER_PRESS`, `PAD_TRIGGER_RELEASE`, `PAD_VENDOR_SONY`, `PAD_VENDOR_MICROSOFT`, `PAD_VENDOR_NINTENDO`, `PAD_GLYPH_FAMILIES`, `PAD_GLYPH_STYLE_DEFAULT`, `PAD_NAV_STICK_PRESS`, `PAD_NAV_STICK_RELEASE`, `PAD_NAV_REPEAT_DELAY_FRAMES`, `PAD_NAV_REPEAT_FRAMES`, `PAD_VIBRATION_CHOICES`, `PAD_VIBRATION_DEFAULT`, `PAD_REMAP_CAPTURE_FRAMES`, `PAD_RESET_HOLD_FRAMES`, `PAD_RUMBLE_MAX_MS`, `PAD_RUMBLE_MIN_GAP_FRAMES`, `PAD_ASSIST_TRIGGER_GAP_PCT`, and the cue table.

### 12.2 Decisions (owner-delegated rulings, 2026-11-20, recorded as D-555)

The owner delegated these to the coordinator, who ruled as below. They were questions Q1 to Q8 in the proposal.

| # | Ruling | Effect on this document |
|---|---|---|
| Q1 | **Option (a).** Keys show only for actions that exist: the ultimate, dash, jump, pause and the level-up picks. Slots 1 to 4 show no key, because they fire automatically and a key would be a fake control (`AGENTS.md` §5). Manual casting is out of this design; if wanted, it gets a separate design later. | §0 finding 1, §4.2 |
| Q2 | **Agreed**, with the change from Q3: Nintendo-vendor pads get `swapped`; Microsoft-vendor and unknown standard pads get `letters`. | §4.4 |
| Q3 | **Option (A):** self-made SVG glyphs through `tools/glyphs/build-glyphs.mjs`. **No `shapes` family.** Sony-vendor pads default to `plain`, a diamond of four dots with the active position filled; `letters` stays selectable in the override. Reason: the four face-button symbols are associated with a platform holder, no source cleared their use, and a CC0 pack omits them for that reason. | §4.1 to §4.4, §6, `PAD_GLYPH_FAMILIES` |
| Q4 | **No aim assist now.** P1's gate includes the §3.2 measurement. If the pad's share of `directional` casts that find no target is more than 5 percentage points worse than the mouse's on the same seeds, P3 builds the §3.3 assist, strength defaulting to Off. (Re-stated by a later ruling in fires per minute: see §3.2 and the D-555 update.) | §3.2, R-33.15, §11 |
| Q5 | **Yes.** Keyboard rebinding is in the same remap flow and table, in P3, and reverses `08` §12.4's "out of MVP" when P3 lands. | §6 |
| Q6 | **Vibration defaults to On at Normal**; the control is shown disabled where the browser lacks `dual-rumble`. | §6.2, §7.1 |
| Q7 | **No one-handed auto-turn camera now.** | §9 |
| Q8 | **Approved:** the scope (gamepad leaves charter §5 when P1 lands), the four phases, the `sampleFrame(frameDeltaS)` interface change, and section 33 as provisional until its numbers are tuned. **Condition: the owner runs the §8.5 hardware matrix on real pads before P1 is called done.** | §11 P1 gate |

**Still open, and not blocking P1:** the legal reading of platform button symbols (none ship, so it does not block anything); the tuned values of every `PAD_*` constant (feel harness, before the rulebook ratifies section 33); the hardware results of §8.5.
