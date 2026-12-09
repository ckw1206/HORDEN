/**
 * `render/effects/ult-fx` — the contract between a staged ultimate and the stage that runs it
 * (`23` §3, R-25.14). L4, three.js types only.
 */

import type {
  BufferGeometry,
  Camera,
  Group,
  PointLight,
  Scene,
  Texture,
  Vector3,
  WebGLRenderer,
} from "three";
import type { UltDef } from "./ult-data";
import type { UltRamp, UltShared } from "./ult-material";

/** The loaded files a staged ultimate draws from. */
export interface UltAssets {
  readonly rock: BufferGeometry;
  readonly chunk: BufferGeometry;
  /** The baked flipbook atlas, greyscale in R (`assets/flipbook`). */
  readonly flipbook: Texture;
  /** The other built meshes by file stem (`tornado_funnel`, `maw_jaw`, ...), loaded for every ultimate. */
  readonly models: Readonly<Record<string, BufferGeometry>>;
}

/** What a builder reads. */
export interface UltFxEnv {
  readonly def: UltDef;
  readonly shared: UltShared;
  readonly ramp: UltRamp;
  readonly assets: UltAssets;
  /** The LOW tier keeps `VFX_LOW_PARTICLE_FRAC` of its particles. */
  readonly lowTier: boolean;
  /** The one pre-pooled light every staged ultimate shares (R-25.14), parked at intensity 0. */
  readonly light: PointLight;
}

/** Where and from which side a cast lands. */
export interface UltCast {
  /** The impact point on the ground, world metres. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Unit horizontal direction from the impact point toward where the fall begins. */
  readonly fromX: number;
  readonly fromZ: number;
  /** Unit horizontal direction of the cast's aim (the cone's axis). */
  readonly aimX: number;
  readonly aimZ: number;
}

/** What the shared post pass reads each frame: world-space, the rig converts it to the screen. */
export interface UltPost {
  /** The shockwave and haze centre, world metres. */
  readonly centre: Vector3;
  /** The shock ring's radius (negative: none), its band width and its strength. */
  shockRadiusM: number;
  shockWidthM: number;
  shockAmt: number;
  hazeRadiusM: number;
  hazeAmt: number;
  /** The share the scene is darkened by (the sky dim of the anticipation). */
  dim: number;
}

/** One built staged ultimate. */
export interface UltFx {
  readonly group: Group;
  /** The shared light (`UltFxEnv.light`), parked at intensity 0. */
  readonly light: PointLight;
  readonly post: UltPost;
  /** Draw calls this frame (visible meshes). */
  readonly drawCalls: number;
  /** Place the stage for a cast. */
  start(cast: UltCast): void;
  /** Pose every layer at `tS` seconds since the cast. */
  update(tS: number, reducedMotion: boolean): void;
  /** Draw nothing. */
  hide(): void;
  /** Compile every program now, against the scene it draws in (its lights and shadows are part of the program key), so the first cast does not hitch. */
  precompile(renderer: WebGLRenderer, camera: Camera, scene: Scene): void;
  dispose(): void;
}

/** The registry's entry for one staged ultimate: its data and the builder of its layers. */
export interface UltBuilder {
  readonly skillId: string;
  build(env: UltFxEnv): UltFx;
}
