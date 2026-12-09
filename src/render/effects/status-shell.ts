/**
 * `render/effects/status-shell` — the ice shell round a frozen body (`R-30.10`). L4, browser
 * (three.js): one instanced mesh of a low faceted block, drawn in one call.
 *
 * Only its front faces are drawn, so a shell costs one layer of fill. It is clear where a face
 * looks at the camera and bright where it turns away, with a hard highlight per facet, so the body
 * stays readable inside it. It does not move, so reduced motion (`R-25.6`) has nothing to still.
 */

import {
  BufferAttribute,
  Color,
  DynamicDrawUsage,
  FrontSide,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from "three";
import { VFX_COLOURS } from "./constants";
import { STATUS_FX_LIVE_MAX } from "./status-looks";

/** Where the layers put a shell; headless callers pass their own. */
export interface ShellSink {
  /** A shell round a body whose base is `(x, y, z)`, `width` across and `height` tall, metres. */
  add(x: number, y: number, z: number, width: number, height: number, yaw: number): void;
}

export interface StatusShells extends ShellSink {
  readonly mesh: InstancedMesh;
  /** Forget the last frame's shells. */
  begin(): void;
  /** Upload the shells added since {@link begin}. */
  commit(): void;
  dispose(): void;
}

const VERTEX = /* glsl */ `
varying vec3 vViewPos;
void main() {
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  vViewPos = -mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`;

// R-29.13: no normalize() of a zero vector, and every pow() base is clamped at 0.
const FRAGMENT = /* glsl */ `
varying vec3 vViewPos;
uniform vec3 uBody;
uniform vec3 uEdge;
void main() {
  vec3 fc = cross(dFdx(vViewPos), dFdy(vViewPos));
  float fl = length(fc);
  vec3 n = fl > 1.0e-10 ? fc / fl : vec3(0.0, 0.0, 1.0);
  float vl = length(vViewPos);
  vec3 v = vl > 1.0e-6 ? vViewPos / vl : vec3(0.0, 0.0, 1.0);
  float rim = pow(clamp(1.0 - abs(dot(n, v)), 0.0, 1.0), 1.5);
  float glint = pow(max(dot(n, vec3(-0.408, 0.707, 0.577)), 0.0), 12.0);
  float a = clamp(0.3 + 0.5 * rim + 0.4 * glint, 0.0, 0.92);
  vec3 col = mix(uBody, uEdge, clamp(rim + glint, 0.0, 1.0));
  gl_FragColor = vec4(col * a, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** A unit-wide, unit-tall block standing on its base, its corners pushed in and out. */
function shellGeometry(): IcosahedronGeometry {
  const g = new IcosahedronGeometry(0.5, 1);
  const pos = g.getAttribute("position") as BufferAttribute;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    // The same corner of two faces moves the same way, so the block stays closed.
    const k = 1 + 0.22 * Math.sin(x * 23.1 + y * 17.3 + z * 29.7);
    pos.setXYZ(i, x * k, y * k + 0.5, z * k);
  }
  return g;
}

export function createStatusShells(): StatusShells {
  const geometry = shellGeometry();
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      uBody: { value: new Color(VFX_COLOURS.water.primary) },
      uEdge: { value: new Color(VFX_COLOURS.water.accent) },
    },
    transparent: true,
    depthWrite: false,
    side: FrontSide,
    premultipliedAlpha: true,
  });
  const mesh = new InstancedMesh(geometry, material, STATUS_FX_LIVE_MAX);
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.count = 0;
  mesh.visible = false;
  mesh.frustumCulled = false;
  mesh.renderOrder = 7;
  const matrix = new Matrix4();
  const position = new Vector3();
  const turn = new Quaternion();
  const scale = new Vector3();
  const up = new Vector3(0, 1, 0);
  let count = 0;
  return {
    mesh,
    begin(): void {
      count = 0;
    },
    add(x, y, z, width, height, yaw): void {
      if (count >= STATUS_FX_LIVE_MAX) return;
      matrix.compose(
        position.set(x, y, z),
        turn.setFromAxisAngle(up, yaw),
        scale.set(width, height, width),
      );
      mesh.setMatrixAt(count, matrix);
      count += 1;
    },
    commit(): void {
      mesh.count = count;
      mesh.visible = count > 0;
      if (count > 0) mesh.instanceMatrix.needsUpdate = true;
    },
    dispose(): void {
      mesh.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
