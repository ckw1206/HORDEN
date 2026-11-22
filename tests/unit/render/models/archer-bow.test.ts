import { readFileSync } from "node:fs";
import { AnimationMixer, Vector3, type SkinnedMesh } from "three";
import { describe, expect, it } from "vitest";
import { parseCharacterGltf } from "@/render/models";

/**
 * D-595: the Archer holds the bow with its grip in the left palm and its string toward the
 * archer, measured on the model as the loader delivers it (the file plus its prop fix-up).
 * The assertion is on the drawn result, so it also fails if the file is rebuilt with the
 * corrected script while the fix-up is still in place (the bow turned twice).
 */

const URL = "/assets/models/characters/archer.glb";

async function loadArcher(): Promise<Awaited<ReturnType<typeof parseCharacterGltf>>> {
  const bytes = readFileSync("public/assets/models/characters/archer.glb");
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  return parseCharacterGltf(buffer as ArrayBuffer, URL, "hero");
}

/** The posed world positions of each material's vertices fully weighted to `hand_l`. */
function bowPoints(
  character: Awaited<ReturnType<typeof parseCharacterGltf>>,
  clip: string,
  time: number,
): { byMaterial: Map<string, Vector3[]>; hand: Vector3; bindPlaneX: number[] } {
  const scene = character.gltf.scene;
  const mixer = new AnimationMixer(scene);
  mixer.clipAction(character.gltf.animations.find((c) => c.name === clip)!).play();
  mixer.setTime(time);
  scene.updateMatrixWorld(true);
  const byMaterial = new Map<string, Vector3[]>();
  const hand = new Vector3();
  const bindPlaneX: number[] = [];
  scene.traverse((n) => {
    const mesh = n as SkinnedMesh;
    if (mesh.isSkinnedMesh !== true) return;
    const name = (mesh.material as { name: string }).name;
    const bone = mesh.skeleton.bones.findIndex((b) => b.name === "hand_l");
    mesh.skeleton.bones[bone]!.getWorldPosition(hand);
    const si = mesh.geometry.getAttribute("skinIndex");
    const sw = mesh.geometry.getAttribute("skinWeight");
    const pos = mesh.geometry.getAttribute("position");
    for (let i = 0; i < si.count; i += 1) {
      if (si.getX(i) !== bone || sw.getX(i) <= 0.99) continue;
      const bind = new Vector3().fromBufferAttribute(pos, i);
      const joint = bind
        .clone()
        .applyMatrix4(mesh.bindMatrix)
        .applyMatrix4(mesh.skeleton.boneInverses[bone]!);
      bindPlaneX.push(joint.x);
      const v = bind.clone();
      mesh.applyBoneTransform(i, v);
      v.applyMatrix4(mesh.matrixWorld);
      const list = byMaterial.get(name) ?? [];
      list.push(v);
      byMaterial.set(name, list);
    }
  });
  return { byMaterial, hand, bindPlaneX };
}

function centre(points: readonly Vector3[]): Vector3 {
  const c = new Vector3();
  for (const p of points) c.add(p);
  return c.multiplyScalar(1 / points.length);
}

describe("D-595 the Archer's bow", () => {
  it("D-595: in the attack pose the string sits behind the grip, on the archer's side", async () => {
    const { byMaterial, hand } = bowPoints(await loadArcher(), "attack", 0.5);
    const grip = centre(byMaterial.get("slot_wood")!);
    const string = centre(byMaterial.get("slot_metal")!);
    // the model faces +Z (glTF), the way the drawn arm reaches in the attack pose
    expect(grip.z - string.z).toBeGreaterThan(0.05);
    // the grip is in the palm: within a hand's reach of the wrist joint
    expect(grip.distanceTo(hand)).toBeLessThan(0.08);
  });

  it("D-595: the fix-up turns only the bow: every turned vertex lies in the bow's plane", async () => {
    const { byMaterial, bindPlaneX } = bowPoints(await loadArcher(), "idle", 0);
    // limbs, grip wrap and string; the bracer and the hand are not weighted fully to hand_l
    expect(byMaterial.get("slot_leather")!.length).toBeGreaterThan(100);
    expect(byMaterial.get("slot_wood")!.length).toBeGreaterThan(10);
    expect(byMaterial.get("slot_metal")!.length).toBeGreaterThan(10);
    expect(byMaterial.has("slot_skin")).toBe(false);
    for (const x of bindPlaneX) expect(Math.abs(x)).toBeLessThan(0.035);
  });
});
