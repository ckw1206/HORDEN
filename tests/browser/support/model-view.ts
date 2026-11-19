/**
 * A page-side viewer for the shipped character and boss models: one model, one pose, a front or
 * back camera, drawn once. Used by `tests/browser/model-views.spec.ts` (evidence screenshots);
 * it is not part of the game.
 */
import {
  AmbientLight,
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
  if (req.role === "hero" && model.rig !== undefined) {
    const weights = new Float64Array(SLOT_COUNT);
    for (let i = 0; i < SLOT_COUNT; i += 1) if (slotClip(i) === req.clip) weights[i] = 1;
    model.rig.pose(weights, new Float64Array(SLOT_COUNT).fill(req.time));
    model.update(0);
  } else {
    model.play(req.clip);
    model.update(req.time);
  }
  const tall = req.role === "boss";
  const camera = new PerspectiveCamera(30, 480 / 640, 0.1, 100);
  const d = tall ? 14 : 5.2;
  const sign = req.side === "front" ? 1 : -1;
  camera.position.set(0, tall ? 2.6 : 1.1, sign * d);
  camera.lookAt(0, tall ? 2 : 0.9, 0);
  renderer.render(scene, camera);
}
