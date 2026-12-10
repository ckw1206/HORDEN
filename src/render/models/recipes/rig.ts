/**
 * `render/models/recipes/rig` — the authoring helper that turns a character's parts into a
 * jointed recipe (`23` §5, `R-27.2`). Pure arithmetic over recipe data, no three.js.
 *
 * A recipe states the torso, the head, one arm, one leg and optionally a tail in the usual
 * fractions of the collider's `W` (width) and `H` (height). {@link rig} lifts the whole
 * upper body by `lift` of `H` to make room for visible legs, builds the legs from hip to
 * ground, mirrors the arm and the leg to the right side (the left side is `+x`, `R-27.1`)
 * and returns the tagged parts and the joint table. The table, not this helper, is what the
 * validator and the builder read.
 */

import type { JointName, JointSpec, ModelPart, ModelVec3, PaletteToken } from "../types";

/** A collider's lateral width and full height, metres. */
export interface RigDims {
  readonly w: number;
  readonly h: number;
}

/** Parts that move together about one pivot given in fractions `(×W, ×H, ×W)` before the lift. */
export interface JointGroup {
  readonly parts: readonly ModelPart[];
  readonly pivot: ModelVec3;
  /** Multiplier on the joint's amplitudes (`R-27.3`); absent is 1. */
  readonly amp?: number;
  /** Parts only the left (`+x`) side of a pair carries, e.g. a held prop; never mirrored. */
  readonly leftOnly?: readonly ModelPart[];
  /** Parts only the right (`-x`) side of a pair carries, e.g. a shield; never mirrored. */
  readonly rightOnly?: readonly ModelPart[];
}

/** The leg both sides share, in fractions of `W` and `H`. */
export interface LegInput {
  /** Hip and foot lateral offset, `×W`; the left leg is at `+x`. */
  readonly x: number;
  /** Hip height before the lift, `×H`. */
  readonly hipY: number;
  /** Forward offset of the leg, `×W`. */
  readonly z?: number;
  /** Leg thickness, `×W`. */
  readonly thick: number;
  readonly color: PaletteToken;
  readonly footColor: PaletteToken;
  /** Foot size `(×W, ×H, ×W)`; absent is a flat oval. */
  readonly foot?: ModelVec3;
  /** Multiplier on the leg amplitudes. */
  readonly amp?: number;
}

/** What {@link rig} assembles. */
export interface RigInput {
  readonly d: RigDims;
  /** The upper body's rise above the ground, `×H`. */
  readonly lift: number;
  /** Parts that belong to no joint. */
  readonly torso: readonly ModelPart[];
  readonly head: JointGroup;
  /** The left (`+x`) arm; the right arm is its mirror image. */
  readonly arm?: JointGroup;
  readonly tail?: JointGroup;
  readonly leg: LegInput;
}

/** The tagged parts and joint table a recipe spreads into itself. */
export interface Rig {
  readonly parts: readonly ModelPart[];
  readonly joints: Readonly<Partial<Record<JointName, JointSpec>>>;
}

const RAD_TO_DEG = 180 / Math.PI;
const round = (n: number): number => Math.round(n * 1e4) / 1e4;

/** `part` moved up by `dy` metres. */
function raised(part: ModelPart, dy: number): ModelPart {
  return { ...part, offset: [part.offset[0], round(part.offset[1] + dy), part.offset[2]] };
}

/** `part` mirrored across the `x = 0` plane: offset `x` negated, `y` and `z` turns reversed. */
function mirroredPart(part: ModelPart): ModelPart {
  const rotation = part.rotationDeg;
  return {
    ...part,
    offset: [-part.offset[0], part.offset[1], part.offset[2]],
    ...(rotation === undefined ? {} : { rotationDeg: [rotation[0], -rotation[1], -rotation[2]] }),
  };
}

/**
 * A rod from `from` to `to` (fractions `(×W, ×H, ×W)`, both at the same `z`) as one part:
 * a capsule of `thick` (`×W`) whose long axis runs between the points, turned about Z.
 */
export function limbPart(
  d: RigDims,
  from: ModelVec3,
  to: ModelVec3,
  thick: number,
  color: PaletteToken,
): ModelPart {
  const dx = (to[0] - from[0]) * d.w;
  const dy = (to[1] - from[1]) * d.h;
  const length = Math.sqrt(dx * dx + dy * dy);
  return {
    shape: "capsule",
    size: [round(thick * d.w), round(length), round(thick * d.w)],
    offset: [
      round(((from[0] + to[0]) / 2) * d.w),
      round(((from[1] + to[1]) / 2) * d.h),
      round(from[2] * d.w),
    ],
    rotationDeg: [0, 0, round(Math.atan2(-dx, dy) * RAD_TO_DEG)],
    color,
    segments: 6,
  };
}

/** A pivot in fractions as metres, raised by `dy` metres. */
function pivotM(d: RigDims, pivot: ModelVec3, dy: number): ModelVec3 {
  return [round(pivot[0] * d.w), round(pivot[1] * d.h + dy), round(pivot[2] * d.w)];
}

/** Tag `parts` with `joint`. */
function tagged(parts: readonly ModelPart[], joint: JointName): ModelPart[] {
  return parts.map((p) => ({ ...p, joint }));
}

/** Assemble a jointed recipe's parts and joint table (see the file comment). */
export function rig(input: RigInput): Rig {
  const { d, leg } = input;
  const dy = input.lift * d.h;
  const parts: ModelPart[] = input.torso.map((p) => raised(p, dy));
  const joints: Partial<Record<JointName, JointSpec>> = {};

  const put = (name: JointName, group: JointGroup): void => {
    const own = [...group.parts, ...(group.leftOnly ?? [])];
    parts.push(
      ...tagged(
        own.map((p) => raised(p, dy)),
        name,
      ),
    );
    joints[name] = {
      pivot: pivotM(d, group.pivot, dy),
      ...(group.amp === undefined ? {} : { amp: group.amp }),
    };
  };
  const putPair = (left: JointName, right: JointName, group: JointGroup): void => {
    put(left, group);
    const mirror: JointGroup = {
      parts: [...group.parts.map(mirroredPart), ...(group.rightOnly ?? [])],
      pivot: [-group.pivot[0], group.pivot[1], group.pivot[2]],
      ...(group.amp === undefined ? {} : { amp: group.amp }),
    };
    put(right, mirror);
  };

  put("head", input.head);
  if (input.tail !== undefined) put("tail", input.tail);
  if (input.arm !== undefined) putPair("arm_l", "arm_r", input.arm);

  // The leg runs from the (lifted) hip to the ground; the foot is a flat oval at its end.
  const z = leg.z ?? 0;
  const hip: ModelVec3 = [leg.x, leg.hipY + input.lift, z];
  const foot = leg.foot ?? [0.3, 0.1, 0.4];
  const leftLeg = [
    limbPart(d, hip, [leg.x, 0.04, z], leg.thick, leg.color),
    {
      shape: "sphere",
      size: [round(foot[0] * d.w), round(foot[1] * d.h), round(foot[2] * d.w)],
      offset: [round(leg.x * d.w), round(foot[1] * d.h * 0.5), round((z + 0.06) * d.w)],
      color: leg.footColor,
      segments: 8,
    } satisfies ModelPart,
  ];
  const legGroup: JointGroup = {
    parts: leftLeg.map((p) => raised(p, -dy)),
    pivot: [hip[0], hip[1] - input.lift, hip[2]],
    ...(leg.amp === undefined ? {} : { amp: leg.amp }),
  };
  putPair("leg_l", "leg_r", legGroup);
  return { parts, joints };
}
