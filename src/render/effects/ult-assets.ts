/**
 * `render/effects/ult-assets` — loads the files the staged ultimates draw from (`23` §5, CLAUDE.md
 * models standard): the Blender-built `.glb` meshes (plain, with a vertex-colour layer: occlusion
 * in R, seam mask in G) through the models seam's loader, and the baked flipbook atlas as a flat
 * greyscale texture. L4, browser.
 */

import {
  BufferGeometry,
  LinearFilter,
  NoColorSpace,
  TextureLoader,
  type Mesh,
  type Object3D,
  type Texture,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { loadGltfAsset } from "@/render/models";
import type { UltAssets } from "./ult-fx";

const ROCK_URL = new URL("./assets/ultimates/meteor_rock.glb", import.meta.url).href;
const CHUNK_URLS = ["a", "b", "c"].map(
  (v) => new URL(`./assets/ultimates/meteor_chunk_${v}.glb`, import.meta.url).href,
);
/** Where each of the three chunk variants sits inside one debris clump, metres. */
const CLUMP_OFFSETS: readonly (readonly [number, number, number])[] = [
  [0, 0, 0],
  [0.5, 0.15, 0.1],
  [-0.3, 0.3, 0.45],
];
/** The other built meshes, by file stem. */
const MODEL_STEMS = [
  "tornado_funnel",
  "tornado_leaf",
  "sundering_crescent",
  "rock_slab",
  "maw_jaw_upper",
  "maw_jaw_lower",
  "maw_thorn",
] as const;
const FLIPBOOK_URL = new URL("./assets/flipbook/flipbook.png", import.meta.url).href;

/** The geometry of the first mesh under `root`; throws, naming `url`, when there is none. */
export function firstGeometry(root: Object3D, url: string): BufferGeometry {
  let found: BufferGeometry | null = null;
  root.traverse((node) => {
    const mesh = node as Mesh;
    if (found === null && mesh.isMesh === true) found = mesh.geometry;
  });
  if (found === null) throw new Error(`render/effects/ult-assets: "${url}" has no mesh`);
  return found;
}

/** Resolves once the image has decoded, so the warm-up draw uploads it instead of the first impact. */
async function loadFlipbook(): Promise<Texture> {
  const texture = await new TextureLoader().loadAsync(FLIPBOOK_URL);
  // The greyscale feeds the ramp: it is data, not colour, so no colour-space decode and no mips.
  texture.colorSpace = NoColorSpace;
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

/** Load every file; the stage disposes the result. */
export async function loadUltAssets(): Promise<UltAssets> {
  const [rock, ...chunks] = await Promise.all([
    loadGltfAsset(ROCK_URL),
    ...CHUNK_URLS.map((url) => loadGltfAsset(url)),
  ]);
  const models: Record<string, BufferGeometry> = {};
  await Promise.all(
    MODEL_STEMS.map(async (stem) => {
      const url = new URL(`./assets/ultimates/${stem}.glb`, import.meta.url).href;
      models[stem] = firstGeometry((await loadGltfAsset(url)).scene, url);
    }),
  );
  // The three chunk variants merge into one clump, so one instanced draw flies all of them.
  const parts = chunks.map((c, i) => {
    const src = firstGeometry(c.scene, CHUNK_URLS[i]!);
    const part = new BufferGeometry();
    part.setAttribute("position", src.getAttribute("position").clone());
    part.setAttribute("normal", src.getAttribute("normal").clone());
    part.setIndex(src.index === null ? null : src.index.clone());
    const o = CLUMP_OFFSETS[i]!;
    return part.translate(o[0], o[1], o[2]);
  });
  const clump = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  if (clump === null) throw new Error("render/effects/ult-assets: the chunk variants do not merge");
  return {
    rock: firstGeometry(rock!.scene, ROCK_URL),
    chunk: clump,
    flipbook: await loadFlipbook(),
    models,
  };
}
