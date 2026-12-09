/**
 * `render/effects/ult-assets` — loads the files the staged ultimates draw from (`23` §5, CLAUDE.md
 * models standard): the Blender-built `.glb` meshes (plain, with a vertex-colour layer: occlusion
 * in R, seam mask in G) through the models seam's loader, and the baked flipbook atlas as a flat
 * greyscale texture. L4, browser.
 */

import {
  LinearFilter,
  NoColorSpace,
  TextureLoader,
  type BufferGeometry,
  type Mesh,
  type Object3D,
  type Texture,
} from "three";
import { loadGltfAsset } from "@/render/models";
import type { UltAssets } from "./ult-fx";

const ROCK_URL = new URL("./assets/ultimates/meteor_rock.glb", import.meta.url).href;
const CHUNK_URL = new URL("./assets/ultimates/meteor_chunk_a.glb", import.meta.url).href;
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

function loadFlipbook(): Texture {
  const texture = new TextureLoader().load(FLIPBOOK_URL);
  // The greyscale feeds the ramp: it is data, not colour, so no colour-space decode and no mips.
  texture.colorSpace = NoColorSpace;
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

/** Load every file; the stage disposes the result. */
export async function loadUltAssets(): Promise<UltAssets> {
  const [rock, chunk] = await Promise.all([loadGltfAsset(ROCK_URL), loadGltfAsset(CHUNK_URL)]);
  return {
    rock: firstGeometry(rock.scene, ROCK_URL),
    chunk: firstGeometry(chunk.scene, CHUNK_URL),
    flipbook: loadFlipbook(),
  };
}

