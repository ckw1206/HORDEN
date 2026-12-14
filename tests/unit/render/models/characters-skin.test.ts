import "../../../setup/images";
import { readFileSync } from "node:fs";
import { SkinnedMesh } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { describe, expect, it } from "vitest";

/**
 * R-27.2, R-27.5, R-27.6 for the shipped player-class skins: exactly the standard 23 bones plus the 30 finger bones
 * (no stray bone such as the exporter's `neutral_bone`, which marks vertices with no valid
 * bone), and every vertex bound with a total weight of 1.
 */

const DIR = "public/assets/models/characters";
const FINGERS = ["index", "middle", "ring", "pinky", "thumb"];
const FINGER_BONES = ["l", "r"].flatMap((side) =>
  FINGERS.flatMap((f) => [1, 2, 3].map((i) => `${f}_0${i}_${side}`)),
);
const BONES = [
  "root",
  "pelvis",
  "leg_l",
  "calf_l",
  "foot_l",
  "ball_l",
  "leg_r",
  "calf_r",
  "foot_r",
  "ball_r",
  "spine_01",
  "spine_02",
  "spine_03",
  "clavicle_l",
  "arm_l",
  "lowerarm_l",
  "hand_l",
  "clavicle_r",
  "arm_r",
  "lowerarm_r",
  "hand_r",
  "neck_01",
  "head",
  ...FINGER_BONES,
];

describe.each(["warrior", "archer", "mage"])("%s skin", (id) => {
  it("R-27.2, R-27.6, R-27.16: has exactly the standard bones and the three bones of every finger (no leaf bone, no stray bone)", async () => {
    const bytes = readFileSync(`${DIR}/${id}.glb`);
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buffer, "");
    let mesh: SkinnedMesh | null = null;
    gltf.scene.traverse((n) => {
      if (mesh === null && (n as SkinnedMesh).isSkinnedMesh === true) mesh = n as SkinnedMesh;
    });
    const skinned = mesh as SkinnedMesh | null;
    expect(skinned).not.toBeNull();
    expect(skinned!.skeleton.bones.map((b) => b.name).sort()).toEqual([...BONES].sort());
  });

  it("R-27.5: every vertex is bound to the skeleton with a total weight of 1", async () => {
    const bytes = readFileSync(`${DIR}/${id}.glb`);
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buffer, "");
    let checked = 0;
    gltf.scene.traverse((n) => {
      const m = n as SkinnedMesh;
      if (m.isSkinnedMesh !== true) return;
      const w = m.geometry.getAttribute("skinWeight");
      for (let i = 0; i < w.count; i += 1) {
        const total = w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i);
        if (Math.abs(total - 1) > 0.02) expect.fail(`${id} vertex ${i} has total weight ${total}`);
        checked += 1;
      }
    });
    expect(checked).toBeGreaterThan(1000);
  });
});

describe("R-27.16 build shading and seams", () => {
  const RULES = readFileSync("docs/design/01-core-rules.md", "utf8");
  const SCRIPT = readFileSync("tools/models/common.py", "utf8");

  it("R-27.16: the build script's angle and weld distance are the rulebook's", () => {
    const rule = (name: string): number =>
      Number(new RegExp(`\\| \`${name}\` \\| ([0-9.]+) \\|`).exec(RULES)![1]);
    expect(Number(/^SHARP_DEGREES = ([0-9.]+)/m.exec(SCRIPT)![1])).toBe(rule("BUILD_SHARP_DEG"));
    expect(Number(/^SEAM_WELD_M = ([0-9.]+)/m.exec(SCRIPT)![1])).toBe(rule("BUILD_SEAM_WELD_M"));
  });

  it.each([
    ["characters/warrior"],
    ["characters/archer"],
    ["characters/mage"],
    ["bosses/guardian_rootbeast"],
    ["bosses/finalboss_rootheart"],
    ["loot/loot_sword"],
  ])(
    "R-27.16: %s carries split normals: positions shared by vertices with different normals",
    async (path) => {
      const bytes = readFileSync(`public/assets/models/${path}.glb`);
      const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
      const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buffer, "");
      const normals = new Map<string, Set<string>>();
      gltf.scene.traverse((n) => {
        const mesh = n as SkinnedMesh;
        if (mesh.isMesh !== true) return;
        const p = mesh.geometry.getAttribute("position");
        const nr = mesh.geometry.getAttribute("normal");
        for (let i = 0; i < p.count; i += 1) {
          const key = `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
          const set = normals.get(key) ?? new Set<string>();
          set.add(`${nr.getX(i).toFixed(2)},${nr.getY(i).toFixed(2)},${nr.getZ(i).toFixed(2)}`);
          normals.set(key, set);
        }
      });
      const split = [...normals.values()].filter((set) => set.size > 1).length;
      expect(split).toBeGreaterThan(50);
    },
  );
});
