import "../../../setup/images";
import { readFileSync } from "node:fs";
import { AnimationMixer, Group, Object3D, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { describe, expect, it } from "vitest";
import { HELD_PROPS, attachHeldProp } from "@/render/models";

/** A held weapon ships as its own file and rides one bone (`23` §8). */
const DIR = "public/assets/models/characters";

function json(file: string): {
  nodes: { name?: string }[];
  accessors: { count: number }[];
  meshes: { primitives: { indices: number }[] }[];
  materials: { name: string }[];
  images?: unknown[];
} {
  const buf = readFileSync(`${DIR}/${file}`);
  return JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString("utf8")) as never;
}

const triangles = (file: string): number => {
  const g = json(file);
  return g.meshes
    .flatMap((m) => m.primitives)
    .reduce((n, p) => n + g.accessors[p.indices]!.count / 3, 0);
};

describe("held props", () => {
  it.each(Object.entries(HELD_PROPS))("%s: the prop file fits the class file", (name, held) => {
    expect(json(name).nodes.map((n) => n.name)).toContain(held.bone);
    const prop = json(held.file);
    expect(prop.images ?? []).toHaveLength(0);
    expect(prop.materials.every((m) => m.name.startsWith("slot_"))).toBe(true);
    const cap = /\| `MODEL_PLAYER_TRIANGLES_MAX` \| ([0-9]+) \|/.exec(
      readFileSync("docs/design/01-core-rules.md", "utf8"),
    )![1];
    // R-27.5: the cap covers a player class with all its pieces and gear
    expect(triangles(name) + triangles(held.file)).toBeLessThanOrEqual(Number(cap));
  });

  it("hangs the prop from the bone, its head along the grip's up", () => {
    const character = new Group();
    const bone = new Object3D();
    bone.name = "hand_r";
    character.add(bone);
    const prop = new Object3D();
    const held = HELD_PROPS["mage.glb"]!;
    attachHeldProp(character, prop, held);
    expect(prop.parent).toBe(bone);
    character.updateMatrixWorld(true);
    const up = new Vector3(0, 1, 0).transformDirection(prop.matrixWorld);
    expect(up.distanceTo(new Vector3(...held.up).normalize())).toBeCloseTo(0, 6);
  });

  // clip, the fraction of it looked at, the least the gem's direction points forward (+Z)
  it.each([
    ["idle", 0, 0.8],
    ["walk", 0.25, 0.7],
    ["move", 0.25, 0.7],
    ["move", 0.75, 0.7],
    ["sprint", 0.5, 0.6],
    ["attack", 0.6, 0.9],
    ["cast", 0.65, 0.85],
  ])("the Mage's gem points forward: %s at %f", async (clip, at, least) => {
    const buf = readFileSync(`${DIR}/mage.glb`);
    const bytes = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer;
    const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes, "");
    const prop = new Object3D();
    attachHeldProp(gltf.scene, prop, HELD_PROPS["mage.glb"]!);
    const mixer = new AnimationMixer(gltf.scene);
    const animation = gltf.animations.find((a) => a.name === clip)!;
    mixer.clipAction(animation).play();
    mixer.update(animation.duration * at);
    gltf.scene.updateMatrixWorld(true);
    expect(new Vector3(0, 1, 0).transformDirection(prop.matrixWorld).z).toBeGreaterThan(least);
  });

  it("throws when the model has no such bone", () => {
    expect(() => attachHeldProp(new Group(), new Object3D(), HELD_PROPS["mage.glb"]!)).toThrow(
      "hand_r",
    );
  });
});

describe("the Mage's texture", () => {
  it("R-27.5: the embedded image is a whole JPEG (a repacked file keeps its image bytes)", () => {
    const buf = readFileSync(`${DIR}/mage.glb`);
    const jsonLength = buf.readUInt32LE(12);
    const gltf = JSON.parse(buf.subarray(20, 20 + jsonLength).toString("utf8")) as {
      images: { bufferView: number }[];
      bufferViews: { byteOffset?: number; byteLength: number }[];
    };
    const view = gltf.bufferViews[gltf.images[0]!.bufferView]!;
    const start = 28 + jsonLength + (view.byteOffset ?? 0);
    const image = buf.subarray(start, start + view.byteLength);
    expect([...image.subarray(0, 2)]).toEqual([0xff, 0xd8]);
    expect([...image.subarray(-2)]).toEqual([0xff, 0xd9]);
  });
});
