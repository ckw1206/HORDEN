import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAP_DEFS } from "@/content/maps";
import {
  NATURE_KIND_BASE,
  NATURE_PROPS,
  natureDrawCalls,
  PALETTE_HEX,
  PALETTE_LINEAR,
  type NatureProp,
} from "@/render/models";
import {
  MODEL_FOOT_TOL_M,
  MODEL_GLTF_MATERIALS_MAX,
  MODEL_PROP_BYTES_MAX,
  MODEL_PROP_DRAWS_MAX,
  MODEL_PROP_SET_MAX,
  MODEL_PROP_SET_MIN,
  MODEL_PROP_TRIANGLES_MAX,
} from "@/render/models/joints";

/** R-27.8: the committed imported props, read as bytes (`23` §11). */

const DIR = "public/assets/models/props";

interface Gltf {
  accessors: { count: number; min?: number[]; max?: number[] }[];
  meshes: { primitives: { attributes: Record<string, number>; indices?: number }[] }[];
  materials: { name?: string; pbrMetallicRoughness?: { baseColorFactor?: number[] } }[];
  skins?: unknown[];
  animations?: unknown[];
  images?: unknown[];
  textures?: unknown[];
}

function read(id: string): { json: Gltf; bytes: number } {
  const buf = readFileSync(`${DIR}/${id}.glb`);
  expect(buf.readUInt32LE(0)).toBe(0x46546c67);
  const length = buf.readUInt32LE(12);
  return {
    json: JSON.parse(buf.subarray(20, 20 + length).toString("utf8")) as Gltf,
    bytes: buf.length,
  };
}

const all: [string, NatureProp][] = Object.entries(NATURE_PROPS).flatMap(([map, props]) =>
  props.map((p): [string, NatureProp] => [`${map}/${p.id}`, p]),
);

describe.each(all)("imported prop %s", (_name, prop) => {
  const { json, bytes } = read(prop.id);
  const prims = json.meshes.flatMap((m) => m.primitives);
  const triangles = prims.reduce((n, p) => n + json.accessors[p.indices!]!.count / 3, 0);

  it("R-27.8: its recorded triangle count is the file's, inside the bound, with no textures, skin or clips", () => {
    expect(triangles).toBe(prop.triangles);
    expect(triangles).toBeGreaterThan(0);
    expect(triangles).toBeLessThanOrEqual(MODEL_PROP_TRIANGLES_MAX);
    expect(bytes).toBeLessThan(MODEL_PROP_BYTES_MAX);
    expect(json.skins ?? []).toHaveLength(0);
    expect(json.animations ?? []).toHaveLength(0);
    expect(json.images ?? []).toHaveLength(0);
    expect(json.textures ?? []).toHaveLength(0);
  });

  it("R-27.8: every material is a palette slot and carries that token's colour", () => {
    expect(json.materials.length).toBeGreaterThan(0);
    expect(json.materials.length).toBeLessThanOrEqual(MODEL_GLTF_MATERIALS_MAX);
    for (const m of json.materials) {
      const token = m.name?.replace(/^slot_/, "").replace(/\.\d+$/, "") ?? "";
      expect(m.name?.startsWith("slot_"), m.name).toBe(true);
      expect(token in PALETTE_HEX, token).toBe(true);
      const rgb = PALETTE_LINEAR[token as keyof typeof PALETTE_LINEAR];
      const got = m.pbrMetallicRoughness?.baseColorFactor ?? [];
      for (let i = 0; i < 3; i += 1)
        expect(Math.abs(got[i]! - rgb[i]!), `${token}[${i}]`).toBeLessThan(0.004);
    }
  });

  it("R-27.8: the pivot is the base centre", () => {
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (const p of prims) {
      const a = json.accessors[p.attributes.POSITION!]!;
      for (let i = 0; i < 3; i += 1) {
        lo[i] = Math.min(lo[i]!, a.min![i]!);
        hi[i] = Math.max(hi[i]!, a.max![i]!);
      }
    }
    expect(Math.abs(lo[1]!)).toBeLessThanOrEqual(MODEL_FOOT_TOL_M);
    expect(Math.abs((lo[0]! + hi[0]!) / 2)).toBeLessThanOrEqual(MODEL_FOOT_TOL_M);
    expect(Math.abs((lo[2]! + hi[2]!) / 2)).toBeLessThanOrEqual(MODEL_FOOT_TOL_M);
    // A prop is a few metres at most, so a unit mistake (a centimetre or a 100 m file) fails here.
    expect(Math.max(...hi.map((h, i) => h - lo[i]!))).toBeGreaterThan(0.3);
    expect(Math.max(...hi.map((h, i) => h - lo[i]!))).toBeLessThan(8);
  });
});

describe("the imported prop registry", () => {
  it("R-27.8: every key is a shipped map and each set is inside the set and draw-call bounds", () => {
    const ids = MAP_DEFS.map((m) => m.id);
    expect(Object.keys(NATURE_PROPS).sort()).toEqual([...ids].sort());
    for (const [map, props] of Object.entries(NATURE_PROPS)) {
      expect(props.length, map).toBeGreaterThanOrEqual(MODEL_PROP_SET_MIN);
      expect(props.length, map).toBeLessThanOrEqual(MODEL_PROP_SET_MAX);
      expect(natureDrawCalls(map), map).toBeLessThanOrEqual(MODEL_PROP_DRAWS_MAX);
      expect(new Set(props.map((p) => p.id)).size, map).toBe(props.length);
      for (const p of props) {
        expect(p.count, p.id).toBeGreaterThan(0);
        expect(p.minScale, p.id).toBeGreaterThan(0);
        expect(p.maxScale, p.id).toBeGreaterThanOrEqual(p.minScale);
      }
    }
  });

  it("R-27.8: no committed file is outside the registry, and the provenance record is there", () => {
    const registered = new Set(all.map(([, p]) => `${p.id}.glb`));
    const files = readdirSync(DIR).filter((f) => f.endsWith(".glb"));
    expect(files.sort()).toEqual([...registered].sort());
    for (const f of ["LICENSE.txt", "SOURCE.md"]) expect(existsSync(`${DIR}/${f}`), f).toBe(true);
    expect(readFileSync(`${DIR}/LICENSE.txt`, "utf8")).toContain("Creative Commons Zero");
    expect(readFileSync(`${DIR}/SOURCE.md`, "utf8")).toContain(
      "https://kenney.nl/assets/nature-kit",
    );
    const total = files.reduce((n, f) => n + statSync(`${DIR}/${f}`).size, 0);
    expect(total).toBeLessThan(150_000);
  });

  it("the hash streams of the sets do not overlap each other or the code-built kinds", () => {
    const used: number[] = [];
    for (const [map, props] of Object.entries(NATURE_PROPS)) {
      for (let i = 0; i < props.length; i += 1) used.push(NATURE_KIND_BASE[map]! + i);
    }
    expect(new Set(used).size).toBe(used.length);
    expect(Math.min(...used)).toBeGreaterThanOrEqual(8);
  });
});
