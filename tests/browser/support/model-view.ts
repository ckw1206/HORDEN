/**
 * A page-side viewer for the shipped character and boss models: one model, one pose, a front or
 * back camera, drawn once. Used by `tests/browser/model-views.spec.ts` and `tests/browser/model-detail.spec.ts`;
 * it is not part of the game.
 */
import {
  AmbientLight,
  BackSide,
  Color,
  DirectionalLight,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from "three";
import { loadCharacterGltf } from "@/render/models";
import { createCharacterModel } from "@/render/scene/character-model";
import { SLOT_COUNT, slotClip } from "@/render/scene/player-animation";
import { createGradientMap } from "@/render/scene/toon";

export interface ViewRequest {
  readonly url: string;
  readonly role: "hero" | "boss";
  /** A player clip posed at `time` (both body halves), or a boss clip played for `time`. */
  readonly clip: string;
  readonly time: number;
  readonly side: "front" | "back";
  /** `false` hides the outline hulls (the bare mesh); `"only"` hides the mesh (the hulls alone). */
  readonly outline?: boolean | "only";
  /** Hide the outline hull of the meshes with these material names (a diagnostic). */
  readonly hideHulls?: readonly string[];
  /** An explicit camera (position, look-at, vertical field of view in degrees) in place of the side view. */
  readonly camera?: {
    readonly pos: readonly number[];
    readonly look: readonly number[];
    readonly fov: number;
  };
}

export async function showModel(host: HTMLElement, req: ViewRequest): Promise<void> {
  const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(480, 640);
  host.replaceChildren(renderer.domElement);
  const scene = new Scene();
  scene.background = new Color(0x6f8f6a);
  scene.add(new AmbientLight(0xffffff, 1.2));
  const sun = new DirectionalLight(0xffffff, 2.2);
  sun.position.set(2, 5, 3);
  scene.add(sun);
  const model = await createCharacterModel(
    await loadCharacterGltf(req.url, req.role),
    createGradientMap(),
  );
  scene.add(model.root);
  if (req.outline === false || req.outline === "only")
    model.root.traverse((n) => {
      const m = (n as { material?: { side?: number } }).material;
      if (m !== undefined && (m.side === BackSide) === (req.outline === false)) n.visible = false;
    });
  if (req.role === "hero" && model.rig !== undefined) {
    const weights = new Float64Array(SLOT_COUNT);
    for (let i = 0; i < SLOT_COUNT; i += 1) if (slotClip(i) === req.clip) weights[i] = 1;
    model.rig.pose(weights, new Float64Array(SLOT_COUNT).fill(req.time));
    model.update(0);
  } else {
    model.play(req.clip);
    model.update(req.time);
  }
  if (req.hideHulls !== undefined) {
    const meshes: { material: { side?: number; name: string }; visible: boolean }[] = [];
    const hulls: typeof meshes = [];
    model.root.traverse((n) => {
      const m = n as unknown as (typeof meshes)[number] & { isSkinnedMesh?: boolean };
      if (m.isSkinnedMesh === true) (m.material.side === BackSide ? hulls : meshes).push(m);
    });
    meshes.forEach((m, i) => {
      if (req.hideHulls!.includes(m.material.name)) hulls[i]!.visible = false;
    });
  }
  const tall = req.role === "boss";
  const camera = new PerspectiveCamera(req.camera?.fov ?? 30, 480 / 640, 0.05, 100);
  if (req.camera !== undefined) {
    camera.position.set(req.camera.pos[0]!, req.camera.pos[1]!, req.camera.pos[2]!);
    camera.lookAt(req.camera.look[0]!, req.camera.look[1]!, req.camera.look[2]!);
  } else {
    const d = tall ? 14 : 5.2;
    const sign = req.side === "front" ? 1 : -1;
    camera.position.set(0, tall ? 2.6 : 1.1, sign * d);
    camera.lookAt(0, tall ? 2 : 0.9, 0);
  }
  renderer.render(scene, camera);
}
