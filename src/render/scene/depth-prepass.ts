/**
 * `render/scene/depth-prepass` — the shared opaque-depth pre-pass the staged ultimates' soft
 * depth fade reads (`23` §2, R-25.14). L4. HIGH tier only.
 *
 * It draws the scene without the effects root into a depth-only half-resolution target, with one
 * depth material for every object (so the programs it needs do not depend on what the world is
 * drawing, and compile once at load), and only on frames an ultimate is playing: an idle frame
 * costs nothing. The target is owned here and disposed with it.
 */

import {
  BasicDepthPacking,
  Bone,
  Camera,
  Color,
  DepthTexture,
  InstancedMesh,
  Mesh,
  MeshDepthMaterial,
  PlaneGeometry,
  Skeleton,
  SkinnedMesh,
  Group,
  UnsignedIntType,
  WebGLRenderTarget,
  type Object3D,
  type Scene,
  type Texture,
  type WebGLRenderer,
} from "three";
import { VFX_DISTORT_SCALE } from "@/render/effects";

export class DepthPrepass {
  private readonly target: WebGLRenderTarget;
  private readonly material = new MeshDepthMaterial({ depthPacking: BasicDepthPacking });

  constructor(width: number, height: number) {
    this.target = new WebGLRenderTarget(1, 1, {
      depthTexture: new DepthTexture(1, 1, UnsignedIntType),
    });
    this.setSize(width, height);
  }

  /** The depth the effects sample. */
  get texture(): Texture {
    return this.target.depthTexture!;
  }

  /** Draw `scene` from `camera` with `hidden` switched off, then restore it. */
  render(renderer: WebGLRenderer, scene: Scene, camera: Camera, hidden: Object3D): void {
    const wasVisible = hidden.visible;
    const wasOverride = scene.overrideMaterial;
    hidden.visible = false;
    scene.overrideMaterial = this.material;
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    scene.overrideMaterial = wasOverride;
    hidden.visible = wasVisible;
  }

  /** Compile the depth material for a plain and an instanced mesh, against the target it draws into. */
  precompile(renderer: WebGLRenderer, camera: Camera, scene: Scene): void {
    const probe = new Group();
    const plane = new PlaneGeometry(1, 1);
    const coloured = new InstancedMesh(plane, this.material, 1);
    coloured.setColorAt(0, new Color(1, 1, 1));
    const skinned = new SkinnedMesh(plane, this.material);
    skinned.bind(new Skeleton([new Bone()]));
    probe.add(
      new Mesh(plane, this.material),
      new InstancedMesh(plane, this.material, 1),
      coloured,
      skinned,
    );
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    renderer.compile(probe, camera, scene);
    renderer.setRenderTarget(previous);
    plane.dispose();
  }

  setSize(width: number, height: number): void {
    this.target.setSize(
      Math.max(1, Math.floor(width * VFX_DISTORT_SCALE)),
      Math.max(1, Math.floor(height * VFX_DISTORT_SCALE)),
    );
  }

  dispose(): void {
    this.target.dispose();
    this.target.depthTexture?.dispose();
    this.material.dispose();
  }
}
