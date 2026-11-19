import { AnimationClip, Bone, Group } from "three";
import { describe, expect, it } from "vitest";
import {
  GLTF_BOSS_CLIPS,
  GLTF_CLIPS,
  GLTF_PLAYER_CLIPS,
  cloneCharacter,
  summarizeGltf,
  validateGltfCharacter,
  type GltfSummary,
} from "@/render/models";

/** R-27.1, R-27.2, R-27.4, R-27.5, R-27.6 for the glTF tier (`23` §8): the validator the seam runs. */

const GOOD: GltfSummary = {
  boneNames: ["root", "torso", "head", "arm_l", "arm_r", "leg_l", "leg_r"],
  clipNames: [...GLTF_CLIPS, ...GLTF_PLAYER_CLIPS],
  minY: 0,
  rootScale: [1, 1, 1],
};
const FILE = "public/assets/models/hero.glb";

const rules = (summary: GltfSummary, role: "enemy" | "hero" | "boss" = "hero"): string[] =>
  validateGltfCharacter(summary, { file: FILE, role }).map((v) => `${v.field}|${v.rule}`);

describe("validateGltfCharacter", () => {
  it("R-27.6: accepts a conforming hero and enemy (good input passes)", () => {
    expect(rules(GOOD)).toEqual([]);
    expect(rules(GOOD, "enemy")).toEqual([]);
  });

  it("R-27.9: a player class also needs the six locomotion clips; an enemy does not", () => {
    const bare = { ...GOOD, clipNames: [...GLTF_CLIPS] };
    expect(rules(bare, "hero")).toEqual(GLTF_PLAYER_CLIPS.map((c) => `animations.${c}|R-27.4`));
    expect(rules(bare, "enemy")).toEqual([]);
  });

  it("R-27.4: a boss also needs the four boss clips", () => {
    expect(rules(GOOD, "boss")).toEqual(GLTF_BOSS_CLIPS.map((c) => `animations.${c}|R-27.4`));
    expect(rules({ ...GOOD, clipNames: [...GLTF_CLIPS, ...GLTF_BOSS_CLIPS] }, "boss")).toEqual([]);
  });

  it.each([
    [
      "a missing clip",
      { ...GOOD, clipNames: GLTF_CLIPS.filter((c) => c !== "cast") },
      "animations.cast|R-27.4",
    ],
    ["a duplicated clip", { ...GOOD, clipNames: [...GLTF_CLIPS, "hit"] }, "animations.hit|R-27.4"],
    [
      "no head bone",
      { ...GOOD, boneNames: GOOD.boneNames.filter((b) => b !== "head") },
      "skeleton.head|R-27.6",
    ],
    [
      "a lone arm",
      { ...GOOD, boneNames: GOOD.boneNames.filter((b) => b !== "arm_r") },
      "skeleton.arm_l|R-27.6",
    ],
    ["too many materials", { ...GOOD, materialCount: 11 }, "materials|R-27.5"],
    ["feet off the ground", { ...GOOD, minY: 0.4 }, "scene|R-27.1"],
    ["a scaled root", { ...GOOD, rootScale: [1, 100, 1] as const }, "scene.scale|R-27.1"],
  ] as const)(
    "R-27.1, R-27.2, R-27.4, R-27.6: rejects %s, naming the file, the field and the rule",
    (_n, summary, expected) => {
      const found = validateGltfCharacter(summary, { file: FILE, role: "hero" });
      expect(found.map((v) => `${v.field}|${v.rule}`)).toContain(expected);
      expect(found.every((v) => v.file === FILE)).toBe(true);
    },
  );

  it("R-27.5: holds an enemy to the smaller bone budget and a hero to the larger", () => {
    const many = (n: number): GltfSummary => ({
      ...GOOD,
      boneNames: [...GOOD.boneNames, ...Array.from({ length: n }, (_, i) => `extra_${i}`)],
    });
    expect(rules(many(40 - GOOD.boneNames.length), "enemy")).toEqual([]);
    expect(rules(many(41 - GOOD.boneNames.length), "enemy")).toEqual(["skeleton|R-27.5"]);
    expect(rules(many(80 - GOOD.boneNames.length), "hero")).toEqual([]);
    expect(rules(many(81 - GOOD.boneNames.length), "hero")).toEqual(["skeleton|R-27.5"]);
  });
});

describe("summarizeGltf and cloneCharacter", () => {
  function tree(): Group {
    const scene = new Group();
    for (const name of GOOD.boneNames) {
      const bone = new Bone();
      bone.name = name;
      scene.add(bone);
    }
    return scene;
  }
  const clipNames = [...GLTF_CLIPS, ...GLTF_PLAYER_CLIPS];
  const clips = clipNames.map((name) => new AnimationClip(name, 1, []));

  it("R-27.1, R-27.2: reads the bone names, the clip names and the frame", () => {
    const summary = summarizeGltf({ scene: tree(), animations: clips });
    expect(summary.boneNames).toEqual(GOOD.boneNames);
    expect(summary.clipNames).toEqual(clipNames);
    expect(summary.rootScale).toEqual([1, 1, 1]);
    expect(validateGltfCharacter(summary, { file: FILE, role: "hero" })).toEqual([]);
  });

  it("clones a character into a separate object tree", async () => {
    const scene = tree();
    const copy = await cloneCharacter({
      gltf: { scene, animations: clips },
      summary: GOOD,
    });
    expect(copy).not.toBe(scene);
    expect(copy.children.map((c) => c.name)).toEqual(GOOD.boneNames);
  });
});
