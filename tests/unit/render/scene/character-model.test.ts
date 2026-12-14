import "../../../setup/images";
import { readFileSync } from "node:fs";
import { BackSide, MeshToonMaterial, Quaternion, ShaderLib, SkinnedMesh, Vector3 } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { describe, expect, it } from "vitest";
import {
  PRES_OUTLINE_WIDTH_M,
  summarizeGltf,
  validateGltfCharacter,
  type LoadedCharacter,
} from "@/render/models";
import {
  OUTLINE_DEPTH_FACTOR,
  createCharacterModel,
  type CharacterModel,
} from "@/render/scene/character-model";
import {
  ANIM_JOG_CYCLE_M,
  ANIM_STRIDE_SCALE,
  ANIM_WALK_CYCLE_M,
  PLAYER_CLIPS,
  createPlayerAnimator,
  SLOT_COUNT,
  slotClip,
  slotIsUpper,
} from "@/render/scene/player-animation";
import { createGradientMap } from "@/render/scene/toon";

/** `23` §8, `R-27.4`, `09` §10.9: a committed class model, decoded and dressed for the game. */

async function load(id: string, dir = "characters"): Promise<LoadedCharacter> {
  const bytes = readFileSync(`public/assets/models/${dir}/${id}.glb`);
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
    expect([...model.clips].sort()).toEqual([...PLAYER_CLIPS].sort());
    for (const clip of model.clips) {
      model.play(clip);
      expect(model.current).toBe(clip);
      for (let i = 0; i < 90; i += 1) model.update(1 / 60);
    }
    const last = model.current;
    model.play("nope");
    expect(model.current).toBe(last);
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

/** The `uOutlineDepth` and `uOutlineWidth` an outline material compiles with. */
function outlineUniforms(material: unknown): { depth: number; width: number } {
  const shader = {
    uniforms: {} as Record<string, { value: number }>,
    vertexShader: ShaderLib.basic!.vertexShader,
  };
  (material as { onBeforeCompile(s: unknown, r: unknown): void }).onBeforeCompile(shader, null);
  return {
    depth: shader.uniforms.uOutlineDepth!.value,
    width: shader.uniforms.uOutlineWidth!.value,
  };
}

/** The outline hulls (back-face meshes) of a model, and its surface meshes. */
function partsOf(model: CharacterModel): { hulls: SkinnedMesh[]; bodies: SkinnedMesh[] } {
  const hulls: SkinnedMesh[] = [];
  const bodies: SkinnedMesh[] = [];
  model.root.traverse((n) => {
    const mesh = n as SkinnedMesh;
    if (mesh.isSkinnedMesh !== true) return;
    ((mesh.material as { side?: number }).side === BackSide ? hulls : bodies).push(mesh);
  });
  return { hulls, bodies };
}

describe.each(["warrior", "archer", "mage"])("%s hull (R-27.16)", (id) => {
  it("R-27.16: every hull is drawn OUTLINE_DEPTH_FACTOR outline widths behind the surface, and the surface drops the outline direction", async () => {
    const model = await createCharacterModel(await load(id), createGradientMap());
    const { hulls, bodies } = partsOf(model);
    expect(hulls.length).toBeGreaterThan(0);
    for (const hull of hulls) {
      const u = outlineUniforms(hull.material);
      expect(u.width).toBe(PRES_OUTLINE_WIDTH_M);
      expect(u.depth).toBe(PRES_OUTLINE_WIDTH_M * OUTLINE_DEPTH_FACTOR);
      expect(hull.geometry.getAttribute("outlineDirection")).toBeDefined();
    }
    for (const body of bodies) expect(body.geometry.getAttribute("_outline")).toBeUndefined();
    model.dispose();
  });

  it("R-27.16: a second model from the same loaded file still builds its baked hull", async () => {
    const character = await load(id);
    (await createCharacterModel(character, createGradientMap())).dispose();
    const second = await createCharacterModel(character, createGradientMap());
    for (const hull of partsOf(second).hulls)
      expect(outlineUniforms(hull.material).depth).toBe(
        PRES_OUTLINE_WIDTH_M * OUTLINE_DEPTH_FACTOR,
      );
    second.dispose();
  });
});

describe("clone disposal (R-27.16)", () => {
  it("R-27.16: disposing one model leaves the surface geometry of a sibling from the same file alive", async () => {
    const character = await load("warrior");
    const a = await createCharacterModel(character, createGradientMap());
    const b = await createCharacterModel(character, createGradientMap());
    let disposed = 0;
    for (const body of partsOf(b).bodies)
      body.geometry.addEventListener("dispose", () => (disposed += 1));
    a.dispose();
    expect(disposed).toBe(0);
    b.dispose();
  });
});

describe.each(["guardian_rootbeast", "finalboss_rootheart"])("%s hull (R-27.16)", (id) => {
  it("R-27.16: a boss has no baked outline, so its hulls take no depth shift", async () => {
    const model = await createCharacterModel(await load(id, "bosses"), createGradientMap());
    const { hulls } = partsOf(model);
    expect(hulls.length).toBeGreaterThan(0);
    for (const hull of hulls) {
      const u = outlineUniforms(hull.material);
      expect(u.width).toBe(PRES_OUTLINE_WIDTH_M);
      expect(u.depth).toBe(0);
    }
    model.dispose();
  });
});

/** One slot's weight set to 1 for `clip` (both body halves), the rest 0, at time `t`. */
function poseClip(model: CharacterModel, clip: string, t: number): void {
  const weights = new Float64Array(SLOT_COUNT);
  const times = new Float64Array(SLOT_COUNT).fill(t);
  for (let i = 0; i < SLOT_COUNT; i += 1) if (slotClip(i) === clip) weights[i] = 1;
  model.rig!.pose(weights, times);
  model.update(0);
  model.root.updateMatrixWorld(true);
}

const worldQ = (model: CharacterModel, bone: string): Quaternion =>
  model.root.getObjectByName(bone)!.getWorldQuaternion(new Quaternion());

describe.each(["warrior", "archer", "mage"])(
  "%s model: the player clips (R-27.9 to R-27.14)",
  (id) => {
    it("R-27.9: carries every player clip, each a whole number of 30 fps frames", async () => {
      const model = await createCharacterModel(await load(id), createGradientMap());
      expect(model.rig).toBeDefined();
      for (const clip of PLAYER_CLIPS) {
        const frames = model.clipSeconds!.get(clip)! * 30;
        expect(Math.abs(frames - Math.round(frames)), clip).toBeLessThan(0.02); // meshopt rounds the times
      }
      model.dispose();
    });

    it("R-27.9: a looping clip ends on its first pose, every track, to the bit", async () => {
      const { gltf } = await load(id);
      for (const name of ["idle", "move", "walk", "sprint", "jump_loop"]) {
        const clip = gltf.animations.find((a) => a.name === name)!;
        expect(clip.tracks.length, name).toBeGreaterThan(0);
        for (const track of clip.tracks) {
          const size = track.getValueSize();
          const v = track.values;
          for (let k = 0; k < size; k += 1) {
            expect(v[v.length - size + k], `${name} ${track.name}`).toBe(v[k]);
          }
        }
      }
    });

    it("R-27.14: the upper slots move the upper body only and the lower slots never touch it", async () => {
      const a = await createCharacterModel(await load(id), createGradientMap());
      const b = await createCharacterModel(await load(id), createGradientMap());
      // a: the idle on every bone. b: the idle on the legs and the attack on the upper body.
      poseClip(a, "idle", 0.3);
      const w = new Float64Array(SLOT_COUNT);
      const t = new Float64Array(SLOT_COUNT).fill(0.3);
      for (let i = 0; i < SLOT_COUNT; i += 1) {
        if (slotClip(i) === "idle" && !slotIsUpper(i)) w[i] = 1;
        if (slotClip(i) === "attack") w[i] = 1;
      }
      b.rig!.pose(w, t);
      b.update(0);
      b.root.updateMatrixWorld(true);
      for (const bone of ["pelvis", "leg_l", "calf_r", "foot_l"]) {
        expect(worldQ(a, bone).angleTo(worldQ(b, bone)), bone).toBeLessThan(2e-3);
      }
      const moved = ["spine_03", "arm_r", "hand_l"].map((bone) =>
        worldQ(a, bone).angleTo(worldQ(b, bone)),
      );
      expect(Math.max(...moved)).toBeGreaterThan(0.05);
      a.dispose();
      b.dispose();
    });

    it("R-27.12: the warp turns the hips and keeps the chest facing where it was", async () => {
      const model = await createCharacterModel(await load(id), createGradientMap());
      poseClip(model, "move", 0.2);
      const chest = worldQ(model, "spine_03");
      const hips = worldQ(model, "pelvis");
      const yaw = 1.2;
      model.rig!.warp(yaw, [-0.3 * yaw, -0.35 * yaw, -0.35 * yaw]);
      model.root.updateMatrixWorld(true);
      expect(worldQ(model, "pelvis").angleTo(hips)).toBeGreaterThan(1.1);
      expect(worldQ(model, "pelvis").angleTo(hips)).toBeLessThan(1.3);
      expect(worldQ(model, "spine_03").angleTo(chest)).toBeLessThan(2e-3);
      model.dispose();
    });

    it("R-27.12: strafing for a second keeps the chest where the unwarped animation puts it and the hips turned, frame after frame (the twist does not build up)", async () => {
      const character = await load(id);
      const warped = await createCharacterModel(character, createGradientMap());
      const plain = await createCharacterModel(character, createGradientMap());
      const anim = createPlayerAnimator(warped.clipSeconds!);
      const frame = { x: 0, y: 0, z: 0, rotY: 0, grounded: true };
      for (let i = 0; i < 90; i += 1) {
        frame.x -= 0.1; // 6 m/s toward -X while an attack along +Z holds the facing (R-27.20)
        anim.cueAction("attack", 0);
        anim.step(frame, 1 / 60);
        for (const m of [warped, plain]) {
          m.rig!.pose(anim.weights, anim.times);
          m.update(1 / 60);
        }
        warped.rig!.warp(anim.pelvisYaw, anim.spineYaw);
        for (const m of [warped, plain]) m.root.updateMatrixWorld(true);
        if (i > 60) {
          expect(
            worldQ(warped, "spine_03").angleTo(worldQ(plain, "spine_03")),
            `chest ${i}`,
          ).toBeLessThan(0.05);
          expect(
            worldQ(warped, "pelvis").angleTo(worldQ(plain, "pelvis")),
            `hips ${i}`,
          ).toBeGreaterThan(1.2);
        }
      }
      warped.dispose();
      plain.dispose();
    });

    it.each([
      ["walk", ANIM_WALK_CYCLE_M / (40 / 30), 0.03, 0.1],
      ["move", ANIM_JOG_CYCLE_M / (28 / 30), 0.07, 0.03],
    ])(
      "R-27.10: the %s's planted foot moves back against the hips at the library's stride speed (%f m/s) times ANIM_STRIDE_SCALE",
      async (clip, libraryMps, plantedBand, tolerance) => {
        const model = await createCharacterModel(await load(id), createGradientMap());
        const frames = Math.round(model.clipSeconds!.get(clip)! * 30);
        const foot = new Vector3();
        const hips = new Vector3();
        const samples: { y: number; z: number }[] = [];
        for (let i = 0; i < frames; i += 1) {
          poseClip(model, clip, i / 30);
          model.root.getObjectByName("foot_l")!.getWorldPosition(foot);
          model.root.getObjectByName("pelvis")!.getWorldPosition(hips);
          samples.push({ y: foot.y, z: foot.z - hips.z });
        }
        const lowest = Math.min(...samples.map((q) => q.y));
        const speeds: number[] = [];
        for (let i = 0; i + 1 < frames; i += 1) {
          const a = samples[i]!;
          const b = samples[i + 1]!;
          if (a.y < lowest + plantedBand && b.y < lowest + plantedBand)
            speeds.push((a.z - b.z) * 30);
        }
        expect(speeds.length).toBeGreaterThan(0);
        const mean = speeds.reduce((x, y) => x + y, 0) / speeds.length;
        const expected = libraryMps * ANIM_STRIDE_SCALE;
        expect(Math.abs(mean - expected) / expected).toBeLessThan(tolerance);
        model.dispose();
      },
    );
  },
);
