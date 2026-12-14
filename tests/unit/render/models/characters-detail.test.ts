import "../../../setup/images";
import { readFileSync } from "node:fs";
import { BoxGeometry, ShaderLib, SkinnedMesh } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { describe, expect, it } from "vitest";
import { PRES_OUTLINE_WIDTH_M } from "@/render/models";
import { OUTLINE_DEPTH_FACTOR, outlineHull } from "@/render/scene/character-model";
import { createCharacterOutlineMaterial, patchOutlineShader } from "@/render/scene/toon";

/**
 * R-27.5 and R-27.16 for the player-class detail pass (D-552): the triangle cap, the clean
 * shield, the fingers and the eyes, the shield arm's binding, and an outline hull that does not
 * fold. Read from the committed `.glb` files, so nothing here needs WebGL.
 */

const DIR = "public/assets/models/characters";
const CLASSES = ["warrior", "archer", "mage"] as const;
const RULES = readFileSync("docs/design/01-core-rules.md", "utf8");
const rule = (name: string): number =>
  Number(new RegExp(`\\| \`${name}\` \\| ([0-9.]+) \\|`).exec(RULES)![1]);
/** Twice the area, m², below which a triangle's normal is lost in the file's position rounding. */
const SLIVER = rule("BUILD_OUTLINE_SLIVER");
/** The palette slot that holds each class's eyebrows (`tools/models`: `brow`, or `hair` for the Mage). */
const BROW_SLOT = { warrior: "slot_brow", archer: "slot_brow", mage: "slot_hair" } as const;
const slotName = (mesh: SkinnedMesh): string => (mesh.material as { name: string }).name;

async function meshesOf(id: string): Promise<SkinnedMesh[]> {
  const bytes = readFileSync(`${DIR}/${id}.glb`);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const gltf = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buffer, "");
  const out: SkinnedMesh[] = [];
  gltf.scene.traverse((n) => {
    if ((n as SkinnedMesh).isSkinnedMesh === true) out.push(n as SkinnedMesh);
  });
  return out;
}

function triangles(mesh: SkinnedMesh): [number, number, number][] {
  const index = mesh.geometry.getIndex()!;
  const out: [number, number, number][] = [];
  for (let t = 0; t < index.count; t += 3)
    out.push([index.getX(t), index.getX(t + 1), index.getX(t + 2)]);
  return out;
}

/** Built from a textured mesh: its eyes and fingers are painted, not modelled (R-27.5's exception). */
const TEXTURED = "mage";

describe.each(CLASSES)("%s detail (D-552)", (id) => {
  it("R-27.5: the triangle count is under MODEL_PLAYER_TRIANGLES_MAX", async () => {
    let count = 0;
    for (const mesh of await meshesOf(id)) count += triangles(mesh).length;
    expect(count).toBeLessThanOrEqual(rule("MODEL_PLAYER_TRIANGLES_MAX"));
  });

  it("R-27.16: no triangle without area and no repeated face (the shield's torn-mesh defect)", async () => {
    for (const mesh of await meshesOf(id)) {
      const p = mesh.geometry.getAttribute("position");
      const seen = new Set<string>();
      for (const [a, b, c] of triangles(mesh)) {
        const ux = p.getX(b) - p.getX(a);
        const uy = p.getY(b) - p.getY(a);
        const uz = p.getZ(b) - p.getZ(a);
        const vx = p.getX(c) - p.getX(a);
        const vy = p.getY(c) - p.getY(a);
        const vz = p.getZ(c) - p.getZ(a);
        const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
        expect(area, `${id} ${mesh.material}`).toBeGreaterThan(1e-9);
        const key = [a, b, c].sort((x, y) => x - y).join(",");
        expect(seen.has(key), `${id}: repeated face ${key}`).toBe(false);
        seen.add(key);
      }
    }
  });

  it("R-27.16: the outline hull has no folded triangle: each hull triangle faces the way its surface triangle does", async () => {
    let folded = 0;
    let checked = 0;
    for (const mesh of await meshesOf(id)) {
      expect(mesh.geometry.getAttribute("_outline"), `${id}: the _OUTLINE attribute`).toBeDefined();
      const hull = outlineHull(mesh.geometry);
      const p = hull.getAttribute("position");
      const d = hull.getAttribute("outlineDirection");
      const moved = (i: number, k: 0 | 1 | 2): number =>
        (k === 0 ? p.getX(i) : k === 1 ? p.getY(i) : p.getZ(i)) +
        (k === 0 ? d.getX(i) : k === 1 ? d.getY(i) : d.getZ(i)) * PRES_OUTLINE_WIDTH_M;
      const base = (i: number, k: 0 | 1 | 2): number =>
        k === 0 ? p.getX(i) : k === 1 ? p.getY(i) : p.getZ(i);
      const normal = (
        at: (i: number, k: 0 | 1 | 2) => number,
        [a, b, c]: [number, number, number],
      ): number[] => {
        const u = [0, 1, 2].map((k) => at(b, k as 0) - at(a, k as 0));
        const v = [0, 1, 2].map((k) => at(c, k as 0) - at(a, k as 0));
        return [
          u[1]! * v[2]! - u[2]! * v[1]!,
          u[2]! * v[0]! - u[0]! * v[2]!,
          u[0]! * v[1]! - u[1]! * v[0]!,
        ];
      };
      for (const tri of triangles({ geometry: hull } as unknown as SkinnedMesh)) {
        const s = normal(base, tri);
        // the file keeps positions to about a millimetre, so a triangle of under 2e-5 m² (a thin
        // sliver) has no reliable normal: it is not a fold
        if (Math.hypot(s[0]!, s[1]!, s[2]!) < SLIVER) continue;
        const h = normal(moved, tri);
        checked += 1;
        if (s[0]! * h[0]! + s[1]! * h[1]! + s[2]! * h[2]! <= 0) folded += 1;
      }
    }
    expect(checked).toBeGreaterThan(6000);
    expect(folded).toBe(0);
  });

  it.skipIf(id === TEXTURED)(
    "R-27.16: every outline direction is at most one unit long, and the eyes and eyebrows take none",
    async () => {
      const zeroed = new Set<string>();
      for (const mesh of await meshesOf(id)) {
        const o = mesh.geometry.getAttribute("_outline");
        for (let i = 0; i < o.count; i += 1)
          expect(Math.hypot(o.getX(i), o.getY(i), o.getZ(i))).toBeLessThanOrEqual(1.0001);
        if (slotName(mesh) === "slot_eye" || slotName(mesh) === BROW_SLOT[id]) {
          zeroed.add(slotName(mesh));
          expect(o.count, `${id} ${slotName(mesh)}`).toBeGreaterThan(0);
          for (let i = 0; i < o.count; i += 1)
            expect(Math.hypot(o.getX(i), o.getY(i), o.getZ(i))).toBe(0);
        }
      }
      expect([...zeroed].sort()).toEqual(["slot_eye", BROW_SLOT[id]].sort());
    },
  );

  it.skipIf(id === TEXTURED)(
    "R-27.16: the eyes are painted white, iris and pupil (palette slots, no texture)",
    async () => {
      const names = new Set((await meshesOf(id)).map((m) => (m.material as { name: string }).name));
      expect(names.has("slot_eye_white")).toBe(true);
      expect(names.has("slot_eye")).toBe(true);
      const white = (await meshesOf(id)).find(
        (m) => (m.material as { name: string }).name === "slot_eye_white",
      )!;
      expect(triangles(white).length).toBeGreaterThan(30);
    },
  );

  it.skipIf(id === TEXTURED)(
    "R-27.16: each hand keeps at least BUILD_FINGER_TRIS_MIN triangles bound mainly to its finger bones",
    async () => {
      const perSide = { l: 0, r: 0 };
      for (const mesh of await meshesOf(id)) {
        const bones = mesh.skeleton.bones.map((b) => b.name);
        const si = mesh.geometry.getAttribute("skinIndex");
        const sw = mesh.geometry.getAttribute("skinWeight");
        /** "l" or "r" when the vertex's heaviest bone is a finger bone of that hand and holds over half of it. */
        const finger = (i: number): string | null => {
          let best = 0;
          for (let k = 1; k < 4; k += 1)
            if (sw.getComponent(i, k) > sw.getComponent(i, best)) best = k;
          const name = bones[si.getComponent(i, best)]!;
          return sw.getComponent(i, best) > 0.5 &&
            /^(index|middle|ring|pinky|thumb)_0[123]_[lr]$/.test(name)
            ? name.slice(-1)
            : null;
        };
        for (const [a, b, c] of triangles(mesh)) {
          const hand = finger(a);
          if (hand !== null && hand === finger(b) && hand === finger(c))
            perSide[hand as "l" | "r"] += 1;
        }
      }
      expect(perSide.l).toBeGreaterThanOrEqual(rule("BUILD_FINGER_TRIS_MIN"));
      expect(perSide.r).toBeGreaterThanOrEqual(rule("BUILD_FINGER_TRIS_MIN"));
    },
  );
});

describe("the Warrior's shield arm (D-552)", () => {
  it("R-27.2, R-27.16: every vertex beyond the torso on the shield side is bound only to the left arm chain", async () => {
    let checked = 0;
    for (const mesh of await meshesOf("warrior")) {
      const bones = mesh.skeleton.bones.map((b) => b.name);
      const p = mesh.geometry.getAttribute("position");
      const si = mesh.geometry.getAttribute("skinIndex");
      const sw = mesh.geometry.getAttribute("skinWeight");
      for (let i = 0; i < p.count; i += 1) {
        if (p.getX(i) <= 0.28) continue;
        checked += 1;
        for (let k = 0; k < 4; k += 1) {
          if (sw.getComponent(i, k) < 0.02) continue;
          const name = bones[si.getComponent(i, k)]!;
          expect(
            /^(clavicle_l|arm_l|lowerarm_l|hand_l|(index|middle|ring|pinky|thumb)_0[123]_l)$/.test(
              name,
            ),
            `vertex ${i} of ${(mesh.material as { name: string }).name} weighted to ${name}`,
          ).toBe(true);
        }
      }
    }
    expect(checked).toBeGreaterThan(1500);
  });
});

describe("the outline hull of a model without the baked attribute (R-27.16)", () => {
  it("moves along the smoothed unit surface normal, one direction per position", () => {
    const box = new BoxGeometry(1, 1, 1);
    box.deleteAttribute("uv"); // a class mesh carries none (R-27.5)
    const hull = outlineHull(box);
    const d = hull.getAttribute("outlineDirection");
    expect(hull.getAttribute("position").count).toBe(8);
    for (let i = 0; i < d.count; i += 1)
      expect(Math.hypot(d.getX(i), d.getY(i), d.getZ(i))).toBeCloseTo(1, 5);
  });
});

describe("the outline hull pass keeps behind the surface (R-27.16)", () => {
  const compile = (
    depth: number,
  ): { uniforms: Record<string, { value: number }>; vertexShader: string } => {
    const shader = { uniforms: {} as Record<string, { value: number }>, vertexShader: "" };
    shader.vertexShader = ShaderLib.basic!.vertexShader;
    createCharacterOutlineMaterial(0.035, depth).onBeforeCompile(shader as never, null as never);
    return shader;
  };

  it("R-27.16: the patch applies to three's own basic vertex shader: every chunk it replaces is there", () => {
    const stock = ShaderLib.basic!.vertexShader;
    const shader = { uniforms: {}, vertexShader: stock };
    expect(() => patchOutlineShader(shader as never, 0.035, 0.07)).not.toThrow();
    expect(shader.vertexShader).not.toBe(stock);
    expect(shader.vertexShader).toContain("vec3 objectNormal = outlineDirection;");
    expect(shader.vertexShader).toContain("attribute vec3 outlineDirection;");
    expect(shader.vertexShader).toContain("transformed += objectNormal * uOutlineWidth;");
    expect(shader.vertexShader).toContain("mvPosition.z -= uOutlineDepth");
    expect(shader.vertexShader).not.toContain("#include <beginnormal_vertex>");
  });

  it("R-27.16: objectNormal is declared at the top of main, so a plain mesh (a held prop) compiles too", () => {
    const shader = { uniforms: {}, vertexShader: ShaderLib.basic!.vertexShader };
    patchOutlineShader(shader as never, 0.035, 0.07);
    const v = shader.vertexShader;
    const declared = v.indexOf("vec3 objectNormal = outlineDirection;");
    expect(declared).toBeGreaterThan(v.indexOf("void main() {"));
    expect(declared).toBeLessThan(v.indexOf("#include <skinning_vertex>"));
    expect(v.slice(v.indexOf("void main() {"), declared)).not.toContain("#if");
  });

  it("R-27.16: the patch throws, naming the chunk, when a chunk it replaces is missing", () => {
    for (const chunk of [
      "void main() {",
      "#include <beginnormal_vertex>",
      "#include <skinning_vertex>",
      "#include <project_vertex>",
    ]) {
      const shader = {
        uniforms: {},
        vertexShader: ShaderLib.basic!.vertexShader.replace(chunk, ""),
      };
      expect(() => patchOutlineShader(shader as never, 0.035, 0.07), chunk).toThrow(chunk);
    }
  });

  it("R-27.16: the shader moves the hull away from the camera by the uniform, after the skin", () => {
    const shader = compile(0.07);
    expect(shader.uniforms.uOutlineDepth!.value).toBe(0.07);
    expect(shader.vertexShader).toContain("mvPosition.z -= uOutlineDepth");
    expect(shader.vertexShader.indexOf("transformed += objectNormal * uOutlineWidth")).toBeLessThan(
      shader.vertexShader.indexOf("mvPosition.z -= uOutlineDepth"),
    );
  });

  it("R-27.16: the renderer's depth shift is the rulebook's OUTLINE_DEPTH_FACTOR", () => {
    expect(OUTLINE_DEPTH_FACTOR).toBe(rule("OUTLINE_DEPTH_FACTOR"));
  });

  it("R-27.16: a model without a baked outline (a boss) keeps depth 0, so it is drawn as before", () => {
    expect(compile(0).uniforms.uOutlineDepth!.value).toBe(0);
  });
});

describe("the model build's constants and its files (R-27.16)", () => {
  const SCRIPT = readFileSync("tools/models/common.py", "utf8");
  const py = (name: string): number =>
    Number(new RegExp(`^${name} = ([0-9.e-]+)`, "m").exec(SCRIPT)![1]);

  it("R-27.16: the script's outline and finger constants are the rulebook's", () => {
    expect(py("OUTLINE_WIDTH_M")).toBe(PRES_OUTLINE_WIDTH_M);
    expect(py("OUTLINE_SMOOTH_M")).toBe(rule("BUILD_OUTLINE_SMOOTH_M"));
    expect(py("OUTLINE_MIN_COS")).toBe(rule("BUILD_OUTLINE_MIN_COS"));
    expect(py("OUTLINE_CLEARANCE")).toBe(rule("BUILD_OUTLINE_CLEARANCE"));
    expect(py("FINGER_KEY_TOL")).toBe(rule("BUILD_FINGER_KEY_TOL"));
    expect(py("OUTLINE_SLIVER")).toBe(rule("BUILD_OUTLINE_SLIVER"));
    expect(py("CLEAN_MERGE")).toBe(rule("BUILD_CLEAN_MERGE"));
    expect(py("CLEAN_MIN_AREA")).toBe(rule("BUILD_CLEAN_MIN_AREA"));
  });

  it.each(CLASSES)(
    "R-27.16: %s carries no channel that restates the bind pose (no scale channel)",
    (id) => {
      const buf = readFileSync(`${DIR}/${id}.glb`);
      const json = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString("utf8")) as {
        animations: { channels: { target: { path: string } }[] }[];
      };
      for (const anim of json.animations)
        expect(anim.channels.some((c) => c.target.path === "scale")).toBe(false);
    },
  );
});
