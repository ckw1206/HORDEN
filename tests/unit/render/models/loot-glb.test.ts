import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LOOT_ITEM_FILES, lootItemKey } from "@/render/models";
import { MODEL_GLTF_MATERIALS_MAX, MODEL_LOOT_TRIANGLES_MAX } from "@/render/models/joints";

/** R-27.5 for the loot-drop meshes (`23` §8): the committed files, read as bytes. */

const DIR = "public/assets/models/loot";

interface Gltf {
  accessors: { count: number; min?: number[]; max?: number[] }[];
  meshes: { primitives: { attributes: Record<string, number>; indices?: number }[] }[];
  materials: { name?: string }[];
  skins?: unknown[];
  animations?: unknown[];
  images?: unknown[];
}

function read(file: string): { json: Gltf; bytes: number } {
  const buf = readFileSync(`${DIR}/${file}.glb`);
  expect(buf.readUInt32LE(0)).toBe(0x46546c67);
  const length = buf.readUInt32LE(12);
  return {
    json: JSON.parse(buf.subarray(20, 20 + length).toString("utf8")) as Gltf,
    bytes: buf.length,
  };
}

describe.each(Object.entries(LOOT_ITEM_FILES))("loot mesh %s", (_key, file) => {
  const { json, bytes } = read(file);
  const prims = json.meshes.flatMap((m) => m.primitives);

  it("R-27.5: stays inside the loot triangle bound, with palette-slot materials and no skin or textures", () => {
    const triangles = prims.reduce((n, p) => n + json.accessors[p.indices!]!.count / 3, 0);
    expect(triangles).toBeGreaterThan(50);
    expect(triangles).toBeLessThanOrEqual(MODEL_LOOT_TRIANGLES_MAX);
    expect(json.materials.length).toBeLessThanOrEqual(MODEL_GLTF_MATERIALS_MAX);
    expect(json.materials.every((m) => m.name?.startsWith("slot_"))).toBe(true);
    expect(json.skins ?? []).toHaveLength(0);
    expect(json.animations ?? []).toHaveLength(0);
    expect(json.images ?? []).toHaveLength(0);
    expect(bytes).toBeLessThan(40_000);
  });

  it("09 section 11.11: is centred on its pivot, like every pickup", () => {
    const lo = [Infinity, Infinity, Infinity];
    const hi = [-Infinity, -Infinity, -Infinity];
    for (const p of prims) {
      const a = json.accessors[p.attributes.POSITION!]!;
      for (let i = 0; i < 3; i += 1) {
        lo[i] = Math.min(lo[i]!, a.min![i]!);
        hi[i] = Math.max(hi[i]!, a.max![i]!);
      }
    }
    for (let i = 0; i < 3; i += 1) expect(Math.abs((lo[i]! + hi[i]!) / 2)).toBeLessThan(0.02);
    // A pickup is small: its longest side is well under a metre.
    expect(Math.max(...hi.map((h, i) => h - lo[i]!))).toBeLessThan(0.8);
  });
});

describe("the loot registry", () => {
  it("maps a gear base item to its mesh key and returns null for one with none (no switch on the item)", () => {
    expect(lootItemKey("windthread_longbow")).toBe("bow");
    expect(lootItemKey("ironroot_axe")).toBe("axe");
    expect(lootItemKey("dawnsplitter_greatsword")).toBe("sword");
    expect(lootItemKey("ashweave_robe")).toBeNull();
    expect(lootItemKey("no_such_item")).toBeNull();
    expect(Object.keys(LOOT_ITEM_FILES).sort()).toEqual([
      "axe",
      "bow",
      "dagger",
      "hammer",
      "shield",
      "sword",
    ]);
  });
});
