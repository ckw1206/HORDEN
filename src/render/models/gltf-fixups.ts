/**
 * `render/models/gltf-fixups` — load-time corrections of a shipped `.glb` whose baked prop is
 * placed wrong (`DECISIONS.md` D-595). L4.
 *
 * A fix-up is data keyed by the file's name: the bone the prop is fully weighted to, the
 * material slots that make up the prop, and two of those slots whose centres trade places.
 * Every vertex of those slots weighted fully to that bone is turned 180° about the prop's long
 * axis through the midpoint of the two centres, in bind space: position, normal and the baked
 * outline direction (`_outline`). It runs once per load, on the parsed file, before any clone
 * shares its geometry.
 */

import { Vector3, type BufferAttribute, type SkinnedMesh } from "three";

/** One prop turned half a revolution about its long axis. */
export interface PropFlip {
  /** The bone the prop is weighted to (every prop vertex carries weight 1 on it). */
  readonly bone: string;
  /** The material names of the prop's meshes. */
  readonly materials: readonly string[];
  /** Two of {@link materials} whose vertex centres trade places under the turn. */
  readonly swap: readonly [string, string];
}

/**
 * The fix-ups by file name. The Archer's bow is baked with its string in the palm and its grip
 * behind the wrist (D-595): the limbs are `slot_leather`, the grip wrap `slot_wood` and the
 * string `slot_metal`; the turn puts the grip in the palm and the string toward the archer.
 */
export const GLTF_PROP_FLIPS: Readonly<Record<string, PropFlip>> = {
  "archer.glb": {
    bone: "hand_l",
    materials: ["slot_leather", "slot_wood", "slot_metal"],
    swap: ["slot_wood", "slot_metal"],
  },
};

/** A vertex fully weighted to a bone: the weight is 1 within this tolerance. */
const FULL_WEIGHT = 0.99;

/** The fix-up of `url`'s file, if any. */
export function propFlipOf(url: string): PropFlip | undefined {
  const name = url.slice(url.lastIndexOf("/") + 1);
  return Object.prototype.hasOwnProperty.call(GLTF_PROP_FLIPS, name)
    ? GLTF_PROP_FLIPS[name]
    : undefined;
}

/**
 * Turn the prop `flip` names in `meshes` 180° about its long axis; returns the number of
 * vertices turned. Throws, naming `file`, when a swap slot has no vertex: the data no longer
 * fits the file.
 */
export function applyPropFlip(
  meshes: readonly SkinnedMesh[],
  flip: PropFlip,
  file: string,
): number {
  const picked: { mesh: SkinnedMesh; slot: number; index: number[] }[] = [];
  for (const mesh of meshes) {
    const material = Array.isArray(mesh.material) ? undefined : mesh.material;
    if (material === undefined || !flip.materials.includes(material.name)) continue;
    const bone = mesh.skeleton.bones.findIndex((b) => b.name === flip.bone);
    if (bone < 0) continue;
    const si = mesh.geometry.getAttribute("skinIndex");
    const sw = mesh.geometry.getAttribute("skinWeight");
    const index: number[] = [];
    for (let i = 0; i < si.count; i += 1) {
      if (si.getX(i) === bone && sw.getX(i) > FULL_WEIGHT) index.push(i);
    }
    if (index.length > 0) picked.push({ mesh, slot: flip.swap.indexOf(material.name), index });
  }
  const points: Vector3[] = [];
  const centres = [new Vector3(), new Vector3()];
  const counts = [0, 0];
  for (const { mesh, slot, index } of picked) {
    const pos = mesh.geometry.getAttribute("position");
    for (const i of index) {
      const p = new Vector3().fromBufferAttribute(pos, i);
      points.push(p);
      if (slot >= 0) {
        centres[slot]!.add(p);
        counts[slot]! += 1;
      }
    }
  }
  for (let s = 0; s < 2; s += 1) {
    if (counts[s] === 0) {
      throw new Error(
        `render/models: ${file}: prop fix-up: no "${flip.swap[s]}" vertex is weighted fully to "${flip.bone}" (D-595)`,
      );
    }
  }
  // midway between the two centres, so a half turn trades their places
  const pivot = centres[0]!
    .multiplyScalar(1 / counts[0]!)
    .add(centres[1]!.multiplyScalar(1 / counts[1]!))
    .multiplyScalar(0.5);
  // the long axis: the two prop vertices furthest apart (the tips)
  let best = -1;
  const axis = new Vector3();
  for (let a = 0; a < points.length; a += 1) {
    for (let b = a + 1; b < points.length; b += 1) {
      const d = points[a]!.distanceToSquared(points[b]!);
      if (d > best) {
        best = d;
        axis.subVectors(points[b]!, points[a]!);
      }
    }
  }
  axis.normalize();
  // a half turn about the unit axis k: v' = 2 (v·k) k − v
  const turn = (x: Vector3): Vector3 => {
    const along = x.dot(axis);
    return x.negate().addScaledVector(axis, 2 * along);
  };
  const v = new Vector3();
  for (const { mesh, index } of picked) {
    const pos = mesh.geometry.getAttribute("position") as BufferAttribute;
    const normal = mesh.geometry.getAttribute("normal") as BufferAttribute | undefined;
    const outline = mesh.geometry.getAttribute("_outline") as BufferAttribute | undefined;
    for (const i of index) {
      turn(v.fromBufferAttribute(pos, i).sub(pivot)).add(pivot);
      pos.setXYZ(i, v.x, v.y, v.z);
      if (normal !== undefined) {
        turn(v.fromBufferAttribute(normal, i));
        normal.setXYZ(i, v.x, v.y, v.z);
      }
      if (outline !== undefined) {
        turn(v.fromBufferAttribute(outline, i));
        outline.setXYZ(i, v.x, v.y, v.z);
      }
    }
    pos.needsUpdate = true;
    if (normal !== undefined) normal.needsUpdate = true;
    if (outline !== undefined) outline.needsUpdate = true;
    mesh.geometry.computeBoundingBox();
    mesh.geometry.computeBoundingSphere();
  }
  return points.length;
}
