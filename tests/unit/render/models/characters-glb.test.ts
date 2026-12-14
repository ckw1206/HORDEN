import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { validateGltfCharacter, type GltfSummary } from "@/render/models";
import { PLAYER_CLIPS, UPPER_BODY_BONES } from "@/render/scene/player-animation";

/**
 * R-27.1, R-27.2, R-27.4, R-27.5, R-27.6 for the shipped player-class models (`23` §8): the
 * committed `.glb` files, read as bytes (a `.glb` is a JSON chunk and a binary chunk), so no
 * WebGL and no decoder is needed. The triangle cap is `MODEL_PLAYER_TRIANGLES_MAX` (R-27.5; the Player row of `09` §11.3 cites it).
 */

const DIR = "public/assets/models/characters";
const CLASSES = ["warrior", "archer", "mage"] as const;
/** `MODEL_PLAYER_TRIANGLES_MAX`, read from the rulebook (R-27.5): the number lives in one place. */
const PLAYER_TRIANGLES_MAX = Number(
  /\| `MODEL_PLAYER_TRIANGLES_MAX` \| ([0-9]+) \|/.exec(
    readFileSync("docs/design/01-core-rules.md", "utf8"),
  )![1],
);
const MAX_FILE_BYTES = 600_000;
/** A class that keeps its base-colour image (R-27.5's exception) and the ceiling its file has. */
const TEXTURED = "mage";
const MAX_TEXTURED_FILE_BYTES = 1_500_000;

interface Gltf {
  nodes: { name?: string; scale?: number[] }[];
  scenes: { nodes: number[] }[];
  skins: { joints: number[] }[];
  animations: { name: string; samplers: { input: number }[] }[];
  accessors: { count: number; min?: number[]; max?: number[] }[];
  meshes: { primitives: { attributes: Record<string, number>; indices?: number }[] }[];
  materials: { name?: string }[];
  images?: unknown[];
  extensionsRequired?: string[];
}

function readGlb(path: string): { json: Gltf; bytes: number } {
  const buf = readFileSync(path);
  expect(buf.readUInt32LE(0), "glTF magic").toBe(0x46546c67);
  const jsonLength = buf.readUInt32LE(12);
  return {
    json: JSON.parse(buf.subarray(20, 20 + jsonLength).toString("utf8")) as Gltf,
    bytes: buf.length,
  };
}

function summarize(json: Gltf): GltfSummary & { triangles: number } {
  let minY = Number.POSITIVE_INFINITY;
  let triangles = 0;
  for (const mesh of json.meshes) {
    for (const prim of mesh.primitives) {
      minY = Math.min(minY, json.accessors[prim.attributes.POSITION!]!.min![1]!);
      triangles += json.accessors[prim.indices!]!.count / 3;
    }
  }
  const root = json.scenes[0]!.nodes.map((i) => json.nodes[i]!);
  const scale = root.find((n) => n.scale !== undefined)?.scale ?? [1, 1, 1];
  return {
    boneNames: json.skins[0]!.joints.map((i) => json.nodes[i]!.name ?? ""),
    clipNames: json.animations.map((a) => a.name),
    minY,
    rootScale: [scale[0]!, scale[1]!, scale[2]!],
    materialCount: json.materials.length,
    triangles,
  };
}

describe.each(CLASSES)("%s.glb — the model standard (23 §8)", (id) => {
  const { json, bytes } = readGlb(`${DIR}/${id}.glb`);
  const summary = summarize(json);

  it("R-27.1, R-27.2, R-27.4, R-27.5, R-27.6: passes the glTF character validator as a hero", () => {
    expect(validateGltfCharacter(summary, { file: `${DIR}/${id}.glb`, role: "hero" })).toEqual([]);
  });

  it("R-27.5: stays inside MODEL_PLAYER_TRIANGLES_MAX, with one skin, no textures but the exception's and slot materials", () => {
    expect(summary.triangles).toBeGreaterThan(3000);
    expect(summary.triangles).toBeLessThanOrEqual(PLAYER_TRIANGLES_MAX);
    expect(json.skins).toHaveLength(1);
    expect(json.images ?? []).toHaveLength(id === TEXTURED ? 1 : 0);
    expect(json.materials.every((m) => m.name?.startsWith("slot_"))).toBe(true);
  });

  it("R-27.5: ships small (meshopt-compressed)", () => {
    expect(json.extensionsRequired).toEqual(["EXT_meshopt_compression"]);
    expect(bytes).toBeLessThan(id === TEXTURED ? MAX_TEXTURED_FILE_BYTES : MAX_FILE_BYTES);
  });

  it("R-27.9, R-27.12, R-27.14: carries the twelve player clips and every bone the layers and the warp turn", () => {
    expect([...summary.clipNames].sort()).toEqual([...PLAYER_CLIPS].sort());
    for (const bone of [...UPPER_BODY_BONES, "pelvis"]) expect(summary.boneNames).toContain(bone);
  });

  it("R-27.9: every clip is a whole number of 30 fps frames long (the file's own times, meshopt aside)", () => {
    for (const animation of json.animations) {
      const end = Math.max(...animation.samplers.map((sm) => json.accessors[sm.input]!.max![0]!));
      const frames = end * 30;
      expect(Math.abs(frames - Math.round(frames)), animation.name).toBeLessThan(0.02);
    }
  });

  it("R-27.2: the validator really fails this model when its head bone is renamed (negative control)", () => {
    const bad = {
      ...summary,
      boneNames: summary.boneNames.map((n) => (n === "head" ? "Head" : n)),
    };
    expect(validateGltfCharacter(bad, { file: id, role: "hero" }).map((v) => v.field)).toContain(
      "skeleton.head",
    );
  });
});

describe("the three classes are distinct models (09 §10.2)", () => {
  it("differ in material slots and size", () => {
    const sets = CLASSES.map((id) => {
      const { json, bytes } = readGlb(`${DIR}/${id}.glb`);
      return JSON.stringify([json.materials.map((m) => m.name).sort(), Math.round(bytes / 5000)]);
    });
    expect(new Set(sets).size).toBe(3);
  });
});
