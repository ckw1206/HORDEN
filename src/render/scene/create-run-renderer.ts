/**
 * `render/scene/create-run-renderer` — the three.js run renderer behind
 * {@link CreateRunRenderer} (`09` §2–§5, D-18: three.js used directly).
 * L4. The browser-facing shell around the pure modules beside it.
 *
 * It mounts one canvas that fills its host, keeps the drawing buffer and the camera aspect in
 * step with the host's size and the device pixel ratio, and draws a `RenderSnapshot` per frame:
 * the snapshot bridge writes instance data into fixed-capacity pools, one `InstancedMesh` per
 * registry kind reads those pools, and a textured ground follows the camera. The scene is three
 * roots, as `09` §2.4 names them: the world (ground, lights, fog) and the actors; effects arrive
 * with a later phase.
 *
 * The host needs a definite size (the app gives it the window). The canvas is `100% × 100%`, so
 * a host that sizes itself from its content would be sized by the canvas in turn.
 *
 * `draw` allocates nothing: every buffer is created here, once, and only written afterwards.
 */

import {
  Color,
  CanvasTexture,
  DynamicDrawUsage,
  Fog,
  Group,
  HemisphereLight,
  DirectionalLight,
  InstancedBufferAttribute,
  InstancedMesh,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  RepeatWrapping,
  SRGBColorSpace,
  Scene,
  WebGLRenderer,
  type BufferGeometry,
  type Material,
} from "three";
import type { RenderSnapshot } from "@/core/contracts";
import type { InputFrame } from "@/core/input";
import { BACKGROUND_COLOR } from "./canvas-host";
import { createCameraRig } from "./camera-rig";
import { COLOR_FLOATS, MATRIX_FLOATS } from "./instance-pool";
import {
  CAMERA_CONFIG,
  FOG_CONFIG,
  GROUND_CONFIG,
  RENDER_DISTANCE_M,
  RESOLUTION_SCALE,
} from "./scene-config";
import type { CreateRunRenderer, RunRenderer } from "./run-renderer";
import { buildShape } from "./shapes";
import { createSnapshotBridge } from "./snapshot-bridge";
import { computeDrawingBuffer, type DrawingBufferSize } from "./viewport";
import { VISUALS } from "./visuals";

/** Edge length in pixels of the repeating ground tile, and the width of its grid line. */
const TILE_PX = 64;
const TILE_LINE_PX = 2;

/** Ground and grid colours, sRGB (`09` §10.3: a low-value floor under mid-value actors). */
const GROUND_SRGB = [0.1, 0.12, 0.16] as const;
const GRID_SRGB = [0.3, 0.36, 0.46] as const;
const SKY_SRGB = [0.75, 0.82, 0.95] as const;
const BOUNCE_SRGB = [0.18, 0.2, 0.26] as const;

function srgbColor(rgb: readonly [number, number, number]): Color {
  return new Color().setRGB(rgb[0], rgb[1], rgb[2], SRGBColorSpace);
}

/** A CSS colour string for a 2D canvas from an sRGB triple. */
function cssColor(rgb: readonly [number, number, number]): string {
  const channel = (v: number): number => Math.round(Math.min(1, Math.max(0, v)) * 255);
  return `rgb(${channel(rgb[0])}, ${channel(rgb[1])}, ${channel(rgb[2])})`;
}

/**
 * The ground texture: one grid cell, ground colour with a line along two edges, repeated
 * across the plane. Mip-mapped and anisotropic, so the grid stays clean toward the horizon.
 */
function buildGroundTexture(doc: Document, maxAnisotropy: number): CanvasTexture {
  const tile = doc.createElement("canvas");
  tile.width = TILE_PX;
  tile.height = TILE_PX;
  const context = tile.getContext("2d");
  if (context === null) {
    throw new Error(
      "render/scene: a 2D canvas is unavailable; the ground texture cannot be built.",
    );
  }
  context.fillStyle = cssColor(GROUND_SRGB);
  context.fillRect(0, 0, TILE_PX, TILE_PX);
  context.fillStyle = cssColor(GRID_SRGB);
  context.fillRect(0, 0, TILE_PX, TILE_LINE_PX);
  context.fillRect(0, 0, TILE_LINE_PX, TILE_PX);
  const texture = new CanvasTexture(tile);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.repeat.set(GROUND_CONFIG.cells, GROUND_CONFIG.cells);
  texture.minFilter = LinearMipmapLinearFilter;
  texture.anisotropy = maxAnisotropy;
  return texture;
}

/**
 * Create the run renderer in `host`. Throws when the host has no window or WebGL is
 * unavailable; on failure `host` is left as it was.
 */
export const createRunRenderer: CreateRunRenderer = (host: HTMLElement): RunRenderer => {
  const doc = host.ownerDocument;
  const view = doc.defaultView;
  if (view === null) {
    throw new Error("render/scene: the host element has no window; the run renderer cannot start.");
  }

  const canvas = doc.createElement("canvas");
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.style.display = "block";

  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "high-performance",
    });
  } catch (cause) {
    throw new Error("render/scene: WebGL is unavailable; the run renderer cannot start.", {
      cause,
    });
  }
  renderer.setPixelRatio(1);

  try {
    return assemble(host, doc, view, canvas, renderer);
  } catch (error) {
    // Anything that fails after the context exists must not leak it.
    renderer.dispose();
    renderer.forceContextLoss();
    throw error;
  }
};

/** Build the scene and the per-frame driver around an existing renderer. */
function assemble(
  host: HTMLElement,
  doc: Document,
  view: Window & typeof globalThis,
  canvas: HTMLCanvasElement,
  renderer: WebGLRenderer,
): RunRenderer {
  const background = new Color().setRGB(
    BACKGROUND_COLOR.r,
    BACKGROUND_COLOR.g,
    BACKGROUND_COLOR.b,
    SRGBColorSpace,
  );

  // --- World root: ground, lights, fog (`09` §2.4). ---
  const scene = new Scene();
  scene.background = background;
  scene.fog = new Fog(
    background,
    RENDER_DISTANCE_M * FOG_CONFIG.nearFraction,
    RENDER_DISTANCE_M * FOG_CONFIG.farFraction,
  );
  const worldRoot = new Group();
  const actorsRoot = new Group();
  scene.add(worldRoot, actorsRoot);

  const groundSize = GROUND_CONFIG.cells * GROUND_CONFIG.cellM;
  const groundGeometry = new PlaneGeometry(groundSize, groundSize);
  groundGeometry.rotateX(-Math.PI / 2);
  const groundTexture = buildGroundTexture(doc, renderer.capabilities.getMaxAnisotropy());
  const groundMaterial = new MeshLambertMaterial({ map: groundTexture });
  const ground = new Mesh(groundGeometry, groundMaterial);
  const hemisphere = new HemisphereLight(srgbColor(SKY_SRGB), srgbColor(BOUNCE_SRGB), 1.4);
  const sun = new DirectionalLight(0xffffff, 1.8);
  sun.position.set(30, 60, 20);
  worldRoot.add(ground, hemisphere, sun);

  // --- Actors root: one InstancedMesh per registry kind, reading the bridge's pools. ---
  const bridge = createSnapshotBridge();
  const geometries: BufferGeometry[] = [];
  const materials: Material[] = [];
  const meshes: InstancedMesh[] = [];
  for (let i = 0; i < VISUALS.length; i += 1) {
    const visual = VISUALS[i]!;
    const pool = bridge.pools[i]!;
    const geometry = buildShape(visual.shape);
    const material = visual.lit
      ? new MeshLambertMaterial({ flatShading: true })
      : new MeshBasicMaterial();
    const mesh = new InstancedMesh(geometry, material, pool.capacity);
    mesh.instanceMatrix = new InstancedBufferAttribute(pool.matrices, MATRIX_FLOATS);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.instanceColor = new InstancedBufferAttribute(pool.colors, COLOR_FLOATS);
    mesh.instanceColor.setUsage(DynamicDrawUsage);
    // Instances move every frame and rows past the render distance are never written, so
    // the mesh-level bounding sphere would be stale; the GPU clips per instance.
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.visible = false;
    actorsRoot.add(mesh);
    geometries.push(geometry);
    materials.push(material);
    meshes.push(mesh);
  }

  const camera = new PerspectiveCamera(
    CAMERA_CONFIG.fovDeg,
    1,
    CAMERA_CONFIG.nearM,
    CAMERA_CONFIG.farM,
  );
  const rig = createCameraRig();
  let aimYaw = 0;
  let aimPitch: number = CAMERA_CONFIG.defaultPitchRad;

  // --- Sizing: the buffer follows the host and the device pixel ratio. ---
  const size: DrawingBufferSize = { width: 1, height: 1, aspect: 1 };
  let appliedWidth = 0;
  let appliedHeight = 0;
  let disposed = false;

  const resize = (): void => {
    if (disposed) return;
    computeDrawingBuffer(
      host.clientWidth,
      host.clientHeight,
      view.devicePixelRatio,
      RESOLUTION_SCALE,
      size,
    );
    if (size.width === appliedWidth && size.height === appliedHeight) return;
    appliedWidth = size.width;
    appliedHeight = size.height;
    renderer.setSize(size.width, size.height, false);
    camera.aspect = size.aspect;
    camera.updateProjectionMatrix();
  };

  const observer = new view.ResizeObserver(resize);
  observer.observe(host);

  // A change of device pixel ratio (a window moved between screens, browser zoom) does not
  // always resize the host, so a resolution media query watches it. It fires once per
  // change and is re-armed for the new ratio.
  let ratioQuery: MediaQueryList | null = null;
  const onRatioChange = (): void => {
    resize();
    watchRatio();
  };
  const watchRatio = (): void => {
    if (disposed) return;
    ratioQuery?.removeEventListener("change", onRatioChange);
    ratioQuery = view.matchMedia(`(resolution: ${view.devicePixelRatio}dppx)`);
    ratioQuery.addEventListener("change", onRatioChange, { once: true });
  };
  watchRatio();

  host.appendChild(canvas);
  resize();

  return {
    canvas,

    resize,

    draw(
      snapshot: Readonly<RenderSnapshot>,
      dtSeconds: number,
      input: Readonly<InputFrame> | null,
    ): void {
      if (disposed) return;
      if (input !== null) {
        aimYaw = input.aimYaw;
        aimPitch = input.aimPitch;
      }

      bridge.update(snapshot);
      const player = bridge.player;
      const pose = rig.update(dtSeconds, player.x, player.y, player.z, aimYaw, aimPitch);
      camera.position.set(pose.eyeX, pose.eyeY, pose.eyeZ);
      camera.lookAt(pose.pivotX, pose.pivotY, pose.pivotZ);

      for (let i = 0; i < meshes.length; i += 1) {
        const pool = bridge.pools[i]!;
        const mesh = meshes[i]!;
        const live = pool.live;
        mesh.count = live;
        mesh.visible = live > 0;
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor!.needsUpdate = true;
      }

      // The ground follows in whole cells so the grid stays fixed in the world.
      const cell = GROUND_CONFIG.cellM;
      const groundX = Math.round(pose.pivotX / cell) * cell;
      const groundZ = Math.round(pose.pivotZ / cell) * cell;
      ground.position.set(groundX, 0, groundZ);

      renderer.render(scene, camera);
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      observer.disconnect();
      ratioQuery?.removeEventListener("change", onRatioChange);
      ratioQuery = null;
      for (let i = 0; i < meshes.length; i += 1) {
        meshes[i]!.dispose();
        geometries[i]!.dispose();
        materials[i]!.dispose();
      }
      groundGeometry.dispose();
      groundMaterial.dispose();
      groundTexture.dispose();
      canvas.remove();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
