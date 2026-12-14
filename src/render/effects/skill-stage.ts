/**
 * `render/effects/skill-stage` — runs the layered normal-skill effects (`23` §2, §6, R-25.7). L4,
 * three.js.
 *
 * The stage owns one pre-built {@link SkillFx} per entry of {@link SKILL_FX_DEFS}: instanced layers
 * of fixed capacity that every cast, projectile and hit of the skill, wherever it is, writes into.
 * Nothing is allocated after the build and the draw calls are fixed by the layers. The registry is
 * data ({@link SKILL_FX_DEFS}, {@link SKILL_BUILDERS}); an event looks the skill up and never
 * branches on it. The stage reads the shared uniforms of the ultimates (depth pre-pass, flipbook) by
 * reference, so one depth pre-pass serves every translucent effect.
 */

import { Group, Vector3, type Camera, type Scene, type WebGLRenderer } from "three";
import type { AttachedBodies } from "./attached";
import { SKILL_FX_DEFS, skillFxIndex } from "./skill-fx-data";
import {
  createSkillEnv,
  createSkillLayers,
  createSkillShared,
  type InstLayer,
  type SkillBuilder,
  type SkillFx,
  type SkillShared,
  type SkillShockRequest,
} from "./skill-kit";
import { emberMoteBuilder, cinderBoltBuilder } from "./skill-mage-fire";
import {
  creepingBlightBuilder,
  flameNovaBuilder,
  infernoMaelstromBuilder,
  voltaicArcBuilder,
} from "./skill-mage-misc";
import { frostShardBuilder, glacialBloomBuilder } from "./skill-mage-ice";
import { mageBlinkBuilder } from "./skill-mage-blink";
import { thunderfallBuilder } from "./skill-mage-thunder";
import { starFallBuilder } from "./skill-star-fall";
import { VFX_REDUCED_FLASH_MULT } from "./constants";
import { VFX_SETS } from "./sets";
import type { UltShared } from "./ult-material";

/** The builders, one per entry of {@link SKILL_FX_DEFS}: adding a skill is one record and one line here. */
export const SKILL_BUILDERS: readonly SkillBuilder[] = [
  emberMoteBuilder,
  cinderBoltBuilder,
  frostShardBuilder,
  glacialBloomBuilder,
  voltaicArcBuilder,
  flameNovaBuilder,
  creepingBlightBuilder,
  infernoMaelstromBuilder,
  mageBlinkBuilder,
  thunderfallBuilder,
  starFallBuilder,
];

/** The distortion the stage asks of the shared pass this frame (world space; the rig converts it). */
export interface SkillPost {
  readonly centre: Vector3;
  radiusM: number;
  widthM: number;
  amt: number;
}

export interface SkillStage {
  readonly root: Group;
  readonly shared: SkillShared;
  readonly ready: boolean;
  /** Draw calls this frame (visible layers). */
  readonly drawCalls: number;
  /** The small ring to distort, or `null` when none is spreading. */
  readonly post: SkillPost | null;
  /** Whether `skillId` has a layered effect. */
  handles(skillId: string): boolean;
  build(): void;
  precompile(renderer: WebGLRenderer, camera: Camera, scene: Scene): void;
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
  /**
   * Advance to `timeS`: route the projectile bodies of layered skills into their layers (and remove
   * them from `bodies`, so the primitive layers do not draw them again), keep auras, upload.
   */
  update(
    timeS: number,
    bodies: AttachedBodies,
    playerX: number,
    playerY: number,
    playerZ: number,
    reduced: boolean,
  ): void;
  dispose(): void;
}

/** The ring the distortion pass draws: its band, in metres. */
const SHOCK_WIDTH_M = 0.5;

/**
 * `ultShared`: the ultimates' shared uniforms (same objects: one depth pre-pass, one flipbook).
 * `lowTier`: the LOW tier (R-25.14) keeps fewer particles.
 */
export function createSkillStage(ultShared: UltShared, lowTier: boolean): SkillStage {
  for (const def of SKILL_FX_DEFS) {
    if (!SKILL_BUILDERS.some((b) => b.skillId === def.skillId)) {
      throw new Error(`render/effects/skill-stage: "${def.skillId}" has no builder (R-25.7)`);
    }
  }
  const shared = createSkillShared(ultShared);
  const layers = createSkillLayers();
  const root = layers.group;
  const request: SkillShockRequest = {
    active: false,
    x: 0,
    y: 0,
    z: 0,
    t0: 0,
    maxR: 0,
    speed: 0,
    amt: 0,
  };
  const post: SkillPost = { centre: new Vector3(), radiusM: -1, widthM: SHOCK_WIDTH_M, amt: 0 };
  const fxs: (SkillFx | null)[] = SKILL_FX_DEFS.map(() => null);
  const all: InstLayer[] = [];
  const perFx: number[] = SKILL_FX_DEFS.map(() => 0);
  // The effect of each set slot, so a body routes without looking a skill id up.
  const fxOfSet = new Int16Array(VFX_SETS.length).fill(-1);
  VFX_SETS.forEach((set, i) => {
    fxOfSet[i] = skillFxIndex(set.skillId);
  });
  const bodyCount = new Int16Array(SKILL_FX_DEFS.length);
  // Whether the last cast of each skill was at its maximum level.
  const maxedFx = new Uint8Array(SKILL_FX_DEFS.length);
  let built = false;
  let drawCalls = 0;
  let nowS = 0;
  let playerX = 0;
  let playerY = 0;
  let playerZ = 0;

  const stage: SkillStage = {
    root,
    shared,
    get ready(): boolean {
      return built;
    },
    get drawCalls(): number {
      return drawCalls;
    },
    get post(): SkillPost | null {
      return post.amt > 0 && post.radiusM >= 0 ? post : null;
    },
    handles(skillId: string): boolean {
      return built && skillFxIndex(skillId) >= 0;
    },
    build(): void {
      if (built) return;
      SKILL_FX_DEFS.forEach((def, i) => {
        const builder = SKILL_BUILDERS.find((b) => b.skillId === def.skillId)!;
        const before = all.length;
        const env = createSkillEnv(def, shared, layers, lowTier, request, all);
        fxs[i] = builder.build(env);
        perFx[i] = all.length - before;
        if (perFx[i]! > def.drawCalls) {
          throw new Error(
            `render/effects/skill-stage: "${def.skillId}" builds ${perFx[i]} layers, over its ${def.drawCalls} (R-25.7)`,
          );
        }
      });
      built = true;
      root.visible = true;
    },
    precompile(renderer, camera, scene): void {
      layers.precompile(renderer, camera, scene, shared.uTime);
      root.visible = true;
    },
    cast(skillId, x, y, z, yaw, tx, tz, hasTarget, maxed, radiusM = 0): boolean {
      const i = skillFxIndex(skillId);
      const fx = i < 0 || !built ? null : fxs[i]!;
      if (fx === null) return false;
      // The skill's level is read from its cast; its hits (which arrive later) draw the same look.
      maxedFx[i] = maxed === true ? 1 : 0;
      fx.cast?.({ x, y, z, yaw, tx, tz, hasTarget, maxed: maxed === true, radiusM }, nowS);
      return true;
    },
    impact(skillId, x, y, z, yaw): boolean {
      const i = skillFxIndex(skillId);
      const fx = i < 0 || !built ? null : fxs[i]!;
      if (fx === null) return false;
      fx.impact?.(
        {
          x,
          y,
          z,
          yaw,
          fromX: playerX,
          fromY: playerY,
          fromZ: playerZ,
          maxed: maxedFx[i] === 1,
        },
        nowS,
      );
      return true;
    },
    update(timeS, bodies, px, py, pz, reduced): void {
      if (!built) return;
      nowS = timeS;
      playerX = px;
      playerY = py;
      playerZ = pz;
      shared.uTime.value = timeS;
      shared.uFlash.value = reduced ? VFX_REDUCED_FLASH_MULT : 1;
      for (const layer of all) layer.beginBodies();
      bodyCount.fill(0);
      // Route the bodies of layered skills, compacting the rest in place.
      let keep = 0;
      for (let b = 0; b < bodies.count; b += 1) {
        const fxIdx = fxOfSet[bodies.setIdx[b]!]!;
        if (fxIdx >= 0 && bodyCount[fxIdx]! < SKILL_FX_DEFS[fxIdx]!.bodiesMax) {
          bodyCount[fxIdx] = bodyCount[fxIdx]! + 1;
          fxs[fxIdx]!.body?.(bodies.x[b]!, bodies.y[b]!, bodies.z[b]!, bodies.yaw[b]!, timeS);
          continue;
        }
        if (keep !== b) {
          bodies.setIdx[keep] = bodies.setIdx[b]!;
          bodies.x[keep] = bodies.x[b]!;
          bodies.y[keep] = bodies.y[b]!;
          bodies.z[keep] = bodies.z[b]!;
          bodies.yaw[keep] = bodies.yaw[b]!;
          bodies.glow[keep] = bodies.glow[b]!;
        }
        keep += 1;
      }
      bodies.count = keep;
      for (const fx of fxs) fx?.frame?.(timeS, px, py, pz, reduced);
      let calls = 0;
      for (const layer of all) {
        layer.endBodies();
        layer.flush(timeS);
        if (layer.drawing) calls += 1;
      }
      drawCalls = calls;
      if (request.active && !reduced) {
        const age = timeS - request.t0;
        const radius = age * request.speed;
        if (age >= 0 && radius < request.maxR) {
          post.centre.set(request.x, request.y, request.z);
          post.radiusM = radius;
          post.widthM = SHOCK_WIDTH_M;
          post.amt = request.amt * (1 - radius / request.maxR);
        } else {
          request.active = false;
          post.amt = 0;
          post.radiusM = -1;
        }
      } else {
        request.active = false;
        post.amt = 0;
        post.radiusM = -1;
      }
    },
    dispose(): void {
      layers.dispose();
      all.length = 0;
      fxs.fill(null);
      built = false;
    },
  };
  return stage;
}
