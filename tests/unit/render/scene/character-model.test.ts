import { readFileSync } from "node:fs";
import { BackSide, MeshToonMaterial, SkinnedMesh } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { describe, expect, it } from "vitest";
import { summarizeGltf, validateGltfCharacter, type LoadedCharacter } from "@/render/models";
import { createCharacterModel } from "@/render/scene/character-model";
import { createGradientMap } from "@/render/scene/toon";

/** `23` §8, `R-27.4`, `09` §10.9: a committed class model, decoded and dressed for the game. */

async function load(id: string): Promise<LoadedCharacter> {
  const bytes = readFileSync(`public/assets/models/characters/${id}.glb`);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buffer, "");
  return { gltf, summary: summarizeGltf(gltf) };
}

describe.each(["warrior", "archer", "mage"])("%s model", (id) => {
  it("R-27.6: decodes and passes the glTF validator from the loaded scene, not just the file JSON", async () => {
    const character = await load(id);
    expect(validateGltfCharacter(character.summary, { file: id, role: "hero" })).toEqual([]);
  });

  it("09 §10.9: draws through toon materials with an outline hull sharing its skeleton", async () => {
    const model = await createCharacterModel(await load(id), createGradientMap());
    const skinned: SkinnedMesh[] = [];
    model.root.traverse((n) => {
      if ((n as SkinnedMesh).isSkinnedMesh === true) skinned.push(n as SkinnedMesh);
    });
    const hulls = skinned.filter((m) => (m.material as { side?: number }).side === BackSide);
    const bodies = skinned.filter((m) => !hulls.includes(m));
    expect(bodies.length).toBeGreaterThan(0);
    expect(hulls).toHaveLength(bodies.length);
    for (const body of bodies) {
      const mats = Array.isArray(body.material) ? body.material : [body.material];
      expect(mats.every((m) => m instanceof MeshToonMaterial)).toBe(true);
    }
    for (let i = 0; i < bodies.length; i += 1) expect(hulls[i]!.skeleton).toBe(bodies[i]!.skeleton);
    model.dispose();
  });

  it("R-27.4: plays every clip, and a one-shot clip holds its last pose", async () => {
    const model = await createCharacterModel(await load(id), createGradientMap());
    expect([...model.clips].sort()).toEqual(["attack", "cast", "death", "hit", "idle", "move"]);
    for (const clip of model.clips) {
      model.play(clip);
      expect(model.current).toBe(clip);
      for (let i = 0; i < 90; i += 1) model.update(1 / 60);
    }
    model.play("nope");
    expect(model.current).toBe("death");
    model.dispose();
  });

  it("two clones of a model have separate skeletons (no shared pose)", async () => {
    const character = await load(id);
    const a = await createCharacterModel(character, createGradientMap());
    const b = await createCharacterModel(character, createGradientMap());
    a.play("move");
    b.play("idle");
    for (let i = 0; i < 20; i += 1) {
      a.update(1 / 60);
      b.update(1 / 60);
    }
    const skel = (m: typeof a): SkinnedMesh => {
      let found: SkinnedMesh | null = null;
      m.root.traverse((n) => {
        if (found === null && (n as SkinnedMesh).isSkinnedMesh === true) found = n as SkinnedMesh;
      });
      return found!;
    };
    expect(skel(a).skeleton).not.toBe(skel(b).skeleton);
    expect(skel(a).skeleton.bones[0]).not.toBe(skel(b).skeleton.bones[0]);
    a.dispose();
    b.dispose();
  });
});
