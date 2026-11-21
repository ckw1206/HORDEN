/**
 * `render/shake/shake-controller` — the trauma controller (`R-4.5`, `09` §5.6).
 * L4, headless: it takes numbers and returns numbers, so the whole `R-4.5` budget is
 * provable without a canvas, and camera state never feeds hit detection, targeting or
 * spawning (`R-4.7`).
 *
 * Shake is the list of impulses that are still live. `addImpulse` appends one with age
 * zero; every impulse decays exponentially over `SHAKE_DECAY_S`; at most
 * `SHAKE_IMPULSE_CAP` are live and the oldest is dropped when a new one overflows the
 * ring (`R-4.5`). Each frame the live impulses are summed through sines into one
 * positional offset and one yaw offset, clamped to `SHAKE_MAX_AMPLITUDE_M` and
 * `SHAKE_MAX_YAW_RAD`. {@link ShakeController.apply} adds them to a
 * {@link CameraPose} *after* the rig has written it — to the eye and the yaw, never to
 * the pivot, pitch or distance — so a shake cannot fight the push-in floor or the boss
 * framing lerp (`09` §5.6).
 *
 * The controller knows nothing about events, and nothing about what an impulse is worth:
 * `02` §8.2 states that no shake event exists, so the derivation from the events that
 * shake is a separate seam, and one call — {@link ShakeController.addImpulse} — is the
 * only way any shake request reaches the camera (`09` §5.6). With
 * {@link ShakeController.setEnabled} off (the `reduceMotion` setting, `R-14.11`) an
 * impulse is never stored and `apply` writes exactly nothing.
 *
 * The frame path is `step` and `apply`: two typed arrays, a head index and a count, and
 * the ring arithmetic written out in the loops rather than behind a helper call, because
 * a helper's return value per live impulse is a boxed double the render loop would pay
 * for every frame (`AGENTS.md` §4). Sines of elapsed time are render maths, legal here
 * and nowhere in `sim` (`R-2.12`).
 */

/** `R-4.5` `SHAKE_MAX_AMPLITUDE_M`, metres: the most a shake may move the eye. */
export const SHAKE_MAX_AMPLITUDE_M = 0.35;

/** `R-4.5` `SHAKE_MAX_YAW_RAD`, radians: the most a shake may turn the view. */
export const SHAKE_MAX_YAW_RAD = 0.0175;

/** `R-4.5` `SHAKE_DECAY_S`, seconds: the exponential decay every live impulse runs on. */
export const SHAKE_DECAY_S = 0.35;

/** `R-4.5` `SHAKE_IMPULSE_CAP`: live impulses at once, the oldest dropped past the cap. */
export const SHAKE_IMPULSE_CAP = 8;

/**
 * The part of the camera pose a shake moves: the eye and the yaw. `render/scene`'s
 * `CameraPose` satisfies it; the structural type keeps this module below the scene.
 */
export interface ShakePose {
  eyeX: number;
  eyeY: number;
  eyeZ: number;
  yaw: number;
}

/** The trauma controller: one per run, stepped and applied by the render driver each frame. */
export interface ShakeController {
  /**
   * The summed strength of the live impulses after decay: how much shake the budget is
   * spending right now, in impulse units (`R-4.5`). Zero with nothing live, zero while
   * disabled.
   */
  readonly trauma: number;
  /** How many impulses are live, at most `SHAKE_IMPULSE_CAP`. */
  readonly liveImpulses: number;
  /**
   * Request a shake of `amount` impulse units, additive with the impulses already live
   * (`R-4.5`). An amount of zero or less stores nothing: feedback that shakes less than
   * nothing is not feedback.
   */
  addImpulse(amount: number): void;
  /** Advance every live impulse's age by `dtSeconds` of real frame time (`09` §5.2). */
  step(dtSeconds: number): void;
  /**
   * Add the current offset to `pose` in place: the eye and the yaw only, in the camera's
   * own frame, so the offset rides the yaw the rig chose (`09` §5.6). Writes nothing when
   * nothing is live or the effect is disabled.
   */
  apply(pose: ShakePose): void;
  /** On or off for the whole effect: the `reduceMotion` setting, inverted (`R-14.11`). */
  setEnabled(enabled: boolean): void;
  /**
   * The `shakeIntensity` setting (`R-28.15`): every later impulse is multiplied by it, in `[0, 1]`
   * (a value outside is clamped). Impulses already live keep their strength; zero stores nothing.
   */
  setScale(scale: number): void;
  /** Drop every live impulse (a new run, a phase change). */
  reset(): void;
}

/**
 * The sine rates of the four offsets, radians per second: one base rate scaled by the
 * irrational factors `1`, `√2`, `∛2` and `1/π`. No two rates are commensurate, so the
 * summed offset does not land on the same point twice within an impulse's life — an offset
 * that repeated would read as a wobble, not a jolt. Presentation maths with no rule ID:
 * `09` §5.6 names the shape of the offset and `R-4.5` its budget, neither names a rate.
 */
const OFFSET_RATE_BASE = 23.0;
const OFFSET_RATE_X = OFFSET_RATE_BASE;
const OFFSET_RATE_Y = OFFSET_RATE_BASE * Math.SQRT2;
const OFFSET_RATE_Z = OFFSET_RATE_BASE * Math.cbrt(2);
const OFFSET_RATE_YAW = OFFSET_RATE_BASE / Math.PI;

/**
 * Phase offsets, radians, so the axes and the yaw do not all cross zero on the same frame:
 * a shake that has just started still displaces the camera in every axis.
 */
const OFFSET_PHASE_Y = 1.7;
const OFFSET_PHASE_Z = 3.1;
const OFFSET_PHASE_YAW = 2.4;

export function createShakeController(): ShakeController {
  /**
   * The live impulses, oldest first from `head`: the ring whose size `R-4.5`'s
   * `SHAKE_IMPULSE_CAP` fixes. Ages rise with insertion order, so the expired ones are
   * always the leading run and the newest is at `head + count - 1`.
   */
  const amounts = new Float64Array(SHAKE_IMPULSE_CAP);
  const ages = new Float64Array(SHAKE_IMPULSE_CAP);
  let head = 0;
  let count = 0;
  let enabled = true;
  let scale = 1;

  /** Every live impulse gives up its slot. */
  const clear = (): void => {
    amounts.fill(0);
    ages.fill(0);
    head = 0;
    count = 0;
  };

  return {
    get trauma(): number {
      if (!enabled) return 0;
      let sum = 0;
      for (let i = 0; i < count; i += 1) {
        const s = head + i >= SHAKE_IMPULSE_CAP ? head + i - SHAKE_IMPULSE_CAP : head + i;
        sum += amounts[s]! * Math.exp(-ages[s]! / SHAKE_DECAY_S);
      }
      return sum;
    },
    get liveImpulses(): number {
      return enabled ? count : 0;
    },
    addImpulse(amount: number): void {
      const scaled = amount * scale;
      if (!enabled || !(scaled > 0)) return;
      if (count === SHAKE_IMPULSE_CAP) {
        // The ring is full, so the oldest impulse gives up its slot (`R-4.5`).
        head = head + 1 >= SHAKE_IMPULSE_CAP ? 0 : head + 1;
      } else {
        count += 1;
      }
      const last = head + count - 1;
      const s = last >= SHAKE_IMPULSE_CAP ? last - SHAKE_IMPULSE_CAP : last;
      amounts[s] = scaled;
      ages[s] = 0;
    },
    step(dtSeconds: number): void {
      if (!enabled) return;
      let drop = 0;
      for (let i = 0; i < count; i += 1) {
        const s = head + i >= SHAKE_IMPULSE_CAP ? head + i - SHAKE_IMPULSE_CAP : head + i;
        const age = ages[s]! + dtSeconds;
        ages[s] = age;
        if (age >= SHAKE_DECAY_S) drop += 1;
      }
      for (let i = 0; i < drop; i += 1) {
        amounts[head] = 0;
        ages[head] = 0;
        head = head + 1 >= SHAKE_IMPULSE_CAP ? 0 : head + 1;
      }
      count -= drop;
    },
    apply(pose: ShakePose): void {
      if (!enabled || count === 0) return;
      let x = 0;
      let y = 0;
      let z = 0;
      let yaw = 0;
      for (let i = 0; i < count; i += 1) {
        const s = head + i >= SHAKE_IMPULSE_CAP ? head + i - SHAKE_IMPULSE_CAP : head + i;
        const age = ages[s]!;
        const envelope = amounts[s]! * Math.exp(-age / SHAKE_DECAY_S);
        x += envelope * Math.sin(age * OFFSET_RATE_X);
        y += envelope * Math.sin(age * OFFSET_RATE_Y + OFFSET_PHASE_Y);
        z += envelope * Math.sin(age * OFFSET_RATE_Z + OFFSET_PHASE_Z);
        yaw += envelope * Math.sin(age * OFFSET_RATE_YAW + OFFSET_PHASE_YAW);
      }
      // The summed offset is clamped to the budget, and only ever scaled down to it. The
      // length is a `sqrt` of the squares rather than `Math.hypot`, whose arguments cost a
      // fresh array on a path the render loop walks every frame.
      const metres = Math.sqrt(x * x + y * y + z * z);
      const scale = metres > SHAKE_MAX_AMPLITUDE_M ? SHAKE_MAX_AMPLITUDE_M / metres : 1;
      const offsetX = x * scale;
      const offsetY = y * scale;
      const offsetZ = z * scale;
      // The offset is in the camera's own frame: `offsetX` rides `(cos yaw, 0, -sin yaw)`,
      // the camera's screen-left (its right is `(-cos yaw, 0, sin yaw)` in the right-handed
      // world, `R-2.1`; the sign is immaterial for a symmetric oscillation), and `offsetZ` its
      // forward axis `(sin yaw, 0, cos yaw)` (`R-14.7`), so a shake points the same way
      // relative to the view however the view faces. The
      // pivot, pitch and distance are not touched, which is what keeps a shake from
      // fighting the push-in floor or the framing lerp (`09` §5.6).
      const cos = Math.cos(pose.yaw);
      const sin = Math.sin(pose.yaw);
      pose.eyeX += offsetX * cos + offsetZ * sin;
      pose.eyeY += offsetY;
      pose.eyeZ += -offsetX * sin + offsetZ * cos;
      pose.yaw +=
        yaw > SHAKE_MAX_YAW_RAD
          ? SHAKE_MAX_YAW_RAD
          : yaw < -SHAKE_MAX_YAW_RAD
            ? -SHAKE_MAX_YAW_RAD
            : yaw;
    },
    setEnabled(next: boolean): void {
      enabled = next;
      // Off is off entirely: nothing is left live to shake with (`R-14.11`).
      if (!next) clear();
    },
    setScale(next: number): void {
      scale = next >= 1 ? 1 : next > 0 ? next : 0;
    },
    reset(): void {
      clear();
    },
  };
}
