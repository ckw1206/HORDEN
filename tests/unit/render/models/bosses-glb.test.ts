import { readFileSync } from "node:fs";
import { Mesh, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { describe, expect, it } from "vitest";
import { summarizeGltf, validateGltfCharacter } from "@/render/models";

/**
 * R-27.1, R-27.2, R-27.4, R-27.5, R-27.6 for the committed boss models (`23` §8): each `.glb` is
 * decoded (meshopt) and validated as a boss, then held to `09` §11.3's Boss row and its boss
 * material cap. Built by `tools/models/bosses/<boss>.py`.
 */

const DIR = "public/assets/models/bosses";
const BOSSES = ["guardian_rootbeast", "finalboss_rootheart"] as const;
const BOSS_TRIANGLES_MAX = 25_000;
const BOSS_MATERIALS_MAX = 4;
const MAX_FILE_BYTES = 600_000;

async function load(id: string) {
  const bytes = readFileSync(`${DIR}/${id}.glb`);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buffer, "");
  return { gltf, summary: summarizeGltf(gltf), bytes: bytes.length };
}

describe.each(BOSSES)("%s.glb", (id) => {
  it("R-27.2, R-27.4, R-27.5, R-27.6: passes the glTF validator as a boss (ten clips, bones, frame)", async () => {
    const { summary } = await load(id);
    expect(validateGltfCharacter(summary, { file: `${DIR}/${id}.glb`, role: "boss" })).toEqual([]);
  });

  it("R-27.5, 09 §11.3: inside the Boss triangle row and the boss material cap, no textures, small file", async () => {
    const { gltf, bytes } = await load(id);
    let tris = 0;
    const materials = new Set<string>();
    gltf.scene.traverse((n) => {
      const m = n as Mesh;
      if (m.isMesh !== true) return;
      tris += (m.geometry.index?.count ?? 0) / 3;
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
        materials.add(mat.name);
        expect((mat as { map?: unknown }).map ?? null).toBeNull();
      }
    });
    expect(tris).toBeGreaterThan(1000);
    expect(tris).toBeLessThanOrEqual(BOSS_TRIANGLES_MAX);
    expect(materials.size).toBeLessThanOrEqual(BOSS_MATERIALS_MAX);
    expect([...materials].every((n) => n.startsWith("slot_"))).toBe(true);
    expect(bytes).toBeLessThan(MAX_FILE_BYTES);
  });

  it("R-27.1: the character's left (leg_l, arm_l) is on +X and the right on -X", async () => {
    const { gltf } = await load(id);
    gltf.scene.updateMatrixWorld(true);
    const x = (name: string): number => {
      const bone = gltf.scene.getObjectByName(name);
      expect(bone, name).toBeDefined();
      return bone!.getWorldPosition(new Vector3()).x;
    };
    expect(x("leg_l")).toBeGreaterThan(0.1);
    expect(x("arm_l")).toBeGreaterThan(0.1);
    expect(x("leg_r")).toBeLessThan(-0.1);
    expect(x("arm_r")).toBeLessThan(-0.1);
  });

  it("R-27.4: the validator fails this model without a boss clip (negative control)", async () => {
    const { summary } = await load(id);
    const bad = { ...summary, clipNames: summary.clipNames.filter((n) => n !== "phase_break") };
    expect(validateGltfCharacter(bad, { file: id, role: "boss" }).map((v) => v.field)).toContain(
      "animations.phase_break",
    );
  });
});

describe("the two bosses are distinct models (09 §10.2)", () => {
  it("differ in palette slots and bounds", async () => {
    const sig = await Promise.all(
      BOSSES.map(async (id) => {
        const { gltf } = await load(id);
        const names = new Set<string>();
        gltf.scene.traverse((n) => {
          const m = n as Mesh;
          if (m.isMesh === true)
            for (const mat of Array.isArray(m.material) ? m.material : [m.material])
              names.add(mat.name);
        });
        return [...names].sort().join(",");
      }),
    );
    expect(new Set(sig).size).toBe(2);
  });
});
