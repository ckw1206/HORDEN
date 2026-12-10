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
  Box3,
  Clock,
  DirectionalLight,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
  type DataTexture,
} from "three";
import { loadCharacterGltf, type LoadedCharacter } from "@/render/models";
import { createCharacterModel, type CharacterModel } from "./character-model";
import { createGradientMap, tokenColor } from "./toon";

/** Turn rate, radians per second. A presentation choice with no rule ID. */
const TURN_RAD_PER_S = 0.6;
/** The camera's vertical field of view, degrees. */
const FOV_DEG = 30;
/** Where the model's feet land, as a fraction of the canvas height from the bottom (CharacterStage `--feet`). */
export const PREVIEW_FEET_FRAC = 0.18;
/** The model's height as a fraction of the canvas height (CharacterStage `--fig`). */
export const PREVIEW_FIGURE_FRAC = 0.66;
/** The model's height when its bounds cannot be read, metres (the class models stand about 1.8 m). */
const DEFAULT_FIGURE_HEIGHT_M = 1.8;

/**
 * The camera that puts a figure's feet at `feetFrac` of the canvas height from the bottom and its
 * head `figureFrac` of the height above them, whatever the canvas size or aspect. The camera looks
 * horizontally, so the feet plane maps linearly: the view centre sits `0.5 - feetFrac` of the
 * visible height above the feet, and the distance makes the figure fill `figureFrac` of it.
 */
export function previewFraming(
  figureHeightM: number,
  fovDeg = FOV_DEG,
  feetFrac = PREVIEW_FEET_FRAC,
  figureFrac = PREVIEW_FIGURE_FRAC,
): { readonly distance: number; readonly targetY: number } {
  const visibleHeight = figureHeightM / figureFrac;
  return {
    distance: visibleHeight / (2 * Math.tan((fovDeg * Math.PI) / 360)),
    targetY: (0.5 - feetFrac) * visibleHeight,
  };
}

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

/**
 * Mount a turntable of `file` in `host`; `null` when WebGL is unavailable. With a `size` the canvas
 * is that many CSS px; without one it fills `host` and follows its size (a ResizeObserver), and the
 * camera is framed on the figure so its feet and height sit where CharacterStage expects them.
 */
export function createCharacterPreview(
  host: HTMLElement,
  file: string,
  baseUrl: string,
  fixedSize: { readonly width: number; readonly height: number } | undefined = undefined,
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
  const size = { width: fixedSize?.width ?? 200, height: fixedSize?.height ?? 240 };
  const resize = (width: number, height: number): void => {
    if (width < 1 || height < 1) return;
    size.width = width;
    size.height = height;
    renderer.setSize(width, height, false);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
  };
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
  const camera = new PerspectiveCamera(FOV_DEG, size.width / size.height, 0.1, 40);
  const frame = (figureHeightM: number): void => {
    const { distance, targetY } = previewFraming(figureHeightM);
    camera.position.set(0, targetY, distance);
    camera.lookAt(0, targetY, 0);
  };
  frame(DEFAULT_FIGURE_HEIGHT_M);
  resize(size.width, size.height);
  let observer: ResizeObserver | null = null;
  if (fixedSize === undefined && typeof ResizeObserver !== "undefined") {
    observer = new ResizeObserver(() => resize(host.clientWidth, host.clientHeight));
    observer.observe(host);
    resize(host.clientWidth, host.clientHeight);
  }

  const gradient: DataTexture = createGradientMap();
  let model: CharacterModel | null = null;
  let disposed = false;
  let frameId = 0;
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
      const bounds = new Box3().setFromObject(m.root);
      const height = bounds.max.y - bounds.min.y;
      frame(Number.isFinite(height) && height > 0.5 ? height : DEFAULT_FIGURE_HEIGHT_M);
      // Where the feet (y = 0) and the top of the figure land, as fractions of the canvas height
      // from the bottom: the browser spec reads them to check the framing against the stage.
      camera.updateMatrixWorld();
      const at = (y: number): string =>
        ((new Vector3(0, y, 0).project(camera).y + 1) / 2).toFixed(4);
      canvas.setAttribute("data-feet-frac", at(0));
      canvas.setAttribute("data-top-frac", at(Math.max(bounds.max.y, 0)));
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
    frameId = view?.requestAnimationFrame(tick) ?? 0;
  }
  frameId = view?.requestAnimationFrame(tick) ?? 0;

  return {
    dispose(): void {
      if (disposed) return;
      disposed = true;
      view?.cancelAnimationFrame(frameId);
      observer?.disconnect();
      model?.dispose();
      gradient.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
