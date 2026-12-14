/**
 * `render/scene/ultimate-rig` — mounts the staged ultimates into the run renderer (`23` §3,
 * R-25.14). L4.
 *
 * It owns the stage (`render/effects`), loads and pre-compiles the ultimates' assets, and on the
 * HIGH tier the shared depth pre-pass and the distortion pass in the post chain. It converts the
 * stage's world-space distortion into the pass's screen-space state each frame. On the LOW tier
 * (no post chain, or low effects) the stage runs with a constant soft fade and fewer particles
 * and there is no depth pre-pass, no distortion and no dim.
 */

import { Vector3, type Camera, type Group, type Scene, type WebGLRenderer } from "three";
import { createUltStage, loadUltAssets, type UltStage } from "@/render/effects";
import { DepthPrepass } from "./depth-prepass";
import { DistortionPass } from "./distortion-pass";
import type { PostChain } from "./post";

/** The rig's counters a test or the browser spec reads. */
export interface UltimateRigStats {
  /** Whether the ultimates are built (the files are loaded). */
  ready: boolean;
  /** Draw calls of the playing ultimate this frame. */
  drawCalls: number;
  /** Casts that started an ultimate. */
  casts: number;
  /** The hit-feel weight (0 to 1) of the ultimate that last reached its impact. */
  impactWeight: number;
  /** Frames the depth pre-pass ran. */
  depthPasses: number;
  /** Whether the distortion pass ran this frame. */
  distorting: boolean;
  /** The sky dim applied this frame. */
  dim: number;
  /** Shader programs the renderer holds (a rise during a cast is a compile hitch). */
  programs: number;
  /** The tier: `high` has the depth pre-pass and the distortion pass. */
  tier: "high" | "low";
}

export interface UltimateRig {
  readonly stage: UltStage;
  /** The shared distortion pass (HIGH tier), or `null`: the skills' small rings use it when no ultimate does. */
  readonly distortion: DistortionPass | null;
  readonly stats: UltimateRigStats;
  /** Settles once the ultimates' files have loaded and compiled, or failed; it never rejects. */
  readonly loaded: Promise<void>;
  /** Start `skillId`'s ultimate for a caster at `(x, y, z)` heading `yaw`; `false` when it has none. */
  cast(skillId: string, x: number, y: number, z: number, yaw: number): boolean;
  /** Advance by `dtS` and push the distortion state; `true` on the frame an ultimate lands. Call after the camera has moved. */
  update(dtS: number, reducedMotion: boolean): boolean;
  /** Run the depth pre-pass when an ultimate needs it. Call right before the post chain draws. */
  beforeRender(): void;
  setSize(width: number, height: number): void;
  dispose(): void;
}

export interface UltimateRigOptions {
  readonly renderer: WebGLRenderer;
  readonly scene: Scene;
  readonly camera: Camera & { near: number; far: number; fov: number };
  /** The root the stage mounts under; hidden during the depth pre-pass. */
  readonly effectsRoot: Group;
  /** The post chain; `null` is the LOW tier. */
  readonly post: PostChain | null;
  /** The camera layer mask of the world (without the damage numbers), for the pre-pass. */
  readonly sceneLayerMask: number;
  /** The renderer's low-effects switch (`?fx=low`, a CPU rasteriser). */
  readonly lowEffects: boolean;
}

/** The ultimate's world radius in the shared uv-height unit, from the camera's vertical field. */
function uvHeightPerMetre(camera: { fov: number }, distance: number): number {
  const fovRad = (camera.fov * Math.PI) / 180;
  return 1 / Math.max(1e-3, 2 * Math.tan(fovRad / 2) * distance);
}

/** The frame after the ultimates are ready on which the pre-pass runs once to compile its programs. */
const PREPASS_WARM_FRAME = 60;

export function createUltimateRig(options: UltimateRigOptions): UltimateRig {
  const { renderer, scene, camera, effectsRoot, post, lowEffects } = options;
  const high = post !== null && !lowEffects;
  const stage = createUltStage(camera.near, camera.far, !high);
  effectsRoot.add(stage.root);
  const stats: UltimateRigStats = {
    ready: false,
    drawCalls: 0,
    casts: 0,
    impactWeight: 0,
    depthPasses: 0,
    distorting: false,
    dim: 0,
    programs: 0,
    tier: high ? "high" : "low",
  };
  // Sized by the renderer's first resize, which follows construction.
  const depth = high ? new DepthPrepass(1, 1) : null;
  const distortion = high ? new DistortionPass(1, 1) : null;
  if (post !== null && distortion !== null) post.composer.insertPass(distortion, 1);
  if (depth !== null) {
    stage.shared.uDepth.value = depth.texture;
    stage.shared.uSoftOn.value = 1;
  }
  const projected = new Vector3();
  let disposed = false;
  let warmFrames = 0;

  const loaded = loadUltAssets()
    .then((assets) => {
      if (disposed) {
        assets.rock.dispose();
        assets.chunk.dispose();
        assets.flipbook.dispose();
        return;
      }
      stage.build(assets);
      // Programs are keyed by the target they draw into: compile against the post chain's HDR target.
      const previous = renderer.getRenderTarget();
      if (post !== null) renderer.setRenderTarget(post.target);
      stage.precompile(renderer, camera, scene);
      renderer.setRenderTarget(previous);
      // The pre-pass and the distortion pass have programs of their own: warm them now too.
      distortion?.precompile(renderer);
      depth?.precompile(renderer, camera, scene);
      stats.ready = true;
      stats.programs =
        (renderer as { info?: { programs?: unknown[] } }).info?.programs?.length ?? 0;
    })
    .catch((error: unknown) => {
      console.warn("render/scene: the ultimate effects did not load", error);
    });

  const rig: UltimateRig = {
    stage,
    distortion,
    stats,
    loaded,
    cast(skillId, x, y, z, yaw): boolean {
      const ok = stage.cast(skillId, x, y, z, yaw, camera.position.x, camera.position.z);
      if (ok) stats.casts += 1;
      return ok;
    },
    update(dtS: number, reducedMotion: boolean): boolean {
      const landed = stage.update(dtS, reducedMotion);
      if (landed) stats.impactWeight = stage.impactWeight;
      stats.drawCalls = stage.drawCalls;
      stats.programs =
        (renderer as { info?: { programs?: unknown[] } }).info?.programs?.length ?? 0;
      if (distortion === null) return landed;
      const p = stage.post;
      const s = distortion.state;
      if (p === null) {
        s.shockAmt = 0;
        s.hazeAmt = 0;
        s.dim = 0;
        distortion.enabled = false;
        stats.distorting = false;
        stats.dim = 0;
        return landed;
      }
      // World metres to uv heights at the centre's distance, with the centre in uv.
      projected.copy(p.centre).project(camera);
      const dist = Math.max(0.1, camera.position.distanceTo(p.centre));
      const perM = uvHeightPerMetre(camera, dist);
      s.shockX = projected.x * 0.5 + 0.5;
      s.shockY = projected.y * 0.5 + 0.5;
      s.hazeX = s.shockX;
      s.hazeY = s.shockY;
      s.shockR = p.shockRadiusM < 0 ? -1 : p.shockRadiusM * perM;
      s.shockW = Math.max(0.01, p.shockWidthM * perM * 0.5);
      s.shockAmt = p.shockAmt;
      s.hazeR = p.hazeRadiusM * perM;
      s.hazeAmt = p.hazeAmt;
      s.dim = p.dim;
      distortion.enabled = distortion.wanted();
      stats.distorting = distortion.enabled;
      stats.dim = s.dim;
      return landed;
    },
    beforeRender(): void {
      if (depth === null) return;
      // One warm-up pre-pass some frames after load, once the world has drawn: its programs (one per
      // object kind drawn) then compile before the first cast, not during it.
      if (!stage.active) {
        if (stats.ready) warmFrames += 1;
        if (warmFrames !== PREPASS_WARM_FRAME) return;
      }
      // The same frame runs the distortion pass once with a null state, so its render targets and
      // programs are first used now, not on the first cast.
      if (!stage.active && distortion !== null) distortion.enabled = true;
      depth.render(renderer, scene, camera, effectsRoot);
      stats.depthPasses += 1;
    },
    setSize(w: number, h: number): void {
      depth?.setSize(w, h);
      distortion?.setSize(w, h);
      stage.shared.uRes.value.set(w, h);
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      stage.dispose();
      if (post !== null && distortion !== null) {
        const i = post.composer.passes.indexOf(distortion);
        if (i >= 0) post.composer.passes.splice(i, 1);
      }
      distortion?.dispose();
      depth?.dispose();
    },
  };
  return rig;
}
