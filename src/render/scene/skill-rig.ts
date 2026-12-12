/**
 * `render/scene/skill-rig` — mounts the layered normal-skill effects into the run renderer
 * (`23` §2, §6, R-25.7). L4.
 *
 * The rig owns the skill stage (`render/effects`), builds it once the ultimates' files are loaded
 * (it shares their flipbook and depth pre-pass uniforms by reference) and pre-compiles it against the
 * post chain's HDR target. Its small distortion rings go through the ultimates' shared pass whenever
 * no ultimate is using it. On the LOW tier (no pass) the rings are dropped.
 */

import { Vector3, type Camera, type Scene, type WebGLRenderer } from "three";
import { createSkillStage, type AttachedBodies, type SkillStage } from "@/render/effects";
import type { PostChain } from "./post";
import type { UltimateRig } from "./ultimate-rig";

/** The rig's counters a test or the browser spec reads. */
export interface SkillRigStats {
  /** Whether the stage is built. */
  ready: boolean;
  /** Draw calls the layered skills cost this frame. */
  drawCalls: number;
  /** Casts the stage took. */
  casts: number;
  /** Hits the stage took. */
  impacts: number;
  /** Whether a skill ring went through the distortion pass this frame. */
  distorting: boolean;
}

export interface SkillRig {
  readonly stage: SkillStage;
  readonly stats: SkillRigStats;
  /** Whether a layered effect owns `skillId` (the primitive layers must not play it). */
  handles(skillId: string): boolean;
  cast(
    skillId: string,
    x: number,
    y: number,
    z: number,
    yaw: number,
    tx: number,
    tz: number,
    hasTarget: boolean,
    maxed?: boolean,
    radiusM?: number,
  ): boolean;
  impact(skillId: string, x: number, y: number, z: number, yaw: number): boolean;
  /** Per frame, before the effect mesh lays out: route the bodies and upload. */
  update(
    timeS: number,
    bodies: AttachedBodies,
    playerX: number,
    playerY: number,
    playerZ: number,
    reducedMotion: boolean,
  ): void;
  /** Per frame, after the ultimates' update has set the shared pass: add the skills' small ring when no ultimate uses it. */
  applyDistortion(): void;
  dispose(): void;
}

export interface SkillRigOptions {
  readonly renderer: WebGLRenderer;
  readonly scene: Scene;
  readonly camera: Camera & { near: number; far: number; fov: number };
  readonly effectsRoot: import("three").Group;
  readonly post: PostChain | null;
  readonly ultimates: UltimateRig;
  readonly lowEffects: boolean;
}

/** World metres to uv heights at `distance`, from the camera's vertical field. */
function uvHeightPerMetre(fov: number, distance: number): number {
  const fovRad = (fov * Math.PI) / 180;
  return 1 / Math.max(1e-3, 2 * Math.tan(fovRad / 2) * distance);
}

export function createSkillRig(options: SkillRigOptions): SkillRig {
  const { renderer, scene, camera, effectsRoot, post, ultimates, lowEffects } = options;
  const high = post !== null && !lowEffects;
  const stage = createSkillStage(ultimates.stage.shared, !high);
  effectsRoot.add(stage.root);
  const stats: SkillRigStats = {
    ready: false,
    drawCalls: 0,
    casts: 0,
    impacts: 0,
    distorting: false,
  };
  const projected = new Vector3();
  let disposed = false;

  const rig: SkillRig = {
    stage,
    stats,
    handles: (skillId) => stage.handles(skillId),
    cast(skillId, x, y, z, yaw, tx, tz, hasTarget, maxed, radiusM): boolean {
      const ok = stage.cast(skillId, x, y, z, yaw, tx, tz, hasTarget, maxed, radiusM);
      if (ok) stats.casts += 1;
      return ok;
    },
    impact(skillId, x, y, z, yaw): boolean {
      const ok = stage.impact(skillId, x, y, z, yaw);
      if (ok) stats.impacts += 1;
      return ok;
    },
    update(timeS, bodies, playerX, playerY, playerZ, reducedMotion): void {
      if (disposed) return;
      // The ultimates' files carry the flipbook the skills read: build once they are in.
      if (!stage.ready && ultimates.stats.ready) {
        stage.build();
        const previous = renderer.getRenderTarget();
        if (post !== null) renderer.setRenderTarget(post.target);
        stage.precompile(renderer, camera, scene);
        renderer.setRenderTarget(previous);
        stats.ready = true;
      }
      stage.update(timeS, bodies, playerX, playerY, playerZ, reducedMotion);
      stats.drawCalls = stage.drawCalls;
    },
    applyDistortion(): void {
      if (disposed) return;
      const distortion = ultimates.distortion;
      stats.distorting = false;
      const ring = stage.post;
      if (distortion === null || ring === null || ultimates.stage.post !== null) return;
      projected.copy(ring.centre).project(camera);
      const dist = Math.max(0.1, camera.position.distanceTo(ring.centre));
      const perM = uvHeightPerMetre(camera.fov, dist);
      const s = distortion.state;
      s.shockX = projected.x * 0.5 + 0.5;
      s.shockY = projected.y * 0.5 + 0.5;
      s.shockR = ring.radiusM * perM;
      s.shockW = Math.max(0.01, ring.widthM * perM * 0.5);
      s.shockAmt = ring.amt;
      distortion.enabled = distortion.wanted();
      stats.distorting = distortion.enabled;
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      stage.dispose();
    },
  };
  return rig;
}
