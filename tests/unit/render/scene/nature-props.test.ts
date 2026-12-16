import { readFileSync } from "node:fs";
import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  MeshToonMaterial,
  type Material,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { describe, expect, it, vi } from "vitest";
import {
  NATURE_DECOR_CULL_MARGIN_M,
  NATURE_PROPS,
  natureTriangles,
  type LoadedGltf,
} from "@/render/models";
import {
  PROP_DECOR_SPREAD_M,
  PROP_OBSTACLE_ID_PREFIX,
  decorPropInstances,
  inClearing,
  requireMap,
  requireRegion,
  solidPropInstances,
  vigilRegionKey,
} from "@/content/maps";
import { createNatureProps, mergedGeometry } from "@/render/scene/nature-props";
import { createOutlineMaterial, createGradientMap, createToonMaterial } from "@/render/scene/toon";
import { createProps } from "@/render/scene/props";
import { fixedTriangles } from "@/render/scene/lod";

/** `23` §11, `R-27.8`: the props of the map in play, from the committed files. */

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

  it("D-704: loaded(map) starts that map's set, settles after a failed load and leaves the active map", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const loader = vi.fn(() => Promise.reject(new Error("404")));
    const { fallback, nature } = setup("/", loader);
    nature.setMap(VERDANT);
    await nature.loaded(VERDANT);
    expect(fallback.every((m) => m.visible)).toBe(true);
    const calls = loader.mock.calls.length;
    await nature.loaded(ASHEN);
    expect(loader.mock.calls.length).toBeGreaterThan(calls);
    // Asking again loads nothing more, and a map with no set has nothing to wait for.
    await nature.loaded(ASHEN);
    await setup(null).nature.loaded(VERDANT);
    expect(loader.mock.calls.length).toBe(calls + NATURE_PROPS[ASHEN]!.length);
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
    // A big kind draws the instances the sim keeps as colliders, the rest the decoration content keeps.
    expect(bodies.map((m) => m.count)).toEqual(
      verdant.map((p, i) =>
        p.solid === undefined
          ? decorPropInstances(requireMap(VERDANT)).filter((d) => d.kindIndex === i).length
          : solidPropInstances(requireMap(VERDANT)).filter((s) => s.kindIndex === i).length,
      ),
    );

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

  it("R-27.8: draws exactly the decoration content keeps, inside the decoration spread and off the start", async () => {
    const { root, nature } = setup("/", fromDisk);
    nature.setMap(VERDANT);
    await settle();
    const props = NATURE_PROPS[VERDANT]!;
    const decor = decorPropInstances(requireMap(VERDANT));
    const meshes = root.children as InstancedMesh[];
    let offset = 0;
    props.forEach((p, i) => {
      const mesh = meshes[offset]!;
      offset += p.outline ? 2 : 1;
      if (p.solid !== undefined) return;
      const mine = decor.filter((d) => d.kindIndex === i);
      expect(mine.length, `${p.id} keeps instances`).toBeGreaterThan(0);
      expect(mesh.count, p.id).toBe(mine.length);
      mine.forEach((d, j) => {
        expect(mesh.instanceMatrix.array[j * 16 + 12], p.id).toBeCloseTo(d.x, 4);
        expect(mesh.instanceMatrix.array[j * 16 + 14], p.id).toBeCloseTo(d.z, 4);
        expect(Math.abs(d.x)).toBeLessThanOrEqual(PROP_DECOR_SPREAD_M);
        expect(Math.abs(d.z)).toBeLessThanOrEqual(PROP_DECOR_SPREAD_M);
      });
    });
    nature.dispose();
  });

  it("D-526: draws exactly the big props the sim has as colliders, at the same places", async () => {
    for (const mapId of [VERDANT, ASHEN]) {
      const { root, nature } = setup("/", fromDisk);
      nature.setMap(mapId);
      await settle();
      const map = requireMap(mapId);
      const kept = solidPropInstances(map);
      const props = NATURE_PROPS[mapId]!;
      const meshes = root.children as InstancedMesh[];
      let offset = 0;
      props.forEach((p, i) => {
        const mesh = meshes[offset]!;
        offset += p.outline ? 2 : 1;
        if (p.solid === undefined) return;
        const mine = kept.filter((k) => k.kindIndex === i);
        expect(mesh.count, p.id).toBe(mine.length);
        mine.forEach((k, j) => {
          expect(mesh.instanceMatrix.array[j * 16 + 12], p.id).toBeCloseTo(k.x, 4);
          expect(mesh.instanceMatrix.array[j * 16 + 14], p.id).toBeCloseTo(k.z, 4);
        });
      });
      // every collider the sim generates for a region is one of those drawn instances
      let generated = 0;
      for (const regionId of map.regionOrder) {
        for (const o of requireRegion(regionId).obstacles) {
          if (!o.id.startsWith(PROP_OBSTACLE_ID_PREFIX)) continue;
          generated += 1;
          const k = kept.find(
            (c) => o.id === `${PROP_OBSTACLE_ID_PREFIX}${c.kindId}_${c.instance}`,
          );
          expect(k, o.id).toBeDefined();
          expect((o.aabb.minX + o.aabb.maxX) / 2).toBeCloseTo(k!.x, 6);
          expect((o.aabb.minZ + o.aabb.maxZ) / 2).toBeCloseTo(k!.z, 6);
        }
      }
      expect(generated, "the comparison is not vacuous").toBeGreaterThan(0);
      nature.dispose();
    }
  });

  it("D-713: the Vigil arena draws no prop inside its clearings, and every other prop as before", async () => {
    for (const mapId of [VERDANT, ASHEN]) {
      const { root, nature } = setup("/", fromDisk);
      nature.setMap(mapId);
      await settle();
      const meshes = root.children as InstancedMesh[];
      const counts = () => meshes.map((m) => m.count);
      nature.setRegion(requireRegion(requireMap(mapId).regionOrder[0]!));
      nature.update(0, 0);
      const before = counts();
      const vigil = requireRegion(vigilRegionKey(mapId));
      nature.setRegion(vigil);
      nature.update(0, 1000);
      nature.update(0, 0);
      const after = counts();
      let dropped = 0;
      meshes.forEach((mesh, k) => {
        const a = mesh.instanceMatrix.array;
        for (let j = 0; j < mesh.count; j += 1) {
          expect(inClearing(vigil.clearings, a[j * 16 + 12]!, a[j * 16 + 14]!)).toBe(false);
        }
        dropped += before[k]! - after[k]!;
      });
      expect(dropped, "the clearing is not vacuous").toBeGreaterThan(0);
      nature.dispose();
    }
  });

  it("F5a: the authored tree and rock obstacles are drawn by a model once the set has loaded, and the box gives way", async () => {
    const { root, nature } = setup("/", fromDisk);
    nature.setMap(VERDANT);
    const outer = requireRegion("region_verdant_outer" as never);
    nature.setRegion(outer);
    expect(nature.obstaclesDrawn).toBe(false); // still loading
    await settle();
    expect(nature.obstaclesDrawn).toBe(true);
    const bodies = (root.children as InstancedMesh[]).filter(
      (m) => m.material instanceof MeshToonMaterial,
    );
    const drawnNow = bodies.reduce((n, m) => n + m.count, 0);
    const scatter = NATURE_PROPS[VERDANT]!.reduce(
      (n, p, i) =>
        n +
        (p.solid === undefined
          ? decorPropInstances(requireMap(VERDANT)).filter((k) => k.kindIndex === i).length
          : solidPropInstances(requireMap(VERDANT)).filter((k) => k.kindIndex === i).length),
      0,
    );
    const authoredModelled = outer.obstacles.filter((o) => /^(tree_|rock_)/.test(o.id)).length;
    expect(authoredModelled).toBeGreaterThan(0);
    expect(drawnNow).toBe(scatter + authoredModelled);
    nature.setRegion(requireRegion("region_rootheart_sanctum" as never)); // a region with no tree or rock obstacle
    expect(nature.obstaclesDrawn).toBe(true);
    nature.setMap(ASHEN);
    expect(nature.obstaclesDrawn).toBe(false); // the region is not on that map
    nature.dispose();
  });

  it("13 section 7.5: decoration is drawn within the render distance of the player and big props always", async () => {
    const R = 55;
    const { root, nature } = setup("/", fromDisk);
    nature.setRenderDistance(R);
    nature.setMap(VERDANT);
    await settle();
    const props = NATURE_PROPS[VERDANT]!;
    const decor = decorPropInstances(requireMap(VERDANT));
    const solids = solidPropInstances(requireMap(VERDANT));
    const meshes = root.children as InstancedMesh[];
    /** Per kind, the body mesh's drawn count and the drawn triangles of the whole set. */
    const drawn = (): { counts: number[]; triangles: number } => {
      const counts: number[] = [];
      let triangles = 0;
      let at = 0;
      for (const p of props) {
        const n = meshes[at]!.count;
        counts.push(n);
        triangles += n * p.triangles * (p.outline ? 2 : 1);
        at += p.outline ? 2 : 1;
      }
      return { counts, triangles };
    };
    const within = (x: number, z: number, reach: number, kind: number): number =>
      decor.filter((d) => d.kindIndex === kind && Math.hypot(d.x - x, d.z - z) <= reach).length;

    // the densest of a few spots, so the bound is tested where it matters
    const spots = [
      [0, 0],
      [-32, 24],
      [50, -45],
      [-60, 60],
    ] as const;
    let densest: readonly [number, number] = spots[0]!;
    let most = -1;
    for (const [x, z] of spots) {
      const n = decor.filter((d) => Math.hypot(d.x - x, d.z - z) <= R).length;
      if (n > most) {
        most = n;
        densest = [x, z];
      }
    }
    for (const [x, z] of [...spots, densest]) {
      nature.update(x, z);
      const { counts, triangles } = drawn();
      props.forEach((p, i) => {
        if (p.solid !== undefined) {
          expect(counts[i], `${p.id} is always drawn`).toBe(
            solids.filter((s) => s.kindIndex === i).length,
          );
          return;
        }
        expect(
          counts[i],
          `${p.id} at (${x}, ${z}): all within the distance`,
        ).toBeGreaterThanOrEqual(within(x, z, R, i));
        expect(
          counts[i],
          `${p.id} at (${x}, ${z}): none beyond distance + margin`,
        ).toBeLessThanOrEqual(within(x, z, R + NATURE_DECOR_CULL_MARGIN_M, i));
      });
      expect(triangles, `drawn triangles at (${x}, ${z})`).toBeLessThanOrEqual(
        natureTriangles(VERDANT, R),
      );
    }
    // a position moves the cull: far from the first spot the first spot's decoration is gone
    nature.update(0, 0);
    const near = drawn().triangles;
    nature.update(70, 70);
    expect(drawn().triangles).not.toBe(near);
    // control: with no render distance the whole set is drawn
    nature.setRenderDistance(Infinity);
    nature.update(70, 70);
    expect(drawn().triangles).toBe(natureTriangles(VERDANT));
    expect(natureTriangles(VERDANT, R)).toBeLessThan(natureTriangles(VERDANT));
    nature.dispose();
  });

  it("R-30.5: only low ground cover writes no depth; bushes, logs, stumps and the big props keep theirs", async () => {
    const { root, nature } = setup("/", fromDisk);
    nature.setMap(VERDANT);
    await settle();
    const meshes = root.children as InstancedMesh[];
    let at = 0;
    const seen = { ground: 0, volumetric: 0 };
    for (const p of NATURE_PROPS[VERDANT]!) {
      const group = [meshes[at]!, ...(p.outline ? [meshes[at + 1]!] : [])];
      at += group.length;
      const ground = p.solid === undefined && !p.outline;
      for (const mesh of group) {
        const mat = mesh.material as Material;
        expect(mat.depthWrite, `${p.id} depthWrite`).toBe(!ground);
        expect(mesh.renderOrder > 0, `${p.id} draws after the actors`).toBe(ground);
      }
      seen[ground ? "ground" : "volumetric"] += 1;
    }
    // the classes are the ones the rule names
    const ids = (g: boolean): string[] =>
      NATURE_PROPS[VERDANT]!.filter((p) => (p.solid === undefined && !p.outline) === g).map(
        (p) => p.id,
      );
    expect(ids(true)).toEqual([
      "verdant_grass",
      "verdant_flower_pink",
      "verdant_flower_gold",
      "verdant_flower_white",
      "verdant_mushrooms",
      "verdant_stone",
    ]);
    for (const id of ["verdant_bush", "verdant_log", "verdant_stump"])
      expect(ids(false)).toContain(id);
    expect(seen.ground).toBe(6);
    nature.dispose();
  });

  it("13 section 5: a re-cull creates no iterator, so the render path allocates none", async () => {
    const { nature } = setup("/", fromDisk);
    nature.setRenderDistance(55);
    nature.setMap(VERDANT);
    await settle();
    // Iterator creation is counted, not sampled from the heap: the optimiser can elide one
    // iterator's bytes, so a heap budget cannot tell `Map.values()` from an indexed loop.
    const made = (): number => {
      let n = 0;
      const patched: [object, PropertyKey, unknown][] = [];
      const count = (proto: object, key: PropertyKey): void => {
        const original = (proto as Record<PropertyKey, unknown>)[key] as (this: unknown) => unknown;
        patched.push([proto, key, original]);
        (proto as Record<PropertyKey, unknown>)[key] = function (this: unknown) {
          n += 1;
          return original.call(this);
        };
      };
      count(Map.prototype, "values");
      count(Map.prototype, "keys");
      count(Map.prototype, "entries");
      count(Map.prototype, Symbol.iterator);
      count(Set.prototype, "values");
      count(Array.prototype, Symbol.iterator);
      let during = 0;
      try {
        // each call moves far past the margin, so every call re-culls
        nature.update(-40, 30);
        nature.update(40, -30);
        nature.update(-40, 30);
        during = n;
      } finally {
        for (let i = 0; i < patched.length; i += 1) {
          const [proto, key, original] = patched[i]!;
          (proto as Record<PropertyKey, unknown>)[key] = original;
        }
      }
      return during;
    };
    expect(made()).toBe(0);
    nature.dispose();
  });

  it("13 section 5: the fixed triangle load covers the larger imported set", () => {
    const worst = Math.max(...Object.keys(NATURE_PROPS).map(natureTriangles));
    expect(fixedTriangles().props).toBeGreaterThanOrEqual(worst);
  });
});

describe("R-27.8: a prop file with no normals gets one per facet", () => {
  it("computes flat normals on unshared vertices and keeps the slot colour", () => {
    const geometry = new BufferGeometry();
    // two triangles sharing an edge, folded at a right angle
    geometry.setAttribute(
      "position",
      new Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1], 3),
    );
    geometry.setIndex([0, 1, 2, 1, 0, 3]);
    const scene = new Group();
    scene.add(new Mesh(geometry, new MeshStandardMaterial()));
    const merged = mergedGeometry(scene);
    const normal = merged.getAttribute("normal");
    expect(normal.count).toBe(6);
    expect([normal.getX(0), normal.getY(0), normal.getZ(0)]).toEqual([0, 0, 1]);
    expect([normal.getX(3), normal.getY(3), normal.getZ(3)]).toEqual([0, 1, 0]);
    expect(merged.getAttribute("color").count).toBe(6);
  });
});
