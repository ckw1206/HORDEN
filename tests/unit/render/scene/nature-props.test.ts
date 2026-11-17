import { readFileSync } from "node:fs";
import { Group, InstancedMesh, MeshToonMaterial } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { describe, expect, it, vi } from "vitest";
import { NATURE_KIND_BASE, NATURE_PROPS, natureTriangles, type LoadedGltf } from "@/render/models";
import { createNatureProps } from "@/render/scene/nature-props";
import { PROP_CONFIG } from "@/render/scene/scene-config";
import { createOutlineMaterial, createGradientMap, createToonMaterial } from "@/render/scene/toon";
import { createProps, placeProps } from "@/render/scene/props";
import { fixedTriangles } from "@/render/scene/lod";

/** `23` §11, `R-27.8`: the imported props of the map in play, from the committed files. */

const VERDANT = "map_verdant_wilds";
const ASHEN = "map_ashen_highlands";

async function fromDisk(url: string): Promise<LoadedGltf> {
  const bytes = readFileSync(`public${url.slice(url.indexOf("/assets/"))}`);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  return new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(buffer, "");
}

const settle = async (): Promise<void> => {
  for (let i = 0; i < 20; i += 1) await new Promise((r) => setTimeout(r, 5));
};

function setup(
  baseUrl: string | null,
  loader?: (url: string) => Promise<LoadedGltf>,
): { root: Group; fallback: InstancedMesh[]; nature: ReturnType<typeof createNatureProps> } {
  const body = createToonMaterial(createGradientMap());
  const outline = createOutlineMaterial();
  const fallback = createProps(body, outline).meshes.slice();
  const root = new Group();
  return {
    root,
    fallback,
    nature: createNatureProps(baseUrl, root, body, outline, fallback, loader),
  };
}

describe("createNatureProps", () => {
  it("draws the code-built props when the host cannot fetch, and when a map has no set", () => {
    const { root, fallback, nature } = setup(null);
    nature.setMap(VERDANT);
    expect(root.children).toHaveLength(0);
    expect(fallback.every((m) => m.visible)).toBe(true);
    nature.setMap("map_without_a_set");
    expect(fallback.every((m) => m.visible)).toBe(true);
  });

  it("keeps the code-built props when a load fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { fallback, nature } = setup("/", () => Promise.reject(new Error("404")));
    nature.setMap(VERDANT);
    expect(fallback.every((m) => !m.visible)).toBe(true); // loading: neither set shows
    await settle();
    expect(fallback.every((m) => m.visible)).toBe(true);
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("shows only the active map's set, one body mesh per kind and a hull for each outlined kind", async () => {
    const { root, fallback, nature } = setup("/", fromDisk);
    nature.setMap(VERDANT);
    await settle();
    const meshes = [...root.children] as InstancedMesh[];
    const verdant = NATURE_PROPS[VERDANT]!;
    expect(meshes).toHaveLength(verdant.reduce((n, p) => n + (p.outline ? 2 : 1), 0));
    expect(meshes.every((m) => m.visible)).toBe(true);
    expect(fallback.every((m) => !m.visible)).toBe(true);
    const bodies = meshes.filter((m) => m.material instanceof MeshToonMaterial);
    expect(bodies.map((m) => m.count)).toEqual(verdant.map((p) => p.count));

    nature.setMap(ASHEN);
    await settle();
    const ashen = NATURE_PROPS[ASHEN]!;
    expect(root.children).toHaveLength(
      meshes.length + ashen.reduce((n, p) => n + (p.outline ? 2 : 1), 0),
    );
    const visible = (root.children as InstancedMesh[]).filter((m) => m.visible);
    expect(visible).toHaveLength(ashen.reduce((n, p) => n + (p.outline ? 2 : 1), 0));
    expect(meshes.every((m) => !m.visible)).toBe(true);

    nature.setMap(VERDANT);
    expect(meshes.every((m) => m.visible)).toBe(true);
    nature.dispose();
  });

  it("adds nothing to the scene when disposed before a pending load resolves", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { root, nature } = setup("/", async (url) => {
      await gate;
      return fromDisk(url);
    });
    nature.setMap(VERDANT);
    nature.dispose();
    release();
    await settle();
    expect(root.children).toHaveLength(0);
  });

  it("places each kind from the hash alone: outside the clear radius, inside the spread, the same twice", async () => {
    const { root, nature } = setup("/", fromDisk);
    nature.setMap(VERDANT);
    await settle();
    const first = (root.children as InstancedMesh[])[0]!;
    const prop = NATURE_PROPS[VERDANT]![0]!;
    const again = new Float32Array(prop.count * 16);
    placeProps(
      again,
      NATURE_KIND_BASE[VERDANT]!,
      prop.count,
      prop.minScale,
      prop.maxScale,
      PROP_CONFIG.spreadM,
      PROP_CONFIG.clearRadiusM,
    );
    expect(Array.from(first.instanceMatrix.array)).toEqual(Array.from(again));
    for (let i = 0; i < prop.count; i += 1) {
      const x = again[i * 16 + 12]!;
      const z = again[i * 16 + 14]!;
      expect(Math.hypot(x, z)).toBeGreaterThanOrEqual(PROP_CONFIG.clearRadiusM);
      expect(Math.abs(x)).toBeLessThanOrEqual(PROP_CONFIG.spreadM);
    }
    nature.dispose();
  });

  it("13 section 5: the fixed triangle load covers the larger imported set", () => {
    const worst = Math.max(...Object.keys(NATURE_PROPS).map(natureTriangles));
    expect(fixedTriangles().props).toBeGreaterThanOrEqual(worst);
  });
});
