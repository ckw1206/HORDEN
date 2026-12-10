import { readFileSync } from "node:fs";
import { BufferAttribute, Vector3, type SkinnedMesh } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { describe, expect, it } from "vitest";
import { MESH_KIND, type MeshKindId } from "@/core/contracts";
import {
  BAKE_TEXELS_PER_BONE,
  ENEMY_BAKED_CLIPS,
  ENEMY_MODEL_FILES,
  MODEL_BONES_ENEMY_MAX,
  MODEL_ENEMY_FACE_AHEAD_MIN_M,
  MODEL_ENEMY_FILE_BYTES_MAX,
  MODEL_ENEMY_COARSE_TRIANGLES_MAX,
  MODEL_ENEMY_TRIANGLES_MAX,
  MODEL_FOOT_TOL_M,
  PALETTE_HEX,
  PALETTE_LINEAR,
  ALL_LANE_RECIPES,
  GLTF_CLIPS,
  bakeEnemy,
  enemyColliderWidthM,
  summarizeGltf,
  validateEnemyFrame,
  validateEnemyModel,
  validateGltfCharacter,
  type BakedEnemy,
} from "@/render/models";
import { DEMON_DIMS } from "@/render/models/recipes/demons";

/**
 * R-27.17, R-27.18, R-27.1, R-27.2, R-27.4, R-27.5, R-27.6 for the committed enemy models
 * (`23` §8.1): each `.glb` is decoded (meshopt), validated as an enemy and baked, then held to
 * the enemy budgets, its collider (09 §3.4) and the feet-on-the-ground frame in every pose the
 * lane plays. Built by `tools/models/horde.py`.
 */

const DIR = "public/assets/models/enemies";
const LANES = Object.keys(ENEMY_MODEL_FILES).map(Number) as MeshKindId[];

async function load(lane: MeshKindId) {
  const entry = ENEMY_MODEL_FILES[lane]!;
  const file = `${DIR}/${entry.file}.glb`;
  const bytes = readFileSync(file);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buffer, "");
  const summary = summarizeGltf(gltf);
  const materials = new Set<string>();
  gltf.scene.traverse((n) => {
    const m = (n as { material?: { name: string } | { name: string }[] }).material;
    if (m === undefined) return;
    for (const one of Array.isArray(m) ? m : [m]) materials.add(one.name);
  });
  return { file, gltf, summary, bytes: bytes.length, materials: [...materials] };
}

/** Skin the baked body at texture row `row` on the CPU, as the vertex shader does (R-27.18). */
function skinned(baked: BakedEnemy, row: number): Float32Array {
  const tex = baked.boneTexture.image.data as Float32Array;
  const width = baked.boneTexture.image.width;
  const pos = baked.body.getAttribute("position");
  const bones = baked.body.getAttribute("bakeBones");
  const weights = baked.body.getAttribute("bakeWeights");
  const out = new Float32Array(pos.count * 3);
  for (let v = 0; v < pos.count; v += 1) {
    let x = 0;
    let y = 0;
    let z = 0;
    for (let k = 0; k < 4; k += 1) {
      const w = weights.getComponent(v, k);
      if (w === 0) continue;
      const t = (row * width + bones.getComponent(v, k) * BAKE_TEXELS_PER_BONE) * 4;
      const px = pos.getX(v);
      const py = pos.getY(v);
      const pz = pos.getZ(v);
      x += w * (tex[t]! * px + tex[t + 1]! * py + tex[t + 2]! * pz + tex[t + 3]!);
      y += w * (tex[t + 4]! * px + tex[t + 5]! * py + tex[t + 6]! * pz + tex[t + 7]!);
      z += w * (tex[t + 8]! * px + tex[t + 9]! * py + tex[t + 10]! * pz + tex[t + 11]!);
    }
    out[v * 3] = x;
    out[v * 3 + 1] = y;
    out[v * 3 + 2] = z;
  }
  return out;
}

function bounds(points: Float32Array): { min: Vector3; max: Vector3 } {
  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  for (let i = 0; i < points.length; i += 3) {
    min.set(
      Math.min(min.x, points[i]!),
      Math.min(min.y, points[i + 1]!),
      Math.min(min.z, points[i + 2]!),
    );
    max.set(
      Math.max(max.x, points[i]!),
      Math.max(max.y, points[i + 1]!),
      Math.max(max.z, points[i + 2]!),
    );
  }
  return { min, max };
}

describe("the enemy registry (R-27.17)", () => {
  it("names a file for every horde lane and no boss, player or object lane", () => {
    const horde = ALL_LANE_RECIPES.filter(
      (r) =>
        r.id in DEMON_DIMS && r.meshKind !== MESH_KIND.BOSS && r.meshKind !== MESH_KIND.BOSS_FINAL,
    ).map((r) => r.meshKind);
    expect([...LANES].sort((a, b) => a - b)).toEqual([...horde].sort((a, b) => a - b));
    expect(LANES).not.toContain(MESH_KIND.BOSS);
    expect(LANES).not.toContain(MESH_KIND.BOSS_FINAL);
  });

  it("each file is named for its lane's roster id", () => {
    for (const lane of LANES) {
      const recipe = ALL_LANE_RECIPES.find((r) => r.meshKind === lane)!;
      expect(ENEMY_MODEL_FILES[lane]!.file).toBe(recipe.id);
    }
  });
});

describe.each(LANES)("enemy model of lane %i", (lane) => {
  const id = ENEMY_MODEL_FILES[lane]!.file;

  it("R-27.2, R-27.4, R-27.5, R-27.6: passes the glTF validator as an enemy", async () => {
    const { file, summary } = await load(lane);
    expect(validateGltfCharacter(summary, { file, role: "enemy" })).toEqual([]);
    expect(summary.boneNames.length).toBeLessThanOrEqual(MODEL_BONES_ENEMY_MAX);
    for (const clip of GLTF_CLIPS) expect(summary.clipNames).toContain(clip);
  });

  it("R-27.17: bakes inside the triangle, material and file budgets, and the registry states its triangles", async () => {
    const loaded = await load(lane);
    const baked = bakeEnemy(loaded, loaded.file, loaded.bytes, enemyColliderWidthM(id)!);
    expect(baked.triangles.lod0).toBeGreaterThan(baked.triangles.lod1);
    expect(baked.triangles.lod0).toBeLessThanOrEqual(MODEL_ENEMY_TRIANGLES_MAX);
    expect(baked.triangles.lod1).toBeLessThanOrEqual(MODEL_ENEMY_COARSE_TRIANGLES_MAX);
    expect(ENEMY_MODEL_FILES[lane]!.triangles).toEqual(baked.triangles);
    expect(loaded.bytes).toBeLessThanOrEqual(MODEL_ENEMY_FILE_BYTES_MAX);
    expect(loaded.materials.length).toBeGreaterThan(0);
    expect(loaded.materials.every((n) => n.startsWith("slot_"))).toBe(true);
    expect(baked.strideM).toBeGreaterThan(0.2);
    expect(baked.strideM).toBeLessThan(6);
  });

  it("R-27.5: no texture, image or UV set survives in the file", async () => {
    const { gltf } = await load(lane);
    gltf.scene.traverse((n) => {
      const mesh = n as { geometry?: { attributes: Record<string, unknown> }; material?: unknown };
      if (mesh.geometry === undefined) return;
      expect(Object.keys(mesh.geometry.attributes).filter((a) => a.startsWith("uv"))).toEqual([]);
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        expect((m as { map?: unknown }).map ?? null).toBeNull();
      }
    });
  });

  it("R-27.18: every vertex follows at most four bones with a total weight of 1 and a valid index", async () => {
    const loaded = await load(lane);
    const baked = bakeEnemy(loaded, loaded.file, undefined, enemyColliderWidthM(id)!);
    const w = baked.body.getAttribute("bakeWeights");
    const b = baked.body.getAttribute("bakeBones");
    for (const geometry of [baked.body, baked.coarse]) {
      const weights = geometry.getAttribute("bakeWeights");
      const bones = geometry.getAttribute("bakeBones");
      for (let v = 0; v < weights.count; v += 1) {
        let total = 0;
        for (let k = 0; k < 4; k += 1) {
          total += weights.getComponent(v, k);
          expect(bones.getComponent(v, k)).toBeLessThan(baked.bones);
        }
        expect(Math.abs(total - 1)).toBeLessThan(1e-3);
      }
    }
    expect(w.count).toBe(b.count);
  });

  it("R-27.1, 09 §3.4: stands on the ground in idle and move, faces +Z, is at least as wide as its collider and near its height", async () => {
    const loaded = await load(lane);
    const baked = bakeEnemy(loaded, loaded.file, undefined, enemyColliderWidthM(id)!);
    const dims = DEMON_DIMS[id as keyof typeof DEMON_DIMS];
    const idle = bounds(skinned(baked, baked.clips.idle.start));
    expect(Math.abs(idle.min.y)).toBeLessThan(MODEL_FOOT_TOL_M);
    expect(idle.max.y).toBeGreaterThan(dims.h * 0.9);
    expect(idle.max.y).toBeLessThan(dims.h * 1.35);
    expect(idle.max.x - idle.min.x).toBeGreaterThanOrEqual(dims.w);
    // The feet of every pose of the gait stay on the ground; long arms may swing below them.
    const names = (loaded.gltf.scene.getObjectByName("lod0_1") as SkinnedMesh).skeleton.bones.map(
      (b) => b.name,
    );
    const isLeg = (bone: number): boolean => /leg|foot/i.test(names[bone] ?? "");
    const weights = baked.body.getAttribute("bakeWeights");
    const bones = baked.body.getAttribute("bakeBones");
    const move = baked.clips.move;
    for (let f = 0; f < move.frames; f += 2) {
      const pose = skinned(baked, move.start + f);
      let lowestFoot = Infinity;
      let lowest = Infinity;
      for (let v = 0; v < pose.length / 3; v += 1) {
        let top = 0;
        for (let k = 1; k < 4; k += 1) {
          if (weights.getComponent(v, k) > weights.getComponent(v, top)) top = k;
        }
        lowest = Math.min(lowest, pose[v * 3 + 1]!);
        if (isLeg(bones.getComponent(v, top))) lowestFoot = Math.min(lowestFoot, pose[v * 3 + 1]!);
      }
      // A planted foot sits on the ground and a stepping one lifts; the dip is bounded.
      expect(Math.abs(lowestFoot)).toBeLessThan(MODEL_FOOT_TOL_M * 3);
      expect(lowest).toBeGreaterThan(-0.5);
    }
    // Faces +Z: the model's mass sits no further behind the pivot than ahead of it, and the
    // left foot (leg_l) is on +X.
    loaded.gltf.scene.updateMatrixWorld(true);
    const leg = loaded.gltf.scene.getObjectByName("leg_l")!.getWorldPosition(new Vector3());
    const legR = loaded.gltf.scene.getObjectByName("leg_r")!.getWorldPosition(new Vector3());
    expect(leg.x).toBeGreaterThan(0);
    expect(legR.x).toBeLessThan(0);
    expect(idle.max.z).toBeGreaterThan(0.3 * dims.w);
  });

  it("R-27.18: the bake holds distinct poses: move swings, attack reaches, hit recoils, death falls", async () => {
    const loaded = await load(lane);
    const baked = bakeEnemy(loaded, loaded.file, undefined, enemyColliderWidthM(id)!);
    const rest = skinned(baked, baked.clips.idle.start);
    const distance = (a: Float32Array, b: Float32Array): number => {
      let sum = 0;
      for (let i = 0; i < a.length; i += 1) sum += Math.abs(a[i]! - b[i]!);
      return sum / (a.length / 3);
    };
    let swing = 0;
    for (let f = 0; f < baked.clips.move.frames; f += 1) {
      swing = Math.max(swing, distance(rest, skinned(baked, baked.clips.move.start + f)));
    }
    expect(swing).toBeGreaterThan(0.03);
    for (const name of ["attack", "hit", "death"] as const) {
      const clip = baked.clips[name];
      let most = 0;
      for (let f = 0; f < clip.frames; f += 1) {
        most = Math.max(most, distance(rest, skinned(baked, clip.start + f)));
      }
      expect(most, name).toBeGreaterThan(0.03);
    }
    const last = baked.clips.death.start + baked.clips.death.frames - 1;
    expect(distance(rest, skinned(baked, last))).toBeGreaterThan(0.1);
    // Each clip differs from the idle clip frame for frame (the idle clip's last frame holds past
    // its end), so a clip that is the idle clip under another name fails.
    const idle = baked.clips.idle;
    for (const name of ["attack", "hit", "death"] as const) {
      const clip = baked.clips[name];
      let most = 0;
      for (let f = 0; f < clip.frames; f += 1) {
        const same = skinned(baked, idle.start + Math.min(f, idle.frames - 1));
        most = Math.max(most, distance(same, skinned(baked, clip.start + f)));
      }
      expect(most, `${name} against idle, frame for frame`).toBeGreaterThan(0.03);
    }
  });

  it("R-27.18: idle and move close on their first pose; the table covers every row once", async () => {
    const loaded = await load(lane);
    const baked = bakeEnemy(loaded, loaded.file, undefined, enemyColliderWidthM(id)!);
    expect(baked.clips.idle.loop && baked.clips.move.loop).toBe(true);
    expect(baked.clips.attack.loop || baked.clips.hit.loop || baked.clips.death.loop).toBe(false);
    let row = 0;
    for (const name of ENEMY_BAKED_CLIPS) {
      expect(baked.clips[name].start).toBe(row);
      row += baked.clips[name].frames;
    }
    expect(baked.boneTexture.image.height).toBe(row);
    expect(baked.boneTexture.image.width).toBe(baked.bones * BAKE_TEXELS_PER_BONE);
    for (const name of ["idle", "move"] as const) {
      const clip = baked.clips[name];
      let total = 0;
      let previous = skinned(baked, clip.start);
      const first = previous;
      for (let f = 1; f < clip.frames; f += 1) {
        const pose = skinned(baked, clip.start + f);
        for (let i = 0; i < pose.length; i += 1) total += Math.abs(pose[i]! - previous[i]!);
        previous = pose;
      }
      let seam = 0;
      for (let i = 0; i < first.length; i += 1) seam += Math.abs(first[i]! - previous[i]!);
      const step = total / (clip.frames - 1);
      // The seam (last frame to first) is a step of the clip, not a jump.
      expect(seam, name).toBeLessThan(step * 3 + 1e-3);
    }
  });
});

describe("the enemy models are distinct (09 §10.2)", () => {
  it("differ in size, palette and triangles", async () => {
    const seen = new Set<string>();
    for (const lane of LANES) {
      const loaded = await load(lane);
      const baked = bakeEnemy(
        loaded,
        loaded.file,
        undefined,
        enemyColliderWidthM(ENEMY_MODEL_FILES[lane]!.file)!,
      );
      const colors = baked.body.getAttribute("color");
      const slots = new Set<string>();
      for (let v = 0; v < colors.count; v += 1) {
        slots.add(
          `${colors.getX(v).toFixed(3)},${colors.getY(v).toFixed(3)},${colors.getZ(v).toFixed(3)}`,
        );
      }
      seen.add([baked.triangles.lod0, baked.triangles.lod1, [...slots].sort().join("|")].join("/"));
    }
    expect(seen.size).toBe(LANES.length);
  });
});

describe("validateEnemyModel (R-27.17), negative controls", () => {
  const good = {
    lod0Triangles: 1500,
    lod1Triangles: 400,
    materials: 5,
    strideM: 1,
    sameSkeleton: true,
    hasLevels: true,
    bytes: 100_000,
  };
  const fields = (facts: Parameters<typeof validateEnemyModel>[0]): string[] =>
    validateEnemyModel(facts, "x.glb").map((v) => v.field);

  it("passes a conforming model", () => {
    expect(fields(good)).toEqual([]);
  });

  it("names the file, the field and the rule for each way to break it", () => {
    expect(fields({ ...good, lod0Triangles: MODEL_ENEMY_TRIANGLES_MAX + 1 })).toEqual(["lod0"]);
    expect(fields({ ...good, lod1Triangles: MODEL_ENEMY_COARSE_TRIANGLES_MAX + 1 })).toEqual([
      "lod1",
    ]);
    expect(fields({ ...good, lod1Triangles: 1500 })).toContain("lod1");
    expect(fields({ ...good, materials: 11 })).toEqual(["materials"]);
    expect(fields({ ...good, sameSkeleton: false })).toEqual(["lod1"]);
    expect(fields({ ...good, strideM: undefined })).toEqual(["strideM"]);
    expect(fields({ ...good, bytes: MODEL_ENEMY_FILE_BYTES_MAX + 1 })).toEqual(["file"]);
    expect(fields({ ...good, hasLevels: false })).toEqual(["scene"]);
    const [violation] = validateEnemyModel({ ...good, materials: 11 }, "public/x.glb");
    expect(violation).toMatchObject({ file: "public/x.glb", field: "materials", rule: "R-27.17" });
  });
});

describe("validateEnemyModel UV sets and validateEnemyFrame (R-27.17, R-27.5, R-27.1, 09 §3.4)", () => {
  const model = {
    lod0Triangles: 1500,
    lod1Triangles: 400,
    materials: 5,
    strideM: 1,
    sameSkeleton: true,
    hasLevels: true,
    uvMeshes: 0,
  };
  const frame = {
    widthM: 1,
    minY: 0,
    headZ: 0.5,
    leftLegX: 0.2,
    rightLegX: -0.2,
    colliderWidthM: 0.8,
  };
  const fields = (facts: Parameters<typeof validateEnemyFrame>[0]): string[] =>
    validateEnemyFrame(facts, "x.glb").map((v) => v.field);

  it("refuses a UV set and passes a model without one", () => {
    expect(validateEnemyModel(model, "x.glb")).toEqual([]);
    const [violation] = validateEnemyModel({ ...model, uvMeshes: 2 }, "public/x.glb");
    expect(violation).toMatchObject({ file: "public/x.glb", field: "uv", rule: "R-27.17" });
  });

  it("passes a model that stands on the ground, faces +Z and is as wide as its collider", () => {
    expect(fields(frame)).toEqual([]);
    expect(fields({ ...frame, widthM: 0.8 })).toEqual([]);
  });

  it("names the file, the field and the rule for each way to break the frame or the width", () => {
    expect(fields({ ...frame, widthM: 0.79 })).toEqual(["width"]);
    expect(fields({ ...frame, colliderWidthM: undefined as unknown as number })).toEqual(["width"]);
    expect(fields({ ...frame, minY: -0.5 })).toEqual(["frame"]);
    expect(fields({ ...frame, minY: MODEL_FOOT_TOL_M + 0.01 })).toEqual(["frame"]);
    expect(fields({ ...frame, headZ: MODEL_ENEMY_FACE_AHEAD_MIN_M - 0.01 })).toEqual(["frame"]);
    expect(fields({ ...frame, headZ: -0.5 })).toEqual(["frame"]);
    expect(fields({ ...frame, headZ: undefined })).toEqual(["frame"]);
    expect(fields({ ...frame, headZ: MODEL_ENEMY_FACE_AHEAD_MIN_M })).toEqual([]);
    // Each leg clause stands alone: flipping only one leg is refused.
    expect(fields({ ...frame, leftLegX: -0.1 })).toEqual(["frame"]);
    expect(fields({ ...frame, rightLegX: 0.1 })).toEqual(["frame"]);
    expect(fields({ ...frame, leftLegX: -0.2, rightLegX: 0.2 })).toEqual(["frame"]);
    expect(fields({ ...frame, leftLegX: undefined })).toEqual(["frame"]);
    const [violation] = validateEnemyFrame({ ...frame, widthM: 0.1 }, "public/x.glb");
    expect(violation).toMatchObject({ file: "public/x.glb", field: "width", rule: "R-27.17" });
  });

  it("knows the collider width of every horde lane and of no other id", () => {
    for (const lane of LANES) {
      const id = ENEMY_MODEL_FILES[lane]!.file as keyof typeof DEMON_DIMS;
      expect(enemyColliderWidthM(id)).toBe(DEMON_DIMS[id].w);
    }
    expect(enemyColliderWidthM("no_such_lane")).toBeUndefined();
  });
});

describe("bakeEnemy refuses a file that breaks R-27.17 at load", () => {
  const lane = MESH_KIND.ENEMY_BASIC;
  const id = ENEMY_MODEL_FILES[lane]!.file;
  const message = async (
    change: (l: Awaited<ReturnType<typeof load>>) => void,
    bytes?: number,
    collider: number = enemyColliderWidthM(id)!,
  ): Promise<string> => {
    const loaded = await load(lane);
    change(loaded);
    try {
      bakeEnemy(loaded, loaded.file, bytes ?? loaded.bytes, collider);
    } catch (error) {
      return (error as Error).message;
    }
    return "";
  };

  it("passes the committed file with its byte count and collider", async () => {
    expect(await message(() => undefined)).toBe("");
  });

  it("refuses a file over the byte budget", async () => {
    const text = await message(() => undefined, MODEL_ENEMY_FILE_BYTES_MAX + 1);
    expect(text).toContain(": file:");
    expect(text).toContain("R-27.17");
    expect(text).toContain("enemies/basic_crawler.glb");
  });

  it("refuses a model turned 180 or 90 degrees about Y, and every shipped model faces +Z", async () => {
    const turn = (angle: number) => async (): Promise<string> =>
      message(({ gltf }) => {
        // Turn the skinned geometry about Y; the bones, and so the legs, stay where they are.
        gltf.scene.traverse((n) => {
          const mesh = n as SkinnedMesh;
          if (mesh.isSkinnedMesh === true) mesh.geometry.rotateY(angle);
        });
      });
    for (const angle of [Math.PI, Math.PI / 2, -Math.PI / 2]) {
      const text = await turn(angle)();
      expect(text).toContain(": frame:");
      expect(text).toContain("R-27.17");
    }
    expect(await turn(Math.PI)()).toContain("does not face +Z");
    for (const other of LANES) {
      const loaded = await load(other);
      const file = ENEMY_MODEL_FILES[other]!.file;
      expect(() =>
        bakeEnemy(loaded, loaded.file, loaded.bytes, enemyColliderWidthM(file)!),
      ).not.toThrow();
    }
  });

  it("refuses a model with a UV set", async () => {
    const text = await message(({ gltf }) => {
      gltf.scene.traverse((n) => {
        const mesh = n as SkinnedMesh;
        if (mesh.isSkinnedMesh !== true) return;
        const count = mesh.geometry.getAttribute("position").count;
        mesh.geometry.setAttribute("uv", new BufferAttribute(new Float32Array(count * 2), 2));
      });
    });
    expect(text).toContain(": uv:");
    expect(text).toContain("R-27.17");
  });

  it("refuses a model narrower than its collider", async () => {
    const text = await message(() => undefined, undefined, 40);
    expect(text).toContain(": width:");
    expect(text).toContain("R-27.17");
  });

  it("refuses a model facing -Z", async () => {
    const text = await message(({ gltf }) => {
      gltf.scene.rotation.y = Math.PI;
      gltf.scene.updateMatrixWorld(true);
    });
    expect(text).toContain(": frame:");
    expect(text).toContain("R-27.17");
  });
});

/** The size ladder of `23` §8.1: the band each kind's standing height lies in, metres. */
const HEIGHT_BAND: Readonly<Record<string, readonly [number, number]>> = {
  basic_crawler: [1.0, 1.3],
  explosive_bloom: [1.0, 1.3],
  fast_skitter: [0.8, 1.1],
  treasure_imp: [0.8, 1.1],
  tank_bulwark: [1.4, 1.7],
  ranged_spitter: [1.4, 1.7],
  elite_alpha: [1.6, 2.0],
  elite_stormshell: [1.6, 2.0],
};

describe("the enemy models take their colours and sizes from the design (09 §10.8, 23 §8.1)", () => {
  it.each(LANES)("lane %i: every slot is a palette token in that token's colour", async (lane) => {
    const loaded = await load(lane);
    let slots = 0;
    loaded.gltf.scene.traverse((node) => {
      const material = (
        node as { material?: { name: string; color: { r: number; g: number; b: number } } }
      ).material;
      if (material === undefined) return;
      const token = material.name.replace(/^slot_/, "").replace(/[.][0-9]+$/, "");
      expect(token in PALETTE_HEX, material.name).toBe(true);
      expect(token).not.toBe("warning");
      const want = PALETTE_LINEAR[token as keyof typeof PALETTE_LINEAR];
      expect(Math.abs(material.color.r - want[0]), token).toBeLessThan(0.004);
      expect(Math.abs(material.color.g - want[1]), token).toBeLessThan(0.004);
      expect(Math.abs(material.color.b - want[2]), token).toBeLessThan(0.004);
      slots += 1;
    });
    expect(slots).toBeGreaterThan(0);
    expect(loaded.materials.length).toBeLessThanOrEqual(6);
  });

  it.each(LANES)("lane %i: stands inside its band of the size ladder", async (lane) => {
    const id = ENEMY_MODEL_FILES[lane]!.file;
    const loaded = await load(lane);
    const baked = bakeEnemy(loaded, loaded.file, undefined, enemyColliderWidthM(id)!);
    const idle = bounds(skinned(baked, baked.clips.idle.start));
    const [low, high] = HEIGHT_BAND[id]!;
    expect(idle.max.y - idle.min.y).toBeGreaterThanOrEqual(low - 0.005);
    expect(idle.max.y - idle.min.y).toBeLessThanOrEqual(high + 0.005);
  });
});
