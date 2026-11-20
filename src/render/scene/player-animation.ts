/**
 * `render/scene/player-animation` — the player model's animation state machine (`R-27.9` to
 * `R-27.14`, `23` §8, §10). L4, presentation only, headless: no three.js, no clock, no randomness.
 *
 * {@link createPlayerAnimator} turns the interpolated pose of each frame (position, facing,
 * grounded) and the cues of a frame (a hit, a skill, a death) into the numbers the model plays:
 * one weight and one clip time per slot, and the yaw of the hips and spine (orientation warping).
 * Every number is a rule value, cited by ID where it is declared.
 *
 * **Slots.** A base clip is played as two slots, a `lower` one over every bone but the upper
 * body and an `upper` one over the upper-body bones; an action or hit clip is one `upper` slot.
 * The upper slots of the base clips are weighted by what the layers leave uncovered, so a layer
 * at weight 1 replaces the base on the upper body and a layer at 0 leaves it alone, while the
 * legs never leave the base (`R-3.13`: casting never stops movement).
 */

// -- clips and slots ----------------------------------------------------------------------------

/** The clips that make up the base pose, in slot order (`R-27.9`). */
export const BASE_CLIPS = [
  "idle",
  "walk",
  "move",
  "sprint",
  "jump_start",
  "jump_loop",
  "jump_land",
  "roll",
  "death",
] as const;
/** The clips played over the upper body, in slot order (`R-27.14`). */
export const LAYER_CLIPS = ["attack", "cast", "hit"] as const;
export type BaseClip = (typeof BASE_CLIPS)[number];
export type LayerClip = (typeof LAYER_CLIPS)[number];

/** Every clip a player model must carry (`R-27.9`). */
export const PLAYER_CLIPS: readonly string[] = [...BASE_CLIPS, ...LAYER_CLIPS];

/** The bones the layers play on; every other bone is the base clip's alone (`R-27.14`). */
export const UPPER_BODY_BONES: readonly string[] = [
  "spine_01",
  "spine_02",
  "spine_03",
  "neck_01",
  "head",
  "clavicle_l",
  "clavicle_r",
  "arm_l",
  "arm_r",
  "lowerarm_l",
  "lowerarm_r",
  "hand_l",
  "hand_r",
  ...["l", "r"].flatMap((side) =>
    ["index", "middle", "ring", "pinky", "thumb"].flatMap((finger) =>
      [1, 2, 3].map((joint) => `${finger}_0${joint}_${side}`),
    ),
  ),
];

/** Slots: `lower` and `upper` per base clip, then one per layer clip. */
export const SLOT_COUNT = BASE_CLIPS.length * 2 + LAYER_CLIPS.length;
const LAYER_BASE = BASE_CLIPS.length * 2;
const lowerSlot = (base: number): number => base * 2;
const upperSlot = (base: number): number => base * 2 + 1;
const layerSlot = (layer: number): number => LAYER_BASE + layer;

/** The clip a slot plays, and which bones: the lower body, the upper body, or (a layer) the upper body. */
export function slotClip(slot: number): string {
  return slot >= LAYER_BASE ? LAYER_CLIPS[slot - LAYER_BASE]! : BASE_CLIPS[slot >> 1]!;
}
/** Whether the slot plays the upper-body bones (the rest play the others). */
export function slotIsUpper(slot: number): boolean {
  return slot >= LAYER_BASE || (slot & 1) === 1;
}

// -- rule values (`R-27.15`) --------------------------------------------------------------------

/** `R-27.10`: the class models' stance feet move this much faster against the hips than the library's (body proportions). */
export const ANIM_STRIDE_SCALE = 1.06;
/** `R-27.10`: metres one walk cycle covers, measured from the library's root-motion clip. */
export const ANIM_WALK_CYCLE_M = 1.3;
/** `R-27.10`: metres one jog cycle covers. */
export const ANIM_JOG_CYCLE_M = 5.0;
/** `R-27.10`: metres one sprint cycle covers. */
export const ANIM_SPRINT_CYCLE_M = 5.5;
/** `R-27.10`: the cycle fraction at which the walk's left foot is furthest forward. */
export const ANIM_WALK_PHASE = 0;
/** `R-27.10`: the same for the jog (frame 27 of 28). */
export const ANIM_JOG_PHASE = 27 / 28;
/** `R-27.10`: the same for the sprint (frame 17 of 20). */
export const ANIM_SPRINT_PHASE = 17 / 20;

/** `R-27.11`: below this smoothed speed the model idles, m/s. */
export const ANIM_IDLE_BELOW_MPS = 0.3;
/** `R-27.11`: above this the idle is fully replaced by the walk, m/s. */
export const ANIM_WALK_ABOVE_MPS = 0.9;
/** `R-27.11`: the walk starts giving way to the jog at this speed, m/s. */
export const ANIM_WALK_JOG_LO_MPS = 1.6;
/** `R-27.11`: and is gone at this one, m/s. */
export const ANIM_WALK_JOG_HI_MPS = 3.4;
/** `R-27.11`: the jog starts giving way to the sprint at this speed, m/s. */
export const ANIM_JOG_SPRINT_LO_MPS = 6.6;
/** `R-27.11`: and is gone at this one, m/s. */
export const ANIM_JOG_SPRINT_HI_MPS = 7.6;
/** `R-27.11`: smoothing of the measured ground speed, per second. */
export const ANIM_SPEED_SMOOTH_PER_S = 12;
/** `R-27.11`: a step longer than this in one frame is a teleport, not a walk, metres. */
export const ANIM_TELEPORT_STEP_M = 3;

/** `R-27.12`: the most the hips turn from the facing, degrees. */
export const ANIM_WARP_MAX_DEG = 85;
/** `R-27.12`: a heading further than this from the facing plays the gait backwards, degrees. */
export const ANIM_WARP_BACKWARD_ENTER_DEG = 115;
/** `R-27.12`: and plays it forwards again inside this angle, degrees. */
export const ANIM_WARP_BACKWARD_EXIT_DEG = 100;
/** `R-27.12`: smoothing of the hip yaw, per second. */
export const ANIM_WARP_SMOOTH_PER_S = 10;
/** `R-27.12`: smoothing of the heading's velocity, per second. */
export const ANIM_HEADING_SMOOTH_PER_S = 14;
/** `R-27.12`: each spine bone's share of the counter-rotation, `spine_01` to `spine_03`; they sum to 1. */
export const ANIM_WARP_SPINE_SHARE: readonly number[] = [0.3, 0.35, 0.35];

/** `R-27.13`: seconds the base cross-fades while each state is current. */
export const ANIM_FADE_S = {
  ground: 0.15,
  jump_start: 0.06,
  jump_loop: 0.15,
  jump_land: 0.06,
  roll: 0.05,
  death: 0.12,
} as const;
/** `R-27.13`: the player must be ungrounded this long before the model leaves the ground, seconds. */
export const ANIM_AIR_ENTER_S = 0.05;
/** `R-27.13`: an ungrounded rise faster than this starts with the jump clip, m/s. */
export const ANIM_JUMP_RISE_MPS = 2;
/** `R-27.13`: smoothing of the vertical speed, per second. */
export const ANIM_VY_SMOOTH_PER_S = 25;
/** `R-27.13`: how long the jump-start clip plays before the loop takes over, seconds. */
export const ANIM_JUMP_START_S = 0.5;
/** `R-27.13`: the shortest time in the air that ends with the landing clip, seconds. */
export const ANIM_LAND_MIN_AIR_S = 0.2;
/** `R-27.13`: how long the landing state lasts, seconds. */
export const ANIM_LAND_HOLD_S = 0.3;
/** `R-27.13`: the landing clip's weight while the player runs on; it is 1 standing still. */
export const ANIM_LAND_MOVING_WEIGHT = 0.35;
/** `R-27.13`: a step faster than this is a dash or a leap (`R-3.8`, `R-21.4`), m/s. */
export const ANIM_ROLL_DETECT_MPS = 16;
/**
 * `R-27.13`: whether a frame step of `flatStepM` metres over `dtSeconds` is a dash — the one
 * detection the roll state and the dash cue (`R-28.10`) share. A teleport-sized step is the
 * caller's to zero first.
 */
export function isDashStep(flatStepM: number, dtSeconds: number): boolean {
  return dtSeconds > 0 && flatStepM / dtSeconds > ANIM_ROLL_DETECT_MPS;
}
/** `R-27.13`: the roll window plays in this long, seconds. */
export const ANIM_ROLL_PLAY_S = 0.3;

/** `R-27.14`: the longest an action clip occupies the layer; a longer clip plays faster, seconds. */
export const ANIM_ACTION_MAX_S = 0.7;
/** `R-27.14`: an action layer's fade-in, seconds. */
export const ANIM_ACTION_FADE_IN_S = 0.06;
/** `R-27.14`: and fade-out, seconds. */
export const ANIM_ACTION_FADE_OUT_S = 0.15;
/** `R-27.14`: the hit layer's fade-in, seconds. */
export const ANIM_HIT_FADE_IN_S = 0.04;
/** `R-27.14`: and fade-out, seconds. */
export const ANIM_HIT_FADE_OUT_S = 0.12;

/** `R-27.20`: the model keeps facing a cast's direction this long after its clip ends, seconds. */
export const ANIM_FACE_CAST_HOLD_S = 0.4;
/** `R-27.20`: smoothing of the model's facing toward its target yaw, per second. */
export const ANIM_FACE_TURN_PER_S = 20;

// -- the machine --------------------------------------------------------------------------------

/** The base states (`R-27.13`). */
export type PlayerState = "ground" | "jump_start" | "jump_loop" | "jump_land" | "roll" | "death";

/** One frame's pose of the player. */
export interface PlayerFrame {
  x: number;
  y: number;
  z: number;
  /** The aim yaw (`R-14.7`), radians about `+Y`: forward is `(sin, cos)` in `(x, z)`. */
  rotY: number;
  grounded: boolean;
}

/** Which action clip a cue plays (`R-27.14`). */
export type ActionKind = "attack" | "cast";

export interface PlayerAnimator {
  readonly state: PlayerState;
  /** Weight per slot, summing to 1 on every bone. */
  readonly weights: Float64Array;
  /** Clip time in seconds per slot. */
  readonly times: Float64Array;
  /** The model's facing, radians about `+Y` (`R-27.20`). */
  readonly facingYaw: number;
  /** Yaw of the hips from the facing, radians (`R-27.12`). */
  readonly pelvisYaw: number;
  /** Yaw to add to `spine_01` to `spine_03` so the chest keeps the facing, radians. */
  readonly spineYaw: Float64Array;
  /** The gait plays backwards (`R-27.12`). */
  readonly backward: boolean;
  /** The smoothed ground speed, m/s. */
  readonly speed: number;
  /** The gait phase, `[0, 1)`. */
  readonly phase: number;
  /**
   * Advance by `dtSeconds`. `spanSeconds` is the time the position step covers, when longer than
   * the frame: after held frames (R-28.8) the step spans them too, so the speed is measured over
   * that span and the animation clocks still advance by `dtSeconds` alone.
   */
  step(frame: Readonly<PlayerFrame>, dtSeconds: number, spanSeconds?: number): void;
  cueHit(): void;
  /** Play an action clip; the model faces `yaw` while it plays and for a hold after (`R-27.20`). */
  cueAction(kind: ActionKind, yaw?: number): void;
  cueDeath(): void;
  /** Forget everything: the next step is the first. */
  reset(): void;
}

const EPS_S = 1e-3;
const TWO_PI = Math.PI * 2;
const DEG = Math.PI / 180;

const smoothstep = (lo: number, hi: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};
const wrapPi = (a: number): number => a - TWO_PI * Math.round(a / TWO_PI);
const frac = (v: number): number => v - Math.floor(v);
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** The slot of each base clip, by name. */
const BASE = {
  idle: 0,
  walk: 1,
  move: 2,
  sprint: 3,
  jump_start: 4,
  jump_loop: 5,
  jump_land: 6,
  roll: 7,
  death: 8,
} as const satisfies Record<BaseClip, number>;

/**
 * `clipSeconds` maps each clip of {@link PLAYER_CLIPS} to its length in seconds (the file's;
 * `R-27.9` makes it a whole number of 30 fps frames).
 */
export function createPlayerAnimator(clipSeconds: ReadonlyMap<string, number>): PlayerAnimator {
  const dur = (clip: string): number => clipSeconds.get(clip) ?? 1;
  const baseDur = BASE_CLIPS.map(dur);
  const layerDur = LAYER_CLIPS.map(dur);
  const attackI = LAYER_CLIPS.indexOf("attack");
  const castI = LAYER_CLIPS.indexOf("cast");
  const hitI = LAYER_CLIPS.indexOf("hit");

  const weights = new Float64Array(SLOT_COUNT);
  const times = new Float64Array(SLOT_COUNT);
  const spineYaw = new Float64Array(ANIM_WARP_SPINE_SHARE.length);
  const base = new Float64Array(BASE_CLIPS.length); // the smoothed base weights
  const target = new Float64Array(BASE_CLIPS.length);
  const clipT = new Float64Array(BASE_CLIPS.length); // seconds since each clip's state was entered
  const layerW = new Float64Array(LAYER_CLIPS.length);
  const layerT = new Float64Array(LAYER_CLIPS.length); // seconds since each layer clip was cued
  const layerLive = new Uint8Array(LAYER_CLIPS.length);

  let state: PlayerState = "ground";
  let stateT = 0;
  let seen = false;
  let lastX = 0;
  let lastY = 0;
  let lastZ = 0;
  let speed = 0;
  let vx = 0;
  let vz = 0;
  let vy = 0;
  let phase = 0;
  let idleT = 0;
  let loopT = 0;
  let backward = false;
  let pelvisYaw = 0;
  let facing = 0;
  let castYaw = 0;
  let castFaceLeft = 0;
  let ungroundedFor = 0;
  let airT = 0;
  let dead = false;

  function reset(): void {
    state = "ground";
    stateT = 0;
    seen = false;
    speed = vx = vz = vy = 0;
    phase = idleT = loopT = 0;
    backward = false;
    pelvisYaw = 0;
    facing = castYaw = castFaceLeft = 0;
    ungroundedFor = airT = 0;
    dead = false;
    base.fill(0);
    base[BASE.idle] = 1;
    weights.fill(0);
    weights[lowerSlot(BASE.idle)] = 1;
    weights[upperSlot(BASE.idle)] = 1;
    times.fill(0);
    clipT.fill(0);
    layerW.fill(0);
    layerT.fill(0);
    layerLive.fill(0);
    spineYaw.fill(0);
  }
  reset();

  function enter(next: PlayerState): void {
    state = next;
    stateT = 0;
    if (next === "jump_start") clipT[BASE.jump_start] = 0;
    else if (next === "jump_land") clipT[BASE.jump_land] = 0;
    else if (next === "roll") clipT[BASE.roll] = 0;
  }

  /** The state after a frame in which nothing forces one (`R-27.13`). */
  function advance(grounded: boolean, dashing: boolean): void {
    if (dead) {
      if (state !== "death") enter("death");
      return;
    }
    if (dashing && state !== "roll") {
      enter("roll");
      return;
    }
    switch (state) {
      case "roll":
        if (!dashing && stateT >= ANIM_ROLL_PLAY_S) enter(grounded ? "ground" : "jump_loop");
        return;
      case "ground":
        if (ungroundedFor >= ANIM_AIR_ENTER_S) {
          airT = 0;
          enter(vy > ANIM_JUMP_RISE_MPS ? "jump_start" : "jump_loop");
        }
        return;
      case "jump_start":
      case "jump_loop":
        if (grounded) enter(airT >= ANIM_LAND_MIN_AIR_S ? "jump_land" : "ground");
        else if (state === "jump_start" && stateT >= ANIM_JUMP_START_S) enter("jump_loop");
        return;
      case "jump_land":
        if (ungroundedFor >= ANIM_AIR_ENTER_S) {
          airT = 0;
          enter("jump_loop");
        } else if (stateT >= ANIM_LAND_HOLD_S) enter("ground");
        return;
      case "death":
        return;
    }
  }

  /** Add `scale` of the gait blend to the targets. */
  function addLoco(
    scale: number,
    moveFrac: number,
    walkW: number,
    jogW: number,
    sprintW: number,
  ): void {
    target[BASE.idle] = target[BASE.idle]! + (1 - moveFrac) * scale;
    target[BASE.walk] = target[BASE.walk]! + walkW * scale;
    target[BASE.move] = target[BASE.move]! + jogW * scale;
    target[BASE.sprint] = target[BASE.sprint]! + sprintW * scale;
  }

  /** The base weights the current state asks for. */
  function aim(moveFrac: number, walkW: number, jogW: number, sprintW: number): void {
    target.fill(0);
    switch (state) {
      case "ground":
        addLoco(1, moveFrac, walkW, jogW, sprintW);
        break;
      case "jump_start":
        target[BASE.jump_start] = 1;
        break;
      case "jump_loop":
        target[BASE.jump_loop] = 1;
        break;
      case "jump_land": {
        const land = 1 - moveFrac * (1 - ANIM_LAND_MOVING_WEIGHT);
        target[BASE.jump_land] = land;
        addLoco(1 - land, moveFrac, walkW, jogW, sprintW);
        break;
      }
      case "roll":
        target[BASE.roll] = 1;
        break;
      case "death":
        target[BASE.death] = 1;
        break;
    }
  }

  /** One clip's time into both of its slots. */
  function setBase(b: number, t: number): void {
    times[lowerSlot(b)] = t;
    times[upperSlot(b)] = t;
  }

  /** A one-shot clip's time: seconds since entry times `scale`, held on the last frame. */
  function oneShot(b: number, scale: number): number {
    return Math.min(clipT[b]! * scale, baseDur[b]! - EPS_S);
  }

  /** Move `w` toward `goal` by at most `dt / fade`. */
  const approach = (w: number, goal: number, dt: number, fade: number): number =>
    w + clamp(goal - w, -dt / fade, dt / fade);

  function layer(i: number, dt: number, fadeIn: number, fadeOut: number, rate: number): void {
    layerT[i]! += dt;
    const total = layerDur[i]! / rate;
    const live = layerLive[i] === 1 && !dead && layerT[i]! < total;
    if (!live) layerLive[i] = 0;
    const goal = live && layerT[i]! < total - fadeOut ? 1 : 0;
    layerW[i] = approach(layerW[i]!, goal, dt, goal === 1 ? fadeIn : fadeOut);
  }

  function step(f: Readonly<PlayerFrame>, dt: number, spanSeconds = dt): void {
    if (!(dt > 0)) return;
    const span = spanSeconds > dt ? spanSeconds : dt;
    let stepX = f.x - lastX;
    let stepZ = f.z - lastZ;
    let stepY = f.y - lastY;
    const flat = Math.sqrt(stepX * stepX + stepZ * stepZ);
    const teleport = !seen || flat > ANIM_TELEPORT_STEP_M;
    if (teleport) stepX = stepZ = stepY = 0;
    if (!seen) facing = f.rotY;
    seen = true;
    lastX = f.x;
    lastY = f.y;
    lastZ = f.z;
    const rawSpeed = teleport ? 0 : flat / span;
    const dashing = isDashStep(teleport ? 0 : flat, span);

    vy += (stepY / span - vy) * Math.min(1, dt * ANIM_VY_SMOOTH_PER_S);
    if (!dashing) {
      speed += (rawSpeed - speed) * Math.min(1, dt * ANIM_SPEED_SMOOTH_PER_S);
      vx += (stepX / span - vx) * Math.min(1, dt * ANIM_HEADING_SMOOTH_PER_S);
      vz += (stepZ / span - vz) * Math.min(1, dt * ANIM_HEADING_SMOOTH_PER_S);
    }

    // The state (`R-27.13`).
    ungroundedFor = f.grounded ? 0 : ungroundedFor + dt;
    stateT += dt;
    if (state === "jump_start" || state === "jump_loop") airT += dt;
    advance(f.grounded, dashing);

    // The gait: blend and phase (`R-27.11`).
    const moveFrac = smoothstep(ANIM_IDLE_BELOW_MPS, ANIM_WALK_ABOVE_MPS, speed);
    const toJog = smoothstep(ANIM_WALK_JOG_LO_MPS, ANIM_WALK_JOG_HI_MPS, speed);
    const toSprint = smoothstep(ANIM_JOG_SPRINT_LO_MPS, ANIM_JOG_SPRINT_HI_MPS, speed);
    const walkW = moveFrac * (1 - toJog);
    const jogW = moveFrac * toJog * (1 - toSprint);
    const sprintW = moveFrac * toJog * toSprint;
    aim(moveFrac, walkW, jogW, sprintW);

    const fade = ANIM_FADE_S[state];
    let sum = 0;
    for (let i = 0; i < base.length; i += 1) {
      base[i] = approach(base[i]!, target[i]!, dt, fade);
      sum += base[i]!;
    }
    if (sum > 1e-6) for (let i = 0; i < base.length; i += 1) base[i] = base[i]! / sum;

    const locoSum = base[BASE.walk]! + base[BASE.move]! + base[BASE.sprint]!;
    const cycleM =
      ANIM_STRIDE_SCALE *
      (locoSum > 1e-3
        ? (base[BASE.walk]! * ANIM_WALK_CYCLE_M +
            base[BASE.move]! * ANIM_JOG_CYCLE_M +
            base[BASE.sprint]! * ANIM_SPRINT_CYCLE_M) /
          locoSum
        : ANIM_JOG_CYCLE_M);

    // The facing (`R-27.20`): a dash or leap's travel, else a cast's direction while it lasts,
    // else the heading, else held.
    const headingSpeed = Math.sqrt(vx * vx + vz * vz);
    const moving = headingSpeed > ANIM_IDLE_BELOW_MPS * 2;
    castFaceLeft = Math.max(0, castFaceLeft - dt);
    if (!dead) {
      const faceGoal = dashing
        ? Math.atan2(stepX, stepZ)
        : castFaceLeft > 0
          ? castYaw
          : moving
            ? Math.atan2(vx, vz)
            : facing;
      facing = wrapPi(facing + wrapPi(faceGoal - facing) * Math.min(1, dt * ANIM_FACE_TURN_PER_S));
    }

    // Orientation warping (`R-27.12`): the heading against the facing.
    let targetYaw = 0;
    if (state === "ground" && moving) {
      const rel = wrapPi(Math.atan2(vx, vz) - facing);
      const abs = Math.abs(rel);
      if (abs > ANIM_WARP_BACKWARD_ENTER_DEG * DEG) backward = true;
      else if (abs < ANIM_WARP_BACKWARD_EXIT_DEG * DEG) backward = false;
      const aimYaw = backward ? wrapPi(rel - Math.sign(rel || 1) * Math.PI) : rel;
      targetYaw = clamp(aimYaw, -ANIM_WARP_MAX_DEG * DEG, ANIM_WARP_MAX_DEG * DEG);
    } else if (state !== "ground") {
      backward = false;
    }
    pelvisYaw += (targetYaw - pelvisYaw) * Math.min(1, dt * ANIM_WARP_SMOOTH_PER_S);
    for (let i = 0; i < spineYaw.length; i += 1)
      spineYaw[i] = -pelvisYaw * ANIM_WARP_SPINE_SHARE[i]!;

    phase = frac(phase + (backward ? -1 : 1) * (speed / cycleM) * dt);
    idleT += dt;
    loopT += dt;
    for (let i = 0; i < clipT.length; i += 1) clipT[i]! += dt;
    const rollRate = baseDur[BASE.roll]! / ANIM_ROLL_PLAY_S;

    // The layers (`R-27.14`).
    layer(attackI, dt, ANIM_ACTION_FADE_IN_S, ANIM_ACTION_FADE_OUT_S, actionRate(attackI));
    layer(castI, dt, ANIM_ACTION_FADE_IN_S, ANIM_ACTION_FADE_OUT_S, actionRate(castI));
    layer(hitI, dt, ANIM_HIT_FADE_IN_S, ANIM_HIT_FADE_OUT_S, 1);
    const hit = layerW[hitI]!;
    let attack = layerW[attackI]! * (1 - hit);
    let cast = layerW[castI]! * (1 - hit);
    let hitW = hit;
    const cover = hitW + attack + cast;
    if (cover > 1) {
      hitW /= cover;
      attack /= cover;
      cast /= cover;
    }
    const uncovered = 1 - Math.min(1, cover);

    // Slots.
    for (let b = 0; b < BASE_CLIPS.length; b += 1) {
      weights[lowerSlot(b)] = base[b]!;
      weights[upperSlot(b)] = base[b]! * uncovered;
    }
    weights[layerSlot(attackI)] = attack;
    weights[layerSlot(castI)] = cast;
    weights[layerSlot(hitI)] = hitW;

    const walkT = frac(phase + ANIM_WALK_PHASE) * baseDur[BASE.walk]!;
    const jogT = frac(phase + ANIM_JOG_PHASE) * baseDur[BASE.move]!;
    const sprintT = frac(phase + ANIM_SPRINT_PHASE) * baseDur[BASE.sprint]!;
    setBase(BASE.idle, idleT % baseDur[BASE.idle]!);
    setBase(BASE.walk, walkT);
    setBase(BASE.move, jogT);
    setBase(BASE.sprint, sprintT);
    setBase(BASE.jump_start, oneShot(BASE.jump_start, 1));
    setBase(BASE.jump_loop, loopT % baseDur[BASE.jump_loop]!);
    setBase(BASE.jump_land, oneShot(BASE.jump_land, 1));
    setBase(BASE.roll, oneShot(BASE.roll, rollRate));
    setBase(BASE.death, oneShot(BASE.death, 1));
    for (let j = 0; j < LAYER_CLIPS.length; j += 1) {
      const rate = j === hitI ? 1 : actionRate(j);
      times[layerSlot(j)] = Math.min(layerT[j]! * rate, layerDur[j]! - EPS_S);
    }
  }

  /** `R-27.14`: a clip longer than the layer's limit plays faster to fit. */
  function actionRate(i: number): number {
    return Math.max(1, layerDur[i]! / ANIM_ACTION_MAX_S);
  }

  return {
    get state(): PlayerState {
      return state;
    },
    weights,
    times,
    get facingYaw(): number {
      return facing;
    },
    get pelvisYaw(): number {
      return pelvisYaw;
    },
    spineYaw,
    get backward(): boolean {
      return backward;
    },
    get speed(): number {
      return speed;
    },
    get phase(): number {
      return phase;
    },
    step,
    cueHit(): void {
      if (dead) return;
      layerT[hitI] = 0;
      layerLive[hitI] = 1;
    },
    cueAction(kind: ActionKind, yaw?: number): void {
      if (dead) return;
      const on = kind === "attack" ? attackI : castI;
      const off = kind === "attack" ? castI : attackI;
      layerT[on] = 0;
      layerLive[on] = 1;
      layerLive[off] = 0;
      if (yaw !== undefined && Number.isFinite(yaw)) {
        castYaw = yaw;
        castFaceLeft = layerDur[on]! / actionRate(on) + ANIM_FACE_CAST_HOLD_S;
      }
    },
    cueDeath(): void {
      dead = true;
      clipT[BASE.death] = 0;
      layerLive.fill(0);
    },
    reset,
  };
}
