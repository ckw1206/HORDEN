/**
 * `render/scene/character-preview` — a small turntable of a class model for the camp screen
 * (`23` §8, `08` §3.2). L4.
 *
 * It owns one small canvas and its own renderer, loop and lights; it draws only while mounted
 * and stops on {@link CharacterPreview.dispose}. The model is the same `.glb` the run draws,
 * idling, turning slowly. The UI hands it a host element and a model file name and reads
 * nothing back. A host with no WebGL gets `null`, and the UI keeps its flat chip.
 */

import {
  AmbientLight,
  Clock,
  DirectionalLight,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
  type DataTexture,
} from "three";
import { loadCharacterGltf, type LoadedCharacter } from "@/render/models";
import { createCharacterModel, type CharacterModel } from "./character-model";
import { createGradientMap, tokenColor } from "./toon";

/** Turn rate, radians per second. A presentation choice with no rule ID. */
const TURN_RAD_PER_S = 0.6;
/** The model's height the camera frames, metres (the class models stand about 1.8 m). */
const FRAME_HEIGHT_M = 2.2;

export interface CharacterPreview {
  dispose(): void;
}

/** Loaded characters, by file, shared by every preview in the page. */
const loaded = new Map<string, Promise<LoadedCharacter>>();

function loadOnce(baseUrl: string, file: string): Promise<LoadedCharacter> {
  let pending = loaded.get(file);
  if (pending === undefined) {
    pending = loadCharacterGltf(`${baseUrl}assets/models/characters/${file}.glb`, "hero");
    loaded.set(file, pending);
  }
  return pending;
}

/** Mount a turntable of `file` in `host`; `null` when WebGL is unavailable. */
export function createCharacterPreview(
  host: HTMLElement,
  file: string,
  baseUrl: string,
  size = { width: 200, height: 240 },
  onReady: () => void = () => undefined,
): CharacterPreview | null {
  const doc = host.ownerDocument;
  const canvas = doc.createElement("canvas");
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(2, doc.defaultView?.devicePixelRatio ?? 1));
  renderer.setSize(size.width, size.height, false);
  canvas.style.width = `${size.width}px`;
  canvas.style.height = `${size.height}px`;
  canvas.setAttribute("data-testid", "character-preview");
  host.appendChild(canvas);

  const scene = new Scene();
  scene.add(
    new HemisphereLight(tokenColor("sky_horizon"), tokenColor("grass_mid"), 1.6),
    new AmbientLight(tokenColor("flower_white"), 0.4),
  );
  const sun = new DirectionalLight(tokenColor("sun_warm"), 2.2);
  sun.position.set(2, 4, 3);
  scene.add(sun);
  const camera = new PerspectiveCamera(30, size.width / size.height, 0.1, 20);
  camera.position.set(0, 1.0, 5.2 * (FRAME_HEIGHT_M / 2.0));
  camera.lookAt(0, 1.0, 0);

  const gradient: DataTexture = createGradientMap();
  let model: CharacterModel | null = null;
  let disposed = false;
  let frame = 0;
  const clock = new Clock();

  loadOnce(baseUrl, file)
    .then((character) => createCharacterModel(character, gradient))
    .then((m) => {
      if (disposed) {
        m.dispose();
        return;
      }
      model = m;
      m.play("idle");
      scene.add(m.root);
      onReady();
    })
    .catch((error: unknown) => {
      console.warn(`render/scene: character preview "${file}" did not load`, error);
    });

  const view = doc.defaultView;
  function tick(): void {
    if (disposed) return;
    const dt = Math.min(0.1, clock.getDelta());
    if (model !== null) {
      model.root.rotation.y += TURN_RAD_PER_S * dt;
      model.update(dt);
    }
    renderer.render(scene, camera);
    frame = view?.requestAnimationFrame(tick) ?? 0;
  }
  frame = view?.requestAnimationFrame(tick) ?? 0;

  return {
    dispose(): void {
      if (disposed) return;
      disposed = true;
      view?.cancelAnimationFrame(frame);
      model?.dispose();
      gradient.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
