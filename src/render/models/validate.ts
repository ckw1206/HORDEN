/**
 * `render/models/validate` — the load-time model validator (`R-27.5`, `R-27.6`, `23` §7).
 * L4, headless: arithmetic over recipe data, no three.js.
 *
 * {@link validateModel} returns every violation of one recipe; {@link assertModel} throws
 * when there is any. A violation names the model's file, the field and the rule ID, as the
 * charter's §6.4 requires of load-time checks.
 */

import {
  MODEL_FOOT_TOL_M,
  MODEL_JOINT_AMP_MAX,
  MODEL_PIVOT_TOL_M,
  MODEL_PROC_PARTS_MAX,
  isJointName,
} from "./joints";
import type { JointName, ModelPart, ModelRecipe } from "./types";

/** One way a model breaks the standard. */
export interface ModelViolation {
  /** The model's source file, from the repository root. */
  readonly file: string;
  /** The field path inside the recipe, e.g. `joints.leg_l.pivot`. */
  readonly field: string;
  /** The rule ID the field breaks. */
  readonly rule: string;
  readonly message: string;
}

/** What the validator needs of a lane: the file the recipe lives in and whether it must be jointed. */
export interface ModelCheckContext {
  readonly file: string;
  readonly requiresJoints: boolean;
}

/** Joints every jointed recipe declares (`R-27.6`). */
const REQUIRED_JOINTS: readonly JointName[] = ["head", "leg_l", "leg_r"];

const DEG_TO_RAD = Math.PI / 180;

/**
 * The axis-aligned bounds of one part, rotation included: exact for a box-like part, and
 * the ellipsoid's bounds for a sphere or capsule, whose rotated box would over-report how far
 * it reaches.
 */
export function partBounds(part: ModelPart): {
  min: [number, number, number];
  max: [number, number, number];
} {
  const [rx, ry, rz] = part.rotationDeg ?? [0, 0, 0];
  const cx = Math.cos(rx * DEG_TO_RAD);
  const sx = Math.sin(rx * DEG_TO_RAD);
  const cy = Math.cos(ry * DEG_TO_RAD);
  const sy = Math.sin(ry * DEG_TO_RAD);
  const cz = Math.cos(rz * DEG_TO_RAD);
  const sz = Math.sin(rz * DEG_TO_RAD);
  // Absolute rows of R = Rx · Ry · Rz (three.js Euler `XYZ`).
  const m = [
    [Math.abs(cy * cz), Math.abs(cy * sz), Math.abs(sy)],
    [Math.abs(cx * sz + sx * sy * cz), Math.abs(cx * cz - sx * sy * sz), Math.abs(sx * cy)],
    [Math.abs(sx * sz - cx * sy * cz), Math.abs(sx * cz + cx * sy * sz), Math.abs(cx * cy)],
  ];
  const half = [part.size[0] / 2, part.size[1] / 2, part.size[2] / 2];
  const round = part.shape === "sphere" || part.shape === "capsule";
  const min: [number, number, number] = [0, 0, 0];
  const max: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < 3; i += 1) {
    const extent = round
      ? Math.hypot(m[i]![0]! * half[0]!, m[i]![1]! * half[1]!, m[i]![2]! * half[2]!)
      : m[i]![0]! * half[0]! + m[i]![1]! * half[1]! + m[i]![2]! * half[2]!;
    min[i] = part.offset[i]! - extent;
    max[i] = part.offset[i]! + extent;
  }
  return { min, max };
}

/** Every violation of `recipe` against `R-27.2`, `R-27.5` and `R-27.6`; empty when it conforms. */
export function validateModel(recipe: ModelRecipe, context: ModelCheckContext): ModelViolation[] {
  const out: ModelViolation[] = [];
  const fail = (field: string, rule: string, message: string): void => {
    out.push({ file: context.file, field, rule, message });
  };
  const joints: Readonly<Partial<Record<string, { pivot: readonly number[]; amp?: number }>>> =
    recipe.joints ?? {};
  const declared = Object.keys(joints);

  if (context.requiresJoints) {
    for (const name of REQUIRED_JOINTS) {
      if (joints[name] === undefined) {
        fail(`joints.${name}`, "R-27.6", `a jointed model declares "${name}"`);
      }
    }
  }
  if ((joints.arm_l === undefined) !== (joints.arm_r === undefined)) {
    const missing = joints.arm_l === undefined ? "arm_l" : "arm_r";
    fail(`joints.${missing}`, "R-27.6", "arm_l and arm_r come as a pair");
  }
  if (declared.length > 0 && recipe.parts.length > MODEL_PROC_PARTS_MAX) {
    fail("parts", "R-27.5", `${recipe.parts.length} parts exceed ${MODEL_PROC_PARTS_MAX}`);
  }

  for (const name of declared) {
    if (!isJointName(name)) {
      fail(`joints.${name}`, "R-27.2", `"${name}" is not a standard joint name`);
      continue;
    }
    const spec = joints[name]!;
    const amp = spec.amp ?? 1;
    if (!Number.isFinite(amp) || amp < 0 || amp > MODEL_JOINT_AMP_MAX) {
      fail(`joints.${name}.amp`, "R-27.6", `${amp} is outside [0, ${MODEL_JOINT_AMP_MAX}]`);
    }
    if (spec.pivot.length !== 3 || !spec.pivot.every(Number.isFinite)) {
      fail(`joints.${name}.pivot`, "R-27.6", "the pivot is not three finite numbers");
      continue;
    }

    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    let count = 0;
    let sumX = 0;
    for (const part of recipe.parts) {
      if (part.joint !== name) continue;
      count += 1;
      sumX += part.offset[0];
      const b = partBounds(part);
      for (let i = 0; i < 3; i += 1) {
        lo[i] = Math.min(lo[i]!, b.min[i]!);
        hi[i] = Math.max(hi[i]!, b.max[i]!);
      }
    }
    if (count === 0) {
      fail(`joints.${name}`, "R-27.6", "the joint has no part");
      continue;
    }
    let outside = 0;
    for (let i = 0; i < 3; i += 1) {
      const v = spec.pivot[i]!;
      const gap = Math.max(lo[i]! - v, v - hi[i]!, 0);
      outside += gap * gap;
    }
    if (Math.sqrt(outside) > MODEL_PIVOT_TOL_M) {
      fail(
        `joints.${name}.pivot`,
        "R-27.6",
        `the pivot is ${Math.sqrt(outside).toFixed(3)} m outside its parts' bounds, more than ${MODEL_PIVOT_TOL_M} m`,
      );
    }
    if (name.endsWith("_l") && sumX / count <= 0) {
      fail(`joints.${name}`, "R-27.6", "a left joint's parts sit at +x (R-27.1)");
    }
    if (name.endsWith("_r") && sumX / count >= 0) {
      fail(`joints.${name}`, "R-27.6", "a right joint's parts sit at -x (R-27.1)");
    }
    if (name.startsWith("leg_") && Math.abs(lo[1]!) > MODEL_FOOT_TOL_M) {
      fail(
        `joints.${name}`,
        "R-27.6",
        `the lowest leg point ${lo[1]!.toFixed(3)} m is more than ${MODEL_FOOT_TOL_M} m from the ground`,
      );
    }
  }

  recipe.parts.forEach((part, index) => {
    if (part.joint === undefined) return;
    if (joints[part.joint] === undefined) {
      fail(`parts[${index}].joint`, "R-27.2", `"${part.joint}" is not declared in joints`);
    }
  });
  return out;
}

/** Throw if `recipe` has any violation; the message lists every one (file, field, rule). */
export function assertModel(recipe: ModelRecipe, context: ModelCheckContext): void {
  const violations = validateModel(recipe, context);
  if (violations.length === 0) return;
  const lines = violations.map((v) => `${v.file}: ${v.field}: ${v.message} (${v.rule})`);
  throw new Error(
    `render/models: model "${recipe.id}" breaks the model standard:\n${lines.join("\n")}`,
  );
}
