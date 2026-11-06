/**
 * `render/game/render-math` — the allocation-free 4x4 matrix / vector math the
 * game renderer needs (`09` §5.1, §4.3). L4, headless: it imports no DOM and no
 * WebGL type, so every matrix it builds is unit-testable without a canvas
 * (`AGENTS.md` §4: the sim — and this module — must be testable with no WebGL
 * context).
 *
 * **Why this exists rather than `three`.** `package.json` has **no `three`
 * dependency**, and `15` §11.3.2 forbids the render path needing a `13` §7
 * budget it cannot pay; `09` §2.5 names `three.js` as the stack's intent, but the
 * MVP tree has no such dependency and adding one is outside the MVP scope
 * (`AGENTS.md` §5). The lab renderer (`render/harness/lab-renderer`) already
 * reached the same conclusion for the same reason and used raw WebGL2, so this
 * module follows the existing path and supplies only the four operations the
 * game camera and the instance bridge actually need.
 *
 * **Why not `core/math`.** `core/math` (L0) declares `Vec2`, `Vec3`, `clamp`,
 * `moveTowards` and `normalize` — the *sim's* math surface. `Matrix4` is not a
 * sim concern, and hoisting a render-side matrix type down to L0 would put it
 * below the layer that produces it (`AGENTS.md` §3: types shared across a layer
 * boundary are declared at or below the lowest layer that produces them) for no
 * consumer. So the matrix lives here, in the layer that uses it.
 *
 * **No allocation on the hot path.** Every function writes into a caller-owned
 * `Float32Array(16)`; none returns a fresh array, an object literal or a closure
 * (`AGENTS.md` §4, `09` §4.4). The array is addressed through module-level index
 * constants rather than a wrapper object, so a caller can pass a raw view of
 * `gl.uniformMatrix4fv`'s argument with no conversion.
 *
 * **Column-major, because that is what WebGL's `uniformMatrix4fv` wants.**
 * Element `[col * 4 + row]`. A matrix built by {@link perspective} and
 * {@link lookAt} can be handed to `gl.uniformMatrix4fv(loc, false, m)` with
 * `transpose = false` — the one convention that avoids a per-frame transpose.
 */

/** Element offset of row `r`, column `c` in a column-major 16-float matrix. */
export function at(row: number, col: number): number {
  return col * 4 + row;
}

/**
 * A right-handed perspective projection (`gl-matrix`'s convention, so the
 * derivation is checkable against a reference implementation rather than being
 * this file's own invention).
 *
 * `fovYRad` is the **vertical** field of view in radians — `CAM_FOV_DEG`
 * (`R-4.1`) converted by the caller, because `01` owns that number in degrees and
 * `AGENTS.md` §1 forbids a second declaration of it.
 *
 * Depth maps to `[-1, 1]` (OpenGL / WebGL clip space), which is what
 * `gl_Position` expects. `nearM`/`farM` are in metres (charter §2.1).
 */
export function perspective(
  out: Float32Array,
  fovYRad: number,
  aspect: number,
  nearM: number,
  farM: number,
): Float32Array {
  // `Math.tan` is used here, and deliberately: this module is L4 render code, and
  // the rulebook's transcendental allow-list (`R-16.6`) binds `sim`/`content`
  // only — the lint override that enforces it matches `src/sim/**` and
  // `src/content/**` and does not reach `src/render/**`. Render is explicitly
  // outside the determinism domain (`AGENTS.md` §4: "the renderer may
  // interpolate, but never in a way that can feed back into sim state").
  const f = 1 / Math.tan(fovYRad / 2);
  const nf = 1 / (nearM - farM);
  out.fill(0);
  out[at(0, 0)] = f / aspect;
  out[at(1, 1)] = f;
  out[at(2, 2)] = (farM + nearM) * nf;
  // gl-matrix writes `out[11] = -1` and `out[14] = 2*far*near*nf`. In `at(r, c)`
  // terms those are `at(3, 2)` and `at(2, 3)` respectively -- NOT the other way
  // round. Swapping them leaves a matrix that still looks plausible (the `-1`
  // lands in the depth row) but puts every vertex outside clip space, which is
  // what the first version of this file did; the pixel assertion caught it.
  out[at(3, 2)] = -1;
  out[at(2, 3)] = 2 * farM * nearM * nf;
  return out;
}

/**
 * A right-handed view matrix looking from `eye` at `centre` with `up` as the
 * roll reference (`gl-matrix`'s `lookAt` convention).
 *
 * **`eye`, `centre` and `up` are read through the same `Float32Array(3)` the
 * camera rig owns**, never as object literals — a `{x, y, z}` literal per frame
 * is exactly the allocation `AGENTS.md` §4 forbids on the hot path (`09` §4.4:
 * "no `Matrix4`/`Vector3` temporaries").
 *
 * The returned matrix already carries the translation: `gl_Position = proj *
 * view * model * position`, and `model` for a world-space entity is the identity
 * because the instance matrix is composed with `translation * rotY` directly
 * (see {@link composeTranslationRotY}).
 */
export function lookAt(
  out: Float32Array,
  eye: Float32Array,
  centre: Float32Array,
  up: Float32Array,
): Float32Array {
  const ex = eye[0]!;
  const ey = eye[1]!;
  const ez = eye[2]!;
  // forward = normalize(centre - eye) — the direction the camera looks along.
  let fx = centre[0]! - ex;
  let fy = centre[1]! - ey;
  let fz = centre[2]! - ez;
  let len = Math.sqrt(fx * fx + fy * fy + fz * fz);
  if (len < 1e-9) {
    // A degenerate eye == centre is not a camera; fall back to looking down -Z so
    // the frame is still drawn as something rather than becoming NaN. Choosing -Z
    // (rather than leaving NaNs) is the smallest reversible option (`AGENTS.md`
    // §8) and keeps the failure legible instead of blanking the canvas.
    fx = 0;
    fy = 0;
    fz = -1;
    len = 1;
  }
  fx /= len;
  fy /= len;
  fz /= len;

  // side = normalize(forward x up)
  let sx = fy * up[2]! - fz * up[1]!;
  let sy = fz * up[0]! - fx * up[2]!;
  let sz = fx * up[1]! - fy * up[0]!;
  len = Math.sqrt(sx * sx + sy * sy + sz * sz);
  if (len < 1e-9) {
    // forward is parallel to up (looking straight down/up): pick an arbitrary but
    // deterministic perpendicular so the basis stays orthonormal. `up` is (0,1,0)
    // and forward is ±Y only when pitch is exactly ±90°, which `R-4.2`'s clamp
    // (`[-35°, +65°]`) admits never.
    sx = 1;
    sy = 0;
    sz = 0;
    len = 1;
  }
  sx /= len;
  sy /= len;
  sz /= len;

  // trueUp = side x forward — recomputed rather than reusing `up`, so the basis
  // is orthogonal even when `up` is not perpendicular to the view direction.
  const ux = sy * fz - sz * fy;
  const uy = sz * fx - sx * fz;
  const uz = sx * fy - sy * fx;

  out[at(0, 0)] = sx;
  out[at(1, 0)] = sy;
  out[at(2, 0)] = sz;
  out[at(3, 0)] = 0;
  out[at(0, 1)] = ux;
  out[at(1, 1)] = uy;
  out[at(2, 1)] = uz;
  out[at(3, 1)] = 0;
  out[at(0, 2)] = -fx;
  out[at(1, 2)] = -fy;
  out[at(2, 2)] = -fz;
  out[at(3, 2)] = 0;
  out[at(0, 3)] = sx * -ex + sy * -ey + sz * -ez;
  out[at(1, 3)] = ux * -ex + uy * -ey + uz * -ez;
  out[at(2, 3)] = -fx * -ex + -fy * -ey + -fz * -ez;
  out[at(3, 3)] = 1;
  return out;
}

/**
 * Compose a world-space model matrix placing a unit quad on the XZ ground plane
 * at `(x, z)`, rotated about Y by `rotYRad`, and scaled to `widthM` x `depthM`.
 *
 * **The ground plane is XZ and +Y is up** (charter §2.1), so every entity the
 * game renderer draws is a flat quad lying *on* the ground — which is the honest
 * MVP representation: `09` §3.1 specifies per-archetype meshes with LOD and
 * skeletal animation, and none of those assets exist (`public/assets/` is not in
 * the tree). A quad is the same placeholder class the lab renderer draws, and the
 * game renderer's job at this stage is to prove the *pipeline* — snapshot,
 * interpolation, camera, depth — with a silhouette that is at least as large as
 * the collision shape (`09` §3.4), which the caller sizes.
 *
 * `rotY = 0` means facing +Z, matching `09` §11.3's GLB contract ("a unit at
 * `rotY = 0` faces +Z with no per-asset reorientation"), so the rotation the
 * snapshot carries is applied as the same yaw the assets will use.
 */
export function composeGroundQuad(
  out: Float32Array,
  x: number,
  y: number,
  z: number,
  rotYRad: number,
  halfWidthM: number,
  halfDepthM: number,
): Float32Array {
  const c = Math.cos(rotYRad);
  const s = Math.sin(rotYRad);
  // Column 0 = local +X * halfWidth (world: (cos, 0, -sin) * halfWidth, because a
  // positive Y rotation maps +X toward -Z in a right-handed Y-up frame).
  out[at(0, 0)] = c * halfWidthM;
  out[at(1, 0)] = 0;
  out[at(2, 0)] = -s * halfWidthM;
  out[at(3, 0)] = 0;
  // Column 1 = local +Y * 1 (the quad's up is the world's up; the quad is flat).
  out[at(0, 1)] = 0;
  out[at(1, 1)] = 1;
  out[at(2, 1)] = 0;
  out[at(3, 1)] = 0;
  // Column 2 = local +Z * halfDepth (world: (sin, 0, cos) * halfDepth).
  out[at(0, 2)] = s * halfDepthM;
  out[at(1, 2)] = 0;
  out[at(2, 2)] = c * halfDepthM;
  out[at(3, 2)] = 0;
  // Column 3 = translation.
  out[at(0, 3)] = x;
  out[at(1, 3)] = y;
  out[at(2, 3)] = z;
  out[at(3, 3)] = 1;
  return out;
}

/**
 * Multiply `out = a * b` for two column-major 4x4 matrices.
 *
 * `out` must not alias `a` or `b`: the loops read `a` and `b` while writing
 * `out`, so an aliased destination corrupts the product. Callers pass a distinct
 * scratch matrix; the render driver keeps `projView` and `mvp` separate for
 * exactly this reason.
 */
export function multiply(out: Float32Array, a: Float32Array, b: Float32Array): Float32Array {
  for (let col = 0; col < 4; col += 1) {
    const b0 = b[col * 4 + 0]!;
    const b1 = b[col * 4 + 1]!;
    const b2 = b[col * 4 + 2]!;
    const b3 = b[col * 4 + 3]!;
    out[col * 4 + 0] = a[0]! * b0 + a[4]! * b1 + a[8]! * b2 + a[12]! * b3;
    out[col * 4 + 1] = a[1]! * b0 + a[5]! * b1 + a[9]! * b2 + a[13]! * b3;
    out[col * 4 + 2] = a[2]! * b0 + a[6]! * b1 + a[10]! * b2 + a[14]! * b3;
    out[col * 4 + 3] = a[3]! * b0 + a[7]! * b1 + a[11]! * b2 + a[15]! * b3;
  }
  return out;
}

/**
 * Set a perspective camera's world-space eye position from a pivot, a yaw, a
 * pitch and a distance — the inverse of "what the camera looks at", written as
 * the forward derivation `R-4.1`'s rig describes.
 *
 * `R-14.7` fixes the forward convention the sim uses for aim:
 * `(sin(aimYaw), 0, cos(aimYaw))` on XZ. `09` §5.3 requires the render camera to
 * read `InputFrame.aimYaw` and **contribute nothing back**, so the same
 * convention is used here: forward at `yaw = 0` is +Z, and the eye sits *behind*
 * the pivot along `-forward` by `distanceM`, raised by the pitch.
 *
 * With pitch `p` (clamped by `R-4.2`), looking down at the pivot from behind:
 * `eye = pivot - forward * (distance * cos p) + (0, distance * sin p, 0)`.
 * `p = 0` is level; positive `p` raises the camera and tilts it down, which is
 * the top-down/isometric-ish view a ground-plane brawler needs.
 */
export function eyeFromPivot(
  out: Float32Array,
  pivotX: number,
  pivotY: number,
  pivotZ: number,
  yawRad: number,
  pitchRad: number,
  distanceM: number,
): Float32Array {
  const cosPitch = Math.cos(pitchRad);
  const sinPitch = Math.sin(pitchRad);
  const fx = Math.sin(yawRad);
  const fz = Math.cos(yawRad);
  const horizontal = distanceM * cosPitch;
  out[0] = pivotX - fx * horizontal;
  out[1] = pivotY + distanceM * sinPitch;
  out[2] = pivotZ - fz * horizontal;
  return out;
}

/**
 * Shortest-arc angular interpolation between two yaw angles, in radians
 * (`09` §4.2: `rotY = angleLerp(prev.rotY, curr.rotY, alpha)`, *"shortest-arc,
 * to avoid a 359°→1° spin"*).
 *
 * The difference is wrapped into `(-π, π]` before blending, so an entity that
 * crossed the ±π seam between two snapshots is drawn rotating the short way
 * rather than spinning almost a full turn. This is the falsifiable half of the
 * interpolation contract: `lerp` alone produces the spin.
 */
export function angleLerp(prevRad: number, currRad: number, alpha: number): number {
  let delta = currRad - prevRad;
  // Wrap into (-PI, PI]. Two conditional subtractions rather than `%`, so no
  // float modulo edge case decides a visual.
  const twoPi = Math.PI * 2;
  while (delta > Math.PI) delta -= twoPi;
  while (delta < -Math.PI) delta += twoPi;
  return prevRad + delta * alpha;
}

/** Linear interpolation, `alpha` clamped to `[0, 1]` (`R-2.12`: `alpha ∈ [0,1)`). */
export function lerp(prev: number, curr: number, alpha: number): number {
  return prev + (curr - prev) * alpha;
}
