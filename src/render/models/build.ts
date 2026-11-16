/**
 * `render/models/build` — the geometry builder (`09` §11.11). L4, headless: it uses
 * three.js geometry classes only, no WebGL.
 *
 * {@link buildModelGeometry} turns one recipe into one merged `BufferGeometry`: each part
 * is built from its primitive, transformed, painted with its palette token as a
 * linear-light vertex colour, and merged. Every part is made non-indexed with the same
 * attribute set (`position`, `normal`, `color`), which `mergeGeometries` requires.
 *
 * Conventions a recipe is authored against:
 * - `size` is the part's extent along its own axes, before rotation.
 * - Rotation is Euler `XYZ` in degrees, applied before the offset.
 * - The model's pivot is the origin of the recipe's frame (feet centre for units,
 *   centre for projectiles and pickups); `+Z` is forward.
 * - A torus lies in local XY facing `+Z`: `size` is `(outer width, outer height, tube
 *   diameter)`.
 * - A wedge is a triangular prism: a triangle in local XY (base at the bottom, apex at
 *   the top) extruded along Z.
 */

import {
  BoxGeometry,
  BufferGeometry,
  CapsuleGeometry,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  Float32BufferAttribute,
  IcosahedronGeometry,
  Matrix4,
  OctahedronGeometry,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from "three";
import { mergeGeometries, toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { jointSwingRad } from "./joints";
import { PALETTE_LINEAR } from "./palette";
import { PRES_OUTLINE_WIDTH_BOSS_M, PRES_OUTLINE_WIDTH_M } from "./presentation";
import type { JointName, JointSpec, ModelOutline, ModelPart, ModelShape, ModelVec3 } from "./types";

/** Radial segments a part gets when its recipe names none. */
export const DEFAULT_PART_SEGMENTS = 8;

/** Radial segments of a torus's tube. */
const TORUS_TUBE_SEGMENTS = 6;

/** The coarse level's floor on radial segments: fewer would collapse a primitive. */
const LOD1_MIN_SEGMENTS = 3;

/** Source triangles above which a mesh kind declares a coarse level (`13` §7.5). */
export const LOD_TRIANGLE_THRESHOLD = 500;

/** A level of detail: `0` is the full model, `1` the coarse one drawn far from the camera (`13` §7.5). */
export type LodLevel = 0 | 1;

/** Radial segments at `lod`: the coarse level halves them, down to {@link LOD1_MIN_SEGMENTS}. */
function segmentsAt(segments: number, lod: LodLevel): number {
  return lod === 0 ? segments : Math.max(LOD1_MIN_SEGMENTS, Math.round(segments / 2));
}

/** Capsule: the unit builder is `radius 0.5`, `length 0.5`, so its height is `1.5`. */
const CAPSULE_UNIT_HEIGHT = 1.5;

const DEG_TO_RAD = Math.PI / 180;

/** The corners of the unit wedge: `[x, y, z]` of A, B (the base) and C (the apex), at `z = ±0.5`. */
function buildWedge(): BufferGeometry {
  const a0 = [-0.5, -0.5, -0.5];
  const b0 = [0.5, -0.5, -0.5];
  const c0 = [0, 0.5, -0.5];
  const a1 = [-0.5, -0.5, 0.5];
  const b1 = [0.5, -0.5, 0.5];
  const c1 = [0, 0.5, 0.5];
  // Eight outward-facing triangles: two ends, the base, two slopes.
  const triangles = [
    [a1, b1, c1],
    [a0, c0, b0],
    [a0, b0, b1],
    [a0, b1, a1],
    [b0, c0, c1],
    [b0, c1, b1],
    [a0, a1, c1],
    [a0, c1, c0],
  ];
  const positions: number[] = [];
  for (const triangle of triangles) {
    for (const corner of triangle) positions.push(corner[0]!, corner[1]!, corner[2]!);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** The unit primitive for `shape`, fitting the box `[−0.5, 0.5]³`, centred. */
function unitPrimitive(shape: ModelShape, segments: number): BufferGeometry {
  const rings = Math.max(2, Math.round(segments / 2));
  switch (shape) {
    case "sphere":
      return new SphereGeometry(0.5, segments, rings);
    case "box":
      return new BoxGeometry(1, 1, 1);
    case "cylinder":
      return new CylinderGeometry(0.5, 0.5, 1, segments);
    case "cone":
      return new ConeGeometry(0.5, 1, segments);
    case "capsule": {
      const capsule = new CapsuleGeometry(0.5, 0.5, rings, segments);
      capsule.scale(1, 1 / CAPSULE_UNIT_HEIGHT, 1);
      return capsule;
    }
    case "octahedron":
      return new OctahedronGeometry(0.5, 0);
    case "icosahedron":
      return new IcosahedronGeometry(0.5, 0);
    case "wedge":
      return buildWedge();
    case "torus":
      // Built by `buildTorus`, which needs the part's size.
      throw new Error("render/models: a torus is built from its size, not as a unit primitive.");
  }
}

/** A torus in XY whose outer width is `size[0]`, outer height `size[1]` and tube diameter `size[2]`. */
function buildTorus(size: ModelVec3, segments: number, lod: LodLevel): BufferGeometry {
  const tubeRadius = Math.max(size[2] / 2, 1e-4);
  const ringRadius = Math.max(size[0] / 2 - tubeRadius, 1e-4);
  const torus = new TorusGeometry(
    ringRadius,
    tubeRadius,
    segmentsAt(TORUS_TUBE_SEGMENTS, lod),
    segments,
  );
  torus.scale(1, size[0] > 0 ? size[1] / size[0] : 1, 1);
  return torus;
}

const scratchPosition = new Vector3();
const scratchScale = new Vector3();
const scratchQuaternion = new Quaternion();
const scratchEuler = new Euler(0, 0, 0, "XYZ");
const scratchMatrix = new Matrix4();

/** A recipe's declared joints, as the builder reads them. */
type BuildableJoints = Readonly<Partial<Record<JointName, JointSpec>>>;

const scratchSwing: [number, number, number, number] = [0, 0, 0, 0];

/**
 * Write the per-vertex joint attributes (`R-27.2`): `jointPivot` (the joint's pivot) and
 * `jointSwing` (walk, idle and hit amplitudes in radians, and the axis code). A torso part
 * gets zeros, which the vertex shader reads as no motion.
 */
function addJointAttributes(
  geometry: BufferGeometry,
  part: ModelPart,
  joints: BuildableJoints,
): void {
  const count = geometry.getAttribute("position").count;
  const pivots = new Float32Array(count * 3);
  const swings = new Float32Array(count * 4);
  const spec = part.joint === undefined ? undefined : joints[part.joint];
  if (part.joint !== undefined && spec !== undefined) {
    jointSwingRad(part.joint, spec.amp ?? 1, scratchSwing);
    for (let i = 0; i < count; i += 1) {
      pivots[i * 3] = spec.pivot[0];
      pivots[i * 3 + 1] = spec.pivot[1];
      pivots[i * 3 + 2] = spec.pivot[2];
      swings[i * 4] = scratchSwing[0];
      swings[i * 4 + 1] = scratchSwing[1];
      swings[i * 4 + 2] = scratchSwing[2];
      swings[i * 4 + 3] = scratchSwing[3];
    }
  }
  geometry.setAttribute("jointPivot", new Float32BufferAttribute(pivots, 3));
  geometry.setAttribute("jointSwing", new Float32BufferAttribute(swings, 4));
}

/** Build one part: primitive, transform, vertex colour; non-indexed, with `position`, `normal` and `color` only (plus the joint attributes of a jointed recipe). */
function buildPart(
  part: ModelPart,
  lod: LodLevel,
  joints: BuildableJoints | undefined,
): BufferGeometry {
  const segments = segmentsAt(part.segments ?? DEFAULT_PART_SEGMENTS, lod);
  const isTorus = part.shape === "torus";
  const primitive = isTorus
    ? buildTorus(part.size, segments, lod)
    : unitPrimitive(part.shape, segments);
  const geometry = primitive.index === null ? primitive : primitive.toNonIndexed();
  if (geometry !== primitive) primitive.dispose();
  geometry.deleteAttribute("uv");

  const rotation = part.rotationDeg ?? [0, 0, 0];
  scratchEuler.set(rotation[0] * DEG_TO_RAD, rotation[1] * DEG_TO_RAD, rotation[2] * DEG_TO_RAD);
  scratchQuaternion.setFromEuler(scratchEuler);
  scratchPosition.set(part.offset[0], part.offset[1], part.offset[2]);
  if (isTorus) scratchScale.set(1, 1, 1);
  else scratchScale.set(part.size[0], part.size[1], part.size[2]);
  scratchMatrix.compose(scratchPosition, scratchQuaternion, scratchScale);
  geometry.applyMatrix4(scratchMatrix);

  const count = geometry.getAttribute("position").count;
  const [r, g, b] = PALETTE_LINEAR[part.color];
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    colors[i * 3] = r;
    colors[i * 3 + 1] = g;
    colors[i * 3 + 2] = b;
  }
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  if (joints !== undefined) addJointAttributes(geometry, part, joints);
  return geometry;
}

/** The part list of a recipe, as far as the builder reads it. */
interface BuildableModel {
  readonly id: string;
  readonly parts: readonly ModelPart[];
  readonly joints?: BuildableJoints;
}

/**
 * Merge a recipe's parts into one geometry with a linear-light `color` attribute. `lod` 1
 * builds the coarse level: the parts that are not `detail`, at half the radial segments
 * (`13` §7.5). The caller owns the result and disposes it.
 */
export function buildModelGeometry(model: BuildableModel, lod: LodLevel = 0): BufferGeometry {
  if (model.parts.length === 0) {
    throw new Error(`render/models: recipe "${model.id}" has no parts (09 §11.11).`);
  }
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < model.parts.length; i += 1) {
    const part = model.parts[i]!;
    if (lod === 1 && part.detail === true) continue;
    parts.push(buildPart(part, lod, model.joints));
  }
  if (parts.length === 0) {
    throw new Error(`render/models: recipe "${model.id}" has only detail parts (09 §11.11).`);
  }
  const merged = mergeGeometries(parts, false);
  for (let i = 0; i < parts.length; i += 1) parts[i]!.dispose();
  if (merged === null) {
    throw new Error(`render/models: recipe "${model.id}" could not be merged (09 §11.11).`);
  }
  return merged;
}

/** The outline width in metres for an outline kind; `0` for none (`09` §10.9). */
export function outlineWidthM(outline: ModelOutline): number {
  if (outline === "boss") return PRES_OUTLINE_WIDTH_BOSS_M;
  if (outline === "unit") return PRES_OUTLINE_WIDTH_M;
  return 0;
}

/**
 * The outline hull of `body`: a copy with smooth (creased at every angle) normals and each
 * vertex pushed outward along its normal by `widthM`, so drawn back-faces only it reads as
 * a line round the silhouette with no gaps at hard edges (`09` §10.9). It carries
 * `position` and `normal` only. The caller owns it and disposes it.
 */
export function buildOutlineGeometry(body: BufferGeometry, widthM: number): BufferGeometry {
  const hull = toCreasedNormals(body.clone(), Math.PI);
  hull.deleteAttribute("color");
  const position = hull.getAttribute("position");
  const normal = hull.getAttribute("normal");
  for (let i = 0; i < position.count; i += 1) {
    position.setXYZ(
      i,
      position.getX(i) + normal.getX(i) * widthM,
      position.getY(i) + normal.getY(i) * widthM,
      position.getZ(i) + normal.getZ(i) * widthM,
    );
  }
  position.needsUpdate = true;
  return hull;
}

/** Triangles in a geometry, indexed or not. */
export function triangleCount(geometry: BufferGeometry): number {
  const index = geometry.getIndex();
  return (index === null ? geometry.getAttribute("position").count : index.count) / 3;
}
