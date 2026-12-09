/**
 * `render/effects/ult-stage` — runs the staged ultimates (`23` §3, §5, R-25.14). L4, three.js.
 *
 * The stage owns one pre-built {@link UltFx} per registry entry, a pooled instance a cast
 * restarts, so a cast allocates nothing and the draw calls, lights and shockwaves are fixed at
 * build. One ultimate plays at a time (one shockwave pass). The registry is data
 * ({@link ULT_DEFS} and {@link ULT_BUILDERS}); a cast looks the skill up and never branches on it.
 */

import { Group, PointLight, type Camera, type Scene, type WebGLRenderer } from "three";
import { ULT_DEFS, ultEndS, ultImpactAtS, ultIndex } from "./ult-data";
import type { UltAssets, UltCast, UltFx, UltPost } from "./ult-fx";
import { arcBuilder } from "./ult-arc";
import { galeBuilder } from "./ult-gale";
import { mawBuilder } from "./ult-maw";
import { meteorBuilder } from "./ult-meteor";
import { createUltShared, rampOf, type UltShared } from "./ult-material";
import type { UltBuilder } from "./ult-fx";

/** The builders, one per entry of {@link ULT_DEFS}: adding an ultimate is one record and one line here. */
export const ULT_BUILDERS: readonly UltBuilder[] = [
  meteorBuilder,
  galeBuilder,
  arcBuilder,
  mawBuilder,
];

/** What a run reads of the stage. */
export interface UltStage {
  /** The effects root the ultimates' groups and lights live under. */
  readonly root: Group;
  /** The shared uniforms the render rig feeds (depth pre-pass). */
  readonly shared: UltShared;
  /** Whether the meshes are built (the files are loaded). */
  readonly ready: boolean;
  /** Whether an ultimate is drawing now. */
  readonly active: boolean;
  /** Draw calls of the playing ultimate this frame, `0` when none. */
  readonly drawCalls: number;
  /** The playing ultimate's post-pass state, or `null`. */
  readonly post: UltPost | null;
  /** Point lights the stage keeps in the scene, parked or lit. */
  readonly lightCount: number;
  /** The playing ultimate's hit-feel weight (`UltDef.impactWeight`), 0 when none plays. */
  readonly impactWeight: number;
  /** Build the meshes from the loaded files. */
  build(assets: UltAssets): void;
  /** Compile every ultimate's programs. */
  precompile(renderer: WebGLRenderer, camera: Camera, scene: Scene): void;
  /**
   * Start `skillId`'s ultimate, landing `landAheadM` ahead of `(x, z)` along `yaw`, falling from the
   * side away from the camera at `(camX, camZ)`. Returns `false` for a skill with none.
   */
  cast(
    skillId: string,
    x: number,
    y: number,
    z: number,
    yaw: number,
    camX: number,
    camZ: number,
  ): boolean;
  /** Advance the playing ultimate by `dtS` seconds and pose it; `true` on the frame it reaches its impact. */
  update(dtS: number, reducedMotion: boolean): boolean;
  /** Stop whatever plays. */
  stop(): void;
  dispose(): void;
}

/** `lowTier`: the LOW tier (R-25.14): no depth pre-pass, fewer particles. */
export function createUltStage(near: number, far: number, lowTier: boolean): UltStage {
  for (const def of ULT_DEFS) {
    if (!ULT_BUILDERS.some((b) => b.skillId === def.skillId)) {
      throw new Error(`render/effects/ult-stage: "${def.skillId}" has no builder (R-25.14)`);
    }
  }
  const root = new Group();
  const shared = createUltShared(near, far);
  const fxs: (UltFx | null)[] = ULT_DEFS.map(() => null);
  // R-25.14: one light for every staged ultimate, parked at intensity 0 and kept in the scene.
  const light = new PointLight(0xff6a1f, 0, 30, 2);
  root.add(light);
  let playing = -1;
  let ageS = 0;
  let built = false;
  let assetsHeld: UltAssets | null = null;
  const result: UltStage = {
    root,
    shared,
    get ready(): boolean {
      return built;
    },
    get active(): boolean {
      return playing >= 0;
    },
    get drawCalls(): number {
      return playing >= 0 ? fxs[playing]!.drawCalls : 0;
    },
    get post(): UltPost | null {
      return playing >= 0 ? fxs[playing]!.post : null;
    },
    get impactWeight(): number {
      return playing >= 0 ? ULT_DEFS[playing]!.impactWeight : 0;
    },
    get lightCount(): number {
      return 1;
    },
    build(assets: UltAssets): void {
      if (built) return;
      assetsHeld = assets;
      shared.uFlip.value = assets.flipbook;
      ULT_DEFS.forEach((def, i) => {
        const builder = ULT_BUILDERS.find((b) => b.skillId === def.skillId)!;
        const fx = builder.build({ def, shared, ramp: rampOf(def.colour), assets, lowTier, light });
        fxs[i] = fx;
        root.add(fx.group);
      });
      built = true;
    },
    precompile(renderer: WebGLRenderer, camera: Camera, scene: Scene): void {
      for (const fx of fxs) fx?.precompile(renderer, camera, scene);
    },
    cast(skillId, x, y, z, yaw, camX, camZ): boolean {
      const i = ultIndex(skillId);
      if (i < 0 || !built) return false;
      if (playing >= 0 && playing !== i) fxs[playing]!.hide();
      const def = ULT_DEFS[i]!;
      const lx = x + Math.sin(yaw) * def.landAheadM;
      const lz = z + Math.cos(yaw) * def.landAheadM;
      let fromX = lx - camX;
      let fromZ = lz - camZ;
      const len = Math.hypot(fromX, fromZ);
      if (len > 1e-4) {
        fromX /= len;
        fromZ /= len;
      } else {
        fromX = Math.sin(yaw);
        fromZ = Math.cos(yaw);
      }
      const cast: UltCast = {
        x: lx,
        y,
        z: lz,
        fromX,
        fromZ,
        aimX: Math.sin(yaw),
        aimZ: Math.cos(yaw),
      };
      fxs[i]!.start(cast);
      playing = i;
      ageS = 0;
      return true;
    },
    update(dtS: number, reducedMotion: boolean): boolean {
      if (playing < 0) return false;
      const before = ageS;
      ageS += dtS;
      const def = ULT_DEFS[playing]!;
      if (ageS >= ultEndS(def)) {
        fxs[playing]!.hide();
        playing = -1;
        return false;
      }
      fxs[playing]!.update(ageS, reducedMotion);
      const at = ultImpactAtS(def);
      // An ultimate with no hit feel (a buff) never reports an impact.
      return before < at && ageS >= at && def.impactWeight > 0;
    },
    stop(): void {
      if (playing >= 0) fxs[playing]!.hide();
      playing = -1;
    },
    dispose(): void {
      for (const fx of fxs) fx?.dispose();
      fxs.fill(null);
      root.removeFromParent();
      if (assetsHeld !== null) {
        assetsHeld.rock.dispose();
        assetsHeld.chunk.dispose();
        assetsHeld.flipbook.dispose();
        for (const key of Object.keys(assetsHeld.models)) assetsHeld.models[key]!.dispose();
        assetsHeld = null;
      }
      playing = -1;
      built = false;
    },
  };
  return result;
}
