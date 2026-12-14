/**
 * `render/models/joints` — the joint table of the model standard (`R-27.2`, `R-27.3`, `23`
 * §4). L4, headless: names, signs and arithmetic only.
 *
 * Each joint turns about one axis through its pivot by
 * `walk × walkAmp × sin(walkPhase) + idleAmp × sin(idlePhase) + hit × hitAmp`. The signs
 * make a left leg swing with the right arm. {@link jointSwingRad} is the one place a
 * recipe's joint becomes the four per-vertex numbers the vertex shader reads.
 */

import type { JointName } from "./types";

/** The joint names, in the order `R-27.2` lists them. */
export const JOINT_NAMES: readonly JointName[] = [
  "head",
  "arm_l",
  "arm_r",
  "leg_l",
  "leg_r",
  "tail",
];

/** The axis a joint turns about: `0` is X, `1` is Y. */
export type JointAxis = 0 | 1;

/** One joint's amplitudes (degrees, the `R-27.7` constants), signs and axis. */
interface JointRow {
  readonly axis: JointAxis;
  readonly walkDeg: number;
  readonly idleDeg: number;
  readonly hitDeg: number;
}

/** `R-27.7`. */
export const MODEL_LEG_WALK_DEG = 35;
export const MODEL_ARM_WALK_DEG = 30;
export const MODEL_HEAD_WALK_DEG = 3;
export const MODEL_TAIL_WALK_DEG = 15;
export const MODEL_LEG_IDLE_DEG = 0;
export const MODEL_ARM_IDLE_DEG = 4;
export const MODEL_HEAD_IDLE_DEG = 4;
export const MODEL_TAIL_IDLE_DEG = 12;
export const MODEL_LEG_HIT_DEG = 0;
export const MODEL_ARM_HIT_DEG = 20;
export const MODEL_HEAD_HIT_DEG = 25;
export const MODEL_TAIL_HIT_DEG = 10;
export const MODEL_JOINT_AMP_MAX = 1.5;
export const MODEL_PROC_PARTS_MAX = 40;
export const MODEL_BONES_ENEMY_MAX = 40;
export const MODEL_BONES_HERO_MAX = 80;
export const MODEL_PIVOT_TOL_M = 0.05;
export const MODEL_FOOT_TOL_M = 0.06;
export const MODEL_GLTF_MATERIALS_MAX = 10;
export const MODEL_PLAYER_TRIANGLES_MAX = 25000;
/** `R-27.5`: Solenne, the vigil's goddess, one figure per run (`09` §11.3's boss row). */
export const MODEL_GODDESS_TRIANGLES_MAX = 25000;
export const MODEL_LOOT_TRIANGLES_MAX = 300;
export const MODEL_ENEMY_TRIANGLES_MAX = 1500;
export const MODEL_ENEMY_COARSE_TRIANGLES_MAX = 500;
export const MODEL_ENEMY_FILE_BYTES_MAX = 220_000;
export const MODEL_ENEMY_FACE_AHEAD_MIN_M = 0.1;
export const MODEL_PROP_TRIANGLES_MAX = 250;
export const MODEL_PROP_BYTES_MAX = 8000;
export const MODEL_PROP_SET_MIN = 8;
export const MODEL_PROP_SET_MAX = 15;
export const MODEL_PROP_DRAWS_MAX = 30;

/**
 * `R-27.3`: the table, with the gait signs folded into the degrees: the left leg and the
 * right arm swing together, the head recoils back on a hit and the arms fling back.
 */
const JOINT_ROWS: Readonly<Record<JointName, JointRow>> = {
  head: {
    axis: 0,
    walkDeg: MODEL_HEAD_WALK_DEG,
    idleDeg: MODEL_HEAD_IDLE_DEG,
    hitDeg: -MODEL_HEAD_HIT_DEG,
  },
  arm_l: {
    axis: 0,
    walkDeg: -MODEL_ARM_WALK_DEG,
    idleDeg: MODEL_ARM_IDLE_DEG,
    hitDeg: MODEL_ARM_HIT_DEG,
  },
  arm_r: {
    axis: 0,
    walkDeg: MODEL_ARM_WALK_DEG,
    idleDeg: MODEL_ARM_IDLE_DEG,
    hitDeg: MODEL_ARM_HIT_DEG,
  },
  leg_l: {
    axis: 0,
    walkDeg: MODEL_LEG_WALK_DEG,
    idleDeg: MODEL_LEG_IDLE_DEG,
    hitDeg: MODEL_LEG_HIT_DEG,
  },
  leg_r: {
    axis: 0,
    walkDeg: -MODEL_LEG_WALK_DEG,
    idleDeg: MODEL_LEG_IDLE_DEG,
    hitDeg: MODEL_LEG_HIT_DEG,
  },
  tail: {
    axis: 1,
    walkDeg: MODEL_TAIL_WALK_DEG,
    idleDeg: MODEL_TAIL_IDLE_DEG,
    hitDeg: MODEL_TAIL_HIT_DEG,
  },
};

const DEG_TO_RAD = Math.PI / 180;

/** The signed walk, idle and hit amplitudes of `joint` at `amp`, radians, and its axis code. */
export function jointSwingRad(
  joint: JointName,
  amp: number,
  out: [number, number, number, number],
): void {
  const row = JOINT_ROWS[joint];
  out[0] = row.walkDeg * DEG_TO_RAD * amp;
  out[1] = row.idleDeg * DEG_TO_RAD * amp;
  out[2] = row.hitDeg * DEG_TO_RAD * amp;
  out[3] = row.axis;
}

/** Whether `name` is a standard joint name. */
export function isJointName(name: string): name is JointName {
  return (JOINT_NAMES as readonly string[]).includes(name);
}
