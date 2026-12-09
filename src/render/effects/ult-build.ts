/**
 * `render/effects/ult-build` — the small helpers the staged ultimates' builders share: easing,
 * a seeded stream, instanced geometry with a per-instance seed, and ground quads. L4, three.js.
 */

import {
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  type BufferGeometry,
  type Camera,
  type IUniform,
  type Scene,
  type ShaderMaterial,
  type WebGLRenderer,
} from "three";

export const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));
export const outExpo = (t: number): number => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
export const outCubic = (t: number): number => 1 - Math.pow(1 - t, 3);

/** A deterministic stream, so two casts of the one build draw the same particles. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** `base` drawn `count` times with a random `aSeed` (vec4) per instance; shares `base`'s buffers. */
export function instanced(
  base: BufferGeometry,
  count: number,
  seed: number,
): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  g.index = base.index;
  g.setAttribute("position", base.getAttribute("position"));
  const normal = base.getAttribute("normal");
  if (normal !== undefined) g.setAttribute("normal", normal);
  const uv = base.getAttribute("uv");
  if (uv !== undefined) g.setAttribute("uv", uv);
  const rand = seeded(seed);
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < seeds.length; i += 1) seeds[i] = rand();
  g.setAttribute("aSeed", new InstancedBufferAttribute(seeds, 4));
  g.instanceCount = count;
  return g;
}

/** A square ground quad of `size` metres at height `y`, in the stage's frame. */
export function ground(size: number, y: number): BufferGeometry {
  return new PlaneGeometry(size, size).rotateX(-Math.PI / 2).translate(0, y, 0);
}

/** The meshes of one staged ultimate: draw-call counting, hide, warm-up and disposal in one place. */
export interface UltLayers {
  readonly group: Group;
  /** Add a layer; `own` geometry is disposed with the layers, shared asset geometry is not. */
  add(geometry: BufferGeometry, material: ShaderMaterial, order: number, own: boolean): Mesh;
  /** Visible meshes right now. */
  count(): number;
  hide(): void;
  precompile(
    renderer: WebGLRenderer,
    camera: Camera,
    scene: Scene,
    warmAge: number,
    ages: IUniform<number>,
  ): void;
  dispose(): void;
}

export function createUltLayers(): UltLayers {
  const group = new Group();
  group.visible = false;
  const meshes: Mesh[] = [];
  const materials: ShaderMaterial[] = [];
  const owned = new Set<BufferGeometry>();
  const layers: UltLayers = {
    group,
    add(geometry, material, order, own): Mesh {
      const mesh = new Mesh(geometry, material);
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      mesh.visible = false;
      group.add(mesh);
      meshes.push(mesh);
      materials.push(material);
      if (own) owned.add(geometry);
      return mesh;
    },
    count(): number {
      let n = 0;
      for (let i = 0; i < meshes.length; i += 1) if (meshes[i]!.visible) n += 1;
      return n;
    },
    hide(): void {
      group.visible = false;
      for (let i = 0; i < meshes.length; i += 1) meshes[i]!.visible = false;
    },
    precompile(renderer, camera, scene, warmAge, age): void {
      group.visible = true;
      for (let i = 0; i < meshes.length; i += 1) meshes[i]!.visible = true;
      renderer.compile(group, camera, scene);
      // One real draw uploads the buffers and textures now, not on the first cast.
      age.value = warmAge;
      renderer.render(group, camera);
      layers.hide();
    },
    dispose(): void {
      for (const g of owned) g.dispose();
      for (let i = 0; i < materials.length; i += 1) materials[i]!.dispose();
      group.removeFromParent();
      group.clear();
    },
  };
  return layers;
}
