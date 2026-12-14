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
  Object3D,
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
/** From the `head` joint to the top of the head, metres (the three class rigs share it). */
const HEAD_TOP_ABOVE_JOINT_M = 0.2;
/** The highest a weapon may rise, as a fraction of the canvas height from the bottom: the tip stays inside. */
export const PREVIEW_TOP_CAP_FRAC = 0.985;

/**
 * The camera that puts a figure's feet at `feetFrac` of the canvas height from the bottom and its
 * head `figureFrac` of the height above them (a weapon may rise higher), whatever the canvas size or aspect. The camera looks
 * horizontally, so the feet plane maps linearly: the view centre sits `0.5 - feetFrac` of the
 * visible height above the feet, and the distance makes the figure fill `figureFrac` of it.
 */
export function previewFraming(
  figureHeightM: number,
  topHeightM = figureHeightM,
  fovDeg = FOV_DEG,
  feetFrac = PREVIEW_FEET_FRAC,
  figureFrac = PREVIEW_FIGURE_FRAC,
): { readonly distance: number; readonly targetY: number } {
  // The body (feet to top of head) fills `figureFrac`; a weapon may rise above that line, but its
  // tip stays under `PREVIEW_TOP_CAP_FRAC` (the view widens only when a weapon would clip).
  const visibleHeight = Math.max(
    figureHeightM / figureFrac,
    topHeightM / (PREVIEW_TOP_CAP_FRAC - feetFrac),
  );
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
 * Mount a turntable of `file` in `host`; `null` when WebGL is unavailable. `onReady` runs once the
 * model is framed, `onFailed` when its file did not load. With a `size` the canvas
 * is that many CSS px; without one it fills `host` and follows its size (a ResizeObserver), and the
 * camera is framed on the figure so its feet and height sit where CharacterStage expects them.
 */
export function createCharacterPreview(
  host: HTMLElement,
  file: string,
  baseUrl: string,
  fixedSize: { readonly width: number; readonly height: number } | undefined = undefined,
  onReady: () => void = () => undefined,
  onFailed: () => void = () => undefined,
): CharacterPreview | null {
  const doc = host.ownerDocument;
  const canvas = doc.createElement("canvas");
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  } catch {
    return null;
  }
  const size = { width: fixedSize?.width ?? 200, height: fixedSize?.height ?? 240 };
  const resize = (width: number, height: number): void => {
    if (width < 1 || height < 1) return;
    size.width = width;
    size.height = height;
    // The hub is CSS-zoomed: the canvas is laid out in design px but drawn `zoom` times larger, so
    // the backing store follows the on-screen size, not the design size (capped at 3×).
    const zoom = host.clientWidth > 0 ? host.getBoundingClientRect().width / host.clientWidth : 1;
    renderer.setPixelRatio(Math.min(3, (doc.defaultView?.devicePixelRatio ?? 1) * (zoom || 1)));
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
  const frame = (figureHeightM: number, topHeightM = figureHeightM): void => {
    const { distance, targetY } = previewFraming(figureHeightM, topHeightM);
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
  let needsFraming = false;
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
      needsFraming = true;
    })
    .catch((error: unknown) => {
      console.warn(`render/scene: character preview "${file}" did not load`, error);
      if (!disposed) onFailed();
    });

  /** Frame on the body (the head joint's height plus the head), so a weapon never counts as height. */
  function frameModel(root: Object3D): void {
    root.updateMatrixWorld(true);
    const bounds = new Box3().setFromObject(root);
    const top = Math.max(bounds.max.y, 0);
    const head = root.getObjectByName("head");
    const joint = head === undefined ? NaN : head.getWorldPosition(new Vector3()).y;
    const body = Number.isFinite(joint) && joint > 0.5 ? joint + HEAD_TOP_ABOVE_JOINT_M : top;
    const bodyHeight = body > 0.5 ? body : DEFAULT_FIGURE_HEIGHT_M;
    frame(bodyHeight, Math.max(top, bodyHeight));
    // Where the feet (y = 0) and the top of the body land, as fractions of the canvas height from
    // the bottom: the browser spec reads them to check the framing against the stage.
    camera.updateMatrixWorld();
    const at = (y: number): string => ((new Vector3(0, y, 0).project(camera).y + 1) / 2).toFixed(4);
    canvas.setAttribute("data-feet-frac", at(0));
    canvas.setAttribute("data-top-frac", at(bodyHeight));
    canvas.setAttribute("data-weapon-frac", at(top));
    onReady();
  }

  const view = doc.defaultView;
  function tick(): void {
    if (disposed) return;
    const dt = Math.min(0.1, clock.getDelta());
    if (model !== null) {
      model.root.rotation.y += TURN_RAD_PER_S * dt;
      model.update(dt);
      if (needsFraming) {
        needsFraming = false;
        frameModel(model.root);
      }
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
