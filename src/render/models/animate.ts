/**
 * `render/models/animate` — the procedural animation driver (`09` §10.10). L4, headless:
 * typed arrays and arithmetic only.
 *
 * Render only. The driver reads the interpolated pose the snapshot bridge hands it and the
 * render clock, and writes the instance matrix and the instance colour of one row. It reads
 * no sim state, writes none, and draws no random number: a row's phase comes from a hash of
 * its entity slot.
 *
 * Per-entity state (the last drawn position, walk phase, smoothed speed, flash end, recoil end, pop
 * start) lives in typed arrays allocated once, indexed by the entity's slot index masked to
 * {@link ANIM_SLOTS}. {@link Animator.apply} allocates nothing.
 */

import {
  PRES_BOB_AMP_FRAC,
  PRES_HIT_FLASH_S,
  PRES_HIT_PUNCH_FRAC,
  PRES_LEAN_MAX_DEG,
  PRES_SPAWN_POP_S,
  PRES_WADDLE_MAX_DEG,
  PRES_WALK_SQUASH_FRAC,
  RECOIL_S,
} from "./presentation";
import { hash01 } from "@/core/math";
import { ENEMY_CLIP_INDEX } from "./enemy-models";

export { hash01 };

/** State slots; entity slot indices wrap onto them, which can only blur an effect, never the sim. */
export const ANIM_SLOTS = 4096;

const TWO_PI = Math.PI * 2;
const TWO_POW_32 = 4294967296;
const DEG_TO_RAD = Math.PI / 180;

/**
 * Presentation choices with no rule ID. A hit flash multiplies the instance colour by up to
 * `1 + gain`, which saturates the lit colour toward white; {@link HIT_FLASH_GAIN_TIERS} says
 * which gain each kind of hit discharges with. Speed below
 * {@link WALK_FADE_SPEED_MPS} fades the walk motion out; the measured speed smooths at
 * {@link SPEED_SMOOTH_PER_S}; a step longer than {@link TELEPORT_STEP_M} in one frame is a
 * teleport, not a walk.
 */
const FLASH_GAIN = 3;

/** The kinds of hit a flash can be cued for (`09` §7.1, §7.3). */
export type HitFlashTier = "normal" | "crit" | "self";

/**
 * The gain each hit tier discharges with (`09` §7.1, §7.3). The table is the one place a
 * tier's brightness is set. Every tier reads at the same gain today because no rule ID and no
 * `09` §10.10 row gives a tier a magnitude of its own — the tiers exist so the cue can be
 * shaped where the trigger info arrives, not to invent a number here.
 */
export const HIT_FLASH_GAIN_TIERS: Readonly<Record<HitFlashTier, number>> = {
  normal: FLASH_GAIN,
  crit: FLASH_GAIN,
  self: FLASH_GAIN,
};
/** Presentation choices (no rule ID): how hard a status's flicker swings the colour, and how fast. */
const STATUS_FLICKER = 0.22;
const STATUS_FLICKER_HZ = 14;
const WALK_FADE_SPEED_MPS = 1;
const SPEED_SMOOTH_PER_S = 12;
const TELEPORT_STEP_M = 3;

/** The act code of an attack wind-up in an instance's `acts` row (`R-27.18`); the clip's index in the shader's table. */
const ACT_ATTACK = ENEMY_CLIP_INDEX.attack;

/** What the driver needs of one lane. */
export interface AnimProfile {
  /** Idle bob frequency, Hz. */
  readonly bobHz: number;
  /** Walk squash-and-stretch multiplier. */
  readonly squash: number;
  /** Walk cycles per metre travelled. */
  readonly cyclesPerM: number;
  /** Lean-into-heading multiplier. */
  readonly lean: number;
  /** Side-to-side walk roll multiplier; absent is none. */
  readonly waddle?: number;
  /** Model height, metres: the bob's amplitude scales with it. */
  readonly heightM: number;
  /** Lift of the model above the entity's ground position, metres. */
  readonly liftM: number;
}

/** The animation driver. */
export interface Animator {
  /** The render clock, seconds: the sum of the frame times passed to {@link Animator.begin}. */
  readonly clock: number;
  /** Start a frame of `dtSeconds` real time. */
  begin(dtSeconds: number): void;
  /**
   * Flash the row of `handle` white for `PRES_HIT_FLASH_S` (`09` §7.3 owns the trigger) and start
   * its recoil for `RECOIL_S` (`R-28.5`), a separate and longer timer.
   * `tier` says what kind of hit the cue is for; with no tier the flash reads as a plain
   * hit. The tier's brightness comes from {@link HIT_FLASH_GAIN_TIERS}.
   */
  flash(handle: number, tier?: HitFlashTier): void;
  /**
   * Set the colour multiplier an attacker reaches at the end of its wind-up (`R-30.6`
   * `TELL_TINT_MULT`); the default changes nothing.
   */
  setTellTint(r: number, g: number, b: number): void;
  /**
   * Tell the row of `handle` it is `fraction` of the way through an attack wind-up this frame
   * (`R-30.6`): its colour is multiplied toward the tell tint by `fraction²`. It lasts for the
   * frame of the call only, so a row that stops winding up stops glowing with no clear call.
   */
  tell(handle: number, fraction: number): void;
  /**
   * Set the standing colour multiplier of the row of `handle` (`R-30.7`): `(r, g, b)` at full, with
   * a flicker of `pulse` in `[0, 1]`. It stays until {@link Animator.clearStatusTint} or until a
   * different entity takes the slot.
   */
  setStatusTint(handle: number, r: number, g: number, b: number, pulse: number): void;
  /** Remove the standing colour multiplier of the row of `handle`. */
  clearStatusTint(handle: number): void;
  /**
   * Hold the pose of the row of `handle` (`R-30.7`, a Freeze): its walk and idle phases stop
   * until it is released or a different entity takes the slot.
   */
  setPoseHold(handle: number, held: boolean): void;
  /**
   * Write the animated matrix into `matrices[matrixOffset..+15]` and scale the row's colour
   * in `colors[colorOffset..+2]` by its flash. `lane` indexes the profiles; `(x, y, z, rotY)`
   * is the interpolated ground pose. With `poses` it also writes the joint pose of the row,
   * `(walkPhase, walkAmount, hitFraction, idlePhase)` at `poses[poseOffset..+3]` (`R-27.3`).
   */
  apply(
    matrices: Float32Array,
    matrixOffset: number,
    colors: Float32Array,
    colorOffset: number,
    lane: number,
    handle: number,
    x: number,
    y: number,
    z: number,
    rotY: number,
    poses?: Float32Array,
    poseOffset?: number,
    acts?: Float32Array,
    actOffset?: number,
  ): void;
  /**
   * Hand lane `lane` to a baked model (`R-27.18`): its clips replace the procedural squash, waddle
   * and bob, a walk cycle takes `strideM` metres of travel, and the idle phase turns at `idleHz`
   * so one turn is one idle clip. The row's `acts` (the last two arguments of {@link Animator.apply})
   * then carry the attack wind-up.
   */
  setLaneBaked(lane: number, strideM: number, idleHz: number): void;
  /**
   * Multiply the drawn size of lane `lane` by `scale` (`R-1.18` `enemyRenderScale`); every lane
   * starts at 1. Presentation only.
   */
  setLaneScale(lane: number, scale: number): void;
  /** Forget every entity (a new run). */
  reset(): void;
  /** The state arrays, for an allocation-identity check. */
  readonly buffers: readonly (Float32Array | Float64Array)[];
}

/** Build a driver for the lanes described by `profiles`. */
export function createAnimator(profiles: readonly AnimProfile[]): Animator {
  const lanes = profiles.length;
  const bobHz = new Float32Array(lanes);
  const squash = new Float32Array(lanes);
  const cyclesPerM = new Float32Array(lanes);
  const lean = new Float32Array(lanes);
  const waddle = new Float32Array(lanes);
  const heightM = new Float32Array(lanes);
  const liftM = new Float32Array(lanes);
  for (let i = 0; i < lanes; i += 1) {
    const p = profiles[i]!;
    bobHz[i] = p.bobHz;
    squash[i] = p.squash;
    cyclesPerM[i] = p.cyclesPerM;
    lean[i] = p.lean;
    waddle[i] = p.waddle ?? 0;
    heightM[i] = p.heightM;
    liftM[i] = p.liftM;
  }
  const laneScale = new Float32Array(lanes).fill(1);
  const bobOn = new Float32Array(lanes).fill(1);

  const handleOf = new Float64Array(ANIM_SLOTS);
  const lastX = new Float32Array(ANIM_SLOTS);
  const lastZ = new Float32Array(ANIM_SLOTS);
  const walkPhase = new Float32Array(ANIM_SLOTS);
  const speed = new Float32Array(ANIM_SLOTS);
  const flashUntil = new Float64Array(ANIM_SLOTS);
  const flashGain = new Float32Array(ANIM_SLOTS);
  const recoilUntil = new Float64Array(ANIM_SLOTS);
  // R-30.6, R-30.7: the attacker's tell (this frame only) and the standing status multiplier.
  const tellFrame = new Float64Array(ANIM_SLOTS);
  const tellAmount = new Float32Array(ANIM_SLOTS);
  const tellRaw = new Float32Array(ANIM_SLOTS);
  const tellMul = new Float32Array([1, 1, 1]);
  const statusOn = new Uint8Array(ANIM_SLOTS);
  const statusMul = new Float32Array(ANIM_SLOTS * 3);
  const statusPulse = new Float32Array(ANIM_SLOTS);
  const popStart = new Float64Array(ANIM_SLOTS);
  // R-30.7: the render clock a held pose stopped at; -1 while the pose runs.
  const holdAt = new Float64Array(ANIM_SLOTS).fill(-1);
  const bobPhase = new Float32Array(ANIM_SLOTS);
  const seen = new Uint8Array(ANIM_SLOTS);

  // The render clock and the frame time live in a typed array: a double held in a closure
  // variable is boxed again on every write, which would allocate each frame.
  const time = new Float64Array(3);
  const CLOCK = 0;
  const DT = 1;
  const FRAME = 2;
  const leanMaxRad = PRES_LEAN_MAX_DEG * DEG_TO_RAD;
  const waddleMaxRad = PRES_WADDLE_MAX_DEG * DEG_TO_RAD;

  /** Claim `slot` for `handle`, resetting it when a different entity held it. */
  function claim(slot: number, handle: number, x: number, z: number): void {
    if (seen[slot] === 1 && handleOf[slot] === handle) return;
    seen[slot] = 1;
    handleOf[slot] = handle;
    lastX[slot] = x;
    lastZ[slot] = z;
    // R-28.7: a seeded start, so a wave spawned together does not walk in step.
    walkPhase[slot] = hash01(slot + ANIM_SLOTS) * TWO_PI;
    speed[slot] = 0;
    flashUntil[slot] = 0;
    recoilUntil[slot] = 0;
    flashGain[slot] = 0;
    tellFrame[slot] = -1;
    statusOn[slot] = 0;
    holdAt[slot] = -1;
    popStart[slot] = time[CLOCK]!;
    bobPhase[slot] = hash01(slot) * TWO_PI;
  }

  return {
    get clock(): number {
      return time[CLOCK]!;
    },

    buffers: [
      handleOf,
      lastX,
      lastZ,
      walkPhase,
      speed,
      flashUntil,
      flashGain,
      recoilUntil,
      tellFrame,
      statusPulse,
      popStart,
      bobPhase,
      holdAt,
    ],

    begin(dtSeconds: number): void {
      const step = dtSeconds > 0 && Number.isFinite(dtSeconds) ? dtSeconds : 0;
      time[DT] = step;
      time[CLOCK] = time[CLOCK]! + step;
      time[FRAME] = time[FRAME]! + 1;
    },

    setTellTint(r: number, g: number, b: number): void {
      tellMul[0] = r;
      tellMul[1] = g;
      tellMul[2] = b;
    },

    tell(handle: number, fraction: number): void {
      const slot = (handle % TWO_POW_32) & (ANIM_SLOTS - 1);
      if (seen[slot] !== 1 || handleOf[slot] !== handle) {
        claim(slot, handle, lastX[slot]!, lastZ[slot]!);
      }
      tellFrame[slot] = time[FRAME]!;
      tellAmount[slot] = fraction * fraction;
      tellRaw[slot] = fraction;
    },

    setStatusTint(handle: number, r: number, g: number, b: number, pulse: number): void {
      const slot = (handle % TWO_POW_32) & (ANIM_SLOTS - 1);
      claim(slot, handle, lastX[slot]!, lastZ[slot]!);
      statusOn[slot] = 1;
      statusMul[slot * 3] = r;
      statusMul[slot * 3 + 1] = g;
      statusMul[slot * 3 + 2] = b;
      statusPulse[slot] = pulse;
    },

    clearStatusTint(handle: number): void {
      const slot = (handle % TWO_POW_32) & (ANIM_SLOTS - 1);
      if (seen[slot] === 1 && handleOf[slot] === handle) statusOn[slot] = 0;
    },

    setPoseHold(handle: number, held: boolean): void {
      const slot = (handle % TWO_POW_32) & (ANIM_SLOTS - 1);
      if (held) {
        claim(slot, handle, lastX[slot]!, lastZ[slot]!);
        if (holdAt[slot]! < 0) holdAt[slot] = time[CLOCK]!;
      } else if (seen[slot] === 1 && handleOf[slot] === handle) {
        holdAt[slot] = -1;
      }
    },

    flash(handle: number, tier?: HitFlashTier): void {
      const slot = (handle % TWO_POW_32) & (ANIM_SLOTS - 1);
      // An entity not yet drawn keeps its flash: claim with a placeholder position that
      // `apply` replaces on the entity's first frame without a reset.
      claim(slot, handle, lastX[slot]!, lastZ[slot]!);
      flashGain[slot] = HIT_FLASH_GAIN_TIERS[tier ?? "normal"];
      flashUntil[slot] = time[CLOCK]! + PRES_HIT_FLASH_S;
      recoilUntil[slot] = time[CLOCK]! + RECOIL_S;
    },

    apply(
      matrices: Float32Array,
      matrixOffset: number,
      colors: Float32Array,
      colorOffset: number,
      lane: number,
      handle: number,
      x: number,
      y: number,
      z: number,
      rotY: number,
      poses?: Float32Array,
      poseOffset?: number,
      acts?: Float32Array,
      actOffset?: number,
    ): void {
      const slot = (handle % TWO_POW_32) & (ANIM_SLOTS - 1);
      claim(slot, handle, x, z);

      // Distance walked since the last drawn frame; a jump is a teleport and walks nothing.
      const stepX = x - lastX[slot]!;
      const stepZ = z - lastZ[slot]!;
      let step = Math.sqrt(stepX * stepX + stepZ * stepZ);
      if (step > TELEPORT_STEP_M) step = 0;
      lastX[slot] = x;
      lastZ[slot] = z;

      const held = holdAt[slot]! >= 0;
      if (held) step = 0;
      const dt = time[DT]!;
      if (dt > 0 && !held) {
        const blend = Math.min(1, dt * SPEED_SMOOTH_PER_S);
        speed[slot] = speed[slot]! + (step / dt - speed[slot]!) * blend;
      }
      const walkFade = Math.min(1, speed[slot]! / WALK_FADE_SPEED_MPS);
      walkPhase[slot] = (walkPhase[slot]! + TWO_PI * cyclesPerM[lane]! * step) % TWO_PI;

      // A hit squashes the model over its recoil window and lets it spring back; the eased
      // fraction also drives the joints' hit channel (`R-28.5`, `09` §10.10). The flash keeps
      // its own, shorter timer.
      const clock = time[CLOCK]!;
      const flashLeft = flashUntil[slot]! - clock;
      const recoilLeft = recoilUntil[slot]! - clock;
      const recoilF = recoilLeft > 0 ? Math.min(1, recoilLeft / RECOIL_S) : 0;
      const recoil = recoilF * recoilF * (3 - 2 * recoilF);
      const punch = PRES_HIT_PUNCH_FRAC * recoil;

      const k = PRES_WALK_SQUASH_FRAC * squash[lane]! * walkFade;
      const s = Math.sin(walkPhase[slot]!);
      const scaleY = (1 + k * s) * (1 - punch);
      const scaleXZ = (1 - (k * s) / 2) * (1 + punch / 2);

      const hz = bobHz[lane]!;
      const poseClock = held ? holdAt[slot]! : clock;
      const bob =
        hz > 0 && bobOn[lane]! > 0
          ? PRES_BOB_AMP_FRAC * heightM[lane]! * Math.sin(TWO_PI * hz * poseClock + bobPhase[slot]!)
          : 0;

      // The pop is eased out (`09` §10.10): the growth arrives quickly and the last of it
      // settles, rather than covering equal ground in equal parts of the window. The floor
      // keeps the matrix from being a degenerate zero scale on the first frame.
      const popAge = clock - popStart[slot]!;
      const popLeft = popAge >= PRES_SPAWN_POP_S ? 0 : 1 - popAge / PRES_SPAWN_POP_S;
      const pop = Math.max(0.001, 1 - popLeft * popLeft);

      const tilt = leanMaxRad * lean[lane]! * walkFade;
      // The waddle rolls left then right once per walk cycle, a quarter cycle off the squash.
      const roll = waddleMaxRad * waddle[lane]! * walkFade * Math.cos(walkPhase[slot]!);
      const size = pop * laneScale[lane]!;
      const sx = scaleXZ * size;
      const sy = scaleY * size;
      const sz = scaleXZ * size;

      // M = T · Ry(rotY) · Rx(tilt) · Rz(roll) · S. A positive tilt about local X leans +Z
      // (forward) down; the roll turns about the model's own forward axis.
      const cy = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      const ct = Math.cos(tilt);
      const st = Math.sin(tilt);
      const cr = Math.cos(roll);
      const sr = Math.sin(roll);
      // Columns of Ry · Rx: a0 = (cy, 0, −sinY), a1 = (st·sinY, ct, st·cy).
      const a1x = st * sinY;
      const a1z = st * cy;
      const o = matrixOffset;
      matrices[o] = (cr * cy + sr * a1x) * sx;
      matrices[o + 1] = sr * ct * sx;
      matrices[o + 2] = (-cr * sinY + sr * a1z) * sx;
      matrices[o + 3] = 0;
      matrices[o + 4] = (-sr * cy + cr * a1x) * sy;
      matrices[o + 5] = cr * ct * sy;
      matrices[o + 6] = (sr * sinY + cr * a1z) * sy;
      matrices[o + 7] = 0;
      matrices[o + 8] = ct * sinY * sz;
      matrices[o + 9] = -st * sz;
      matrices[o + 10] = ct * cy * sz;
      matrices[o + 11] = 0;
      matrices[o + 12] = x;
      matrices[o + 13] = y + liftM[lane]! + bob;
      matrices[o + 14] = z;
      matrices[o + 15] = 1;

      if (poses !== undefined) {
        const q = poseOffset ?? 0;
        poses[q] = walkPhase[slot]!;
        poses[q + 1] = walkFade;
        poses[q + 2] = recoil;
        poses[q + 3] = (TWO_PI * hz * poseClock + bobPhase[slot]!) % TWO_PI;
      }

      if (acts !== undefined && tellFrame[slot] === time[FRAME]) {
        // R-27.18: the attack clip is scrubbed by the wind-up fraction, so the strike lands as it fills.
        const a = actOffset ?? 0;
        acts[a] = ACT_ATTACK;
        acts[a + 1] = tellRaw[slot]!;
        acts[a + 2] = 1;
      }

      if (flashLeft > 0) {
        const gain = 1 + flashGain[slot]! * Math.min(1, flashLeft / PRES_HIT_FLASH_S);
        colors[colorOffset] = colors[colorOffset]! * gain;
        colors[colorOffset + 1] = colors[colorOffset + 1]! * gain;
        colors[colorOffset + 2] = colors[colorOffset + 2]! * gain;
      }
      if (statusOn[slot] === 1) {
        const flicker =
          1 +
          statusPulse[slot]! *
            STATUS_FLICKER *
            Math.sin(STATUS_FLICKER_HZ * clock + bobPhase[slot]!);
        colors[colorOffset] = colors[colorOffset]! * statusMul[slot * 3]! * flicker;
        colors[colorOffset + 1] = colors[colorOffset + 1]! * statusMul[slot * 3 + 1]! * flicker;
        colors[colorOffset + 2] = colors[colorOffset + 2]! * statusMul[slot * 3 + 2]! * flicker;
      }
      if (tellFrame[slot] === time[FRAME]) {
        const t = tellAmount[slot]!;
        colors[colorOffset] = colors[colorOffset]! * (1 + t * (tellMul[0]! - 1));
        colors[colorOffset + 1] = colors[colorOffset + 1]! * (1 + t * (tellMul[1]! - 1));
        colors[colorOffset + 2] = colors[colorOffset + 2]! * (1 + t * (tellMul[2]! - 1));
      }
    },

    setLaneScale(lane: number, scale: number): void {
      if (lane >= 0 && lane < lanes) laneScale[lane] = scale;
    },

    setLaneBaked(lane: number, strideM: number, idleHz: number): void {
      if (lane < 0 || lane >= lanes || !(strideM > 0) || !(idleHz > 0)) return;
      cyclesPerM[lane] = 1 / strideM;
      bobHz[lane] = idleHz;
      squash[lane] = 0;
      waddle[lane] = 0;
      bobOn[lane] = 0;
    },

    reset(): void {
      seen.fill(0);
      handleOf.fill(0);
      time.fill(0);
    },
  };
}
