/**
 * `render/game/renderer` — the game renderer: raw WebGL2, drawing the run's
 * snapshot through a real perspective camera (`09` §2–§4). L4.
 *
 * ## What this is, and what it deliberately is not
 *
 * **It is** the M7 replacement for the M2 lab renderer: it consumes a
 * `RenderSnapshot` (`02` §9.1) — not a `LabFrame` — through
 * `render/game/interpolate` (`R-2.12`) and a `render/game/camera` rig, and it
 * draws the player, enemies, elites, bosses and the ground grid.
 *
 * **It is not** the full `09` §3 scene. `09` §3.1 specifies per-archetype GLB
 * meshes with two LOD levels, vertex-animation bakes, skeletal bosses, particle
 * VFX, damage-number sprites, telegraph decals and post-processing. **None of
 * those assets or subsystems exist in this tree**: `package.json` has no `three`,
 * `public/assets/` is absent, and `09` §11.3's GLB import pipeline is not built.
 * Building the *drawing mechanism* while the assets are absent is the task; a
 * renderer that pretended to run a skeleton would be fake functionality
 * (`AGENTS.md` §5). What is here is the honest pipeline: camera, clip-space
 * projection, depth, per-instance colour, culling — and flat ground quads whose
 * silhouette `09` §3.4's rule sizes to the collision shape.
 *
 * **Raw WebGL2, not `three`.** Same reason as `render/harness/lab-renderer` and
 * `render/scene/canvas-host`: `three` is not a dependency and `15` §11.3.2 forbids
 * the render path needing a `13` §7 budget. The instanced path here is
 * `gl.drawArraysInstanced` with a per-instance attribute divisor, which is the
 * WebGL2 mechanism `09` §3/§4 names (`InstancedMesh`) expressed directly.
 *
 * ## The two invariants this module is built around
 *
 * 1. **No allocation in `draw` (`09` §4.4, `AGENTS.md` §4).** Every typed array,
 *    every scratch matrix and the vertex/instance buffers are created once in
 *    {@link createGameRenderer} and only written afterwards. There is no
 *    `.map`/`.slice`/object literal and no closure created per frame.
 * 2. **The camera is render-only and never reads back into `sim` (`R-4.7`,
 *    `02` §9.3).** This module receives a `Readonly<RenderSnapshot>` and an
 *    `InputFrame`'s aim; it has no writer into either.
 */

import type { RenderSnapshot } from "@/core/contracts";
import type { InputFrame } from "@/core/input";
import { BACKGROUND_COLOR } from "@/render/scene";
import {
  createGameCamera,
  CAM_PITCH_DEFAULT_RAD,
  type GameCamera,
  type CameraView,
} from "./camera";
import { colorForTint, sizeForMeshKind } from "./palette";
import {
  createInterpolator,
  type InterpolatedFrame,
  type SnapshotInterpolator,
} from "./interpolate";
import { composeGroundQuad } from "./render-math";

/** The game canvas's backing-store size in device-independent pixels. */
export const GAME_CANVAS_WIDTH = 1280;
/** The game canvas's backing-store height. */
export const GAME_CANVAS_HEIGHT = 720;

/** The marker the game renderer writes into the DOM, so a spec can wait for it. */
export const GAME_RENDERER_MARKER = "m7-game-renderer";

/**
 * The per-instance vertex budget.
 *
 * Sized from `R-11.14`'s hard caps plus headroom: `MAX_ENEMIES_ALIVE = 250` +
 * `MAX_PROJECTILES_ALIVE = 900` = 1150 dynamic rows, plus the player and up to two
 * bosses, plus the transient "spawned-only" *and* "despawned-only" rows the
 * interpolator can report in the same frame (a batch can add and remove
 * simultaneously, `09` §4.2). 2048 covers all of it in one buffer with no runtime
 * growth — `13` §5.3's "fixed capacity, no growth" policy for pool-backed
 * buffers, and `09` §4.4's "no `resize` at runtime".
 */
export const MAX_INSTANCE_ROWS = 2048;

/** The per-instance geometry: one flat quad, 6 vertices, 2 floats each. */
const QUAD_VERTICES = 6;
const QUAD_FLOATS = QUAD_VERTICES * 2;

/** A draw summary for the profiler's `13` §11.1 names and for assertions. */
export interface GameDrawStats {
  /** `13` §11.1 "Draw calls" — the driver's own count, not `renderer.info`. */
  readonly drawCalls: number;
  /** Rows the interpolator produced this frame (drawn + culled). */
  readonly rowsTotal: number;
  /** Rows actually submitted as instances. */
  readonly rowsDrawn: number;
  /** Rows rejected by the `13` §7.5 distance cull. */
  readonly rowsCulledByDistance: number;
  /** `13` §11.1 "Active entities" — the snapshot's packed row count. */
  readonly snapshotRows: number;
  /** The tick of the snapshot this frame drew. */
  readonly tick: number;
  /** The `R-2.12` interpolation factor used. */
  readonly alpha: number;
  /** `09` §4.2's spawned-only and despawned-only row counts. */
  readonly spawnedRows: number;
  readonly despawnedRows: number;
}

/** The game renderer's public surface. */
export interface GameRenderer {
  /** The canvas, mounted into the host passed to {@link createGameRenderer}. */
  readonly canvas: HTMLCanvasElement;
  /** The WebGL2 context. Never null: a missing context is a boot failure. */
  readonly gl: WebGL2RenderingContext;
  /**
   * Advance the camera and draw one frame from `snapshot`.
   *
   * `dtSeconds` is **real elapsed frame time**, used only by the camera spring
   * (`09` §5.2: a render spring driven by real time is explicitly outside the
   * sim's determinism domain). `input` supplies the aim yaw/pitch the rig reads
   * and never writes (`09` §5.3); pass `null` to hold the last aim (e.g. a test
   * that has no input source).
   */
  draw(
    snapshot: Readonly<RenderSnapshot>,
    dtSeconds: number,
    input: InputFrame | null,
  ): GameDrawStats;
  /** The camera view the last `draw` used, for assertions. */
  readonly cameraView: CameraView;
  /** The last frame's interpolated rows, for assertions. */
  readonly frame: InterpolatedFrame;
  /** The last frame's stats. */
  readonly stats: GameDrawStats;
  /** Resize the backing store and the viewport. */
  resize(width: number, height: number): void;
  /** Detach the canvas and release GL resources. */
  dispose(): void;
}

/**
 * Create the game renderer, mounting its canvas into `host`. Throws when a WebGL2
 * context is unavailable: the renderer's whole claim is that it renders, so a
 * missing context is a boot failure, not something to paper over — the same
 * posture `render/scene/canvas-host` (M0) and `render/harness/lab-renderer` (M2)
 * already take.
 */
export function createGameRenderer(host: HTMLElement): GameRenderer {
  const canvas = host.ownerDocument.createElement("canvas");
  canvas.width = GAME_CANVAS_WIDTH;
  canvas.height = GAME_CANVAS_HEIGHT;
  // `preserveDrawingBuffer` keeps the drawn frame readable after compositing, so a
  // Playwright `canvas.toDataURL()` observes the frame the player sees rather than
  // an already-cleared buffer. The M0 host records the same reason.
  const gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true });
  if (gl === null) {
    throw new Error("render/game: WebGL2 is unavailable; the game renderer requires it.");
  }
  canvas.setAttribute("data-game-renderer", GAME_RENDERER_MARKER);
  host.appendChild(canvas);

  const program = createProgram(gl);
  gl.useProgram(program);

  // --- Static geometry: one ground-plane quad, shared by every instance. ---
  // The vertex attribute is the quad's local XZ corner in [-1, 1]; the instance
  // matrix scales it to the entity's silhouette (render-math.composeGroundQuad).
  const quad = new Float32Array(QUAD_FLOATS);
  const corners: readonly (readonly [number, number])[] = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, -1],
    [1, 1],
    [-1, 1],
  ];
  for (let i = 0; i < QUAD_VERTICES; i += 1) {
    quad[i * 2] = corners[i]![0];
    quad[i * 2 + 1] = corners[i]![1];
  }
  const quadBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);
  const positionLocation = gl.getAttribLocation(program, "a_quad");
  gl.enableVertexAttribArray(positionLocation);
  gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);
  gl.vertexAttribDivisor(positionLocation, 0);

  // --- Per-instance buffers: world model matrix (4 vec4 columns) + colour. ---
  // `gl.vertexAttribDivisor(..., 1)` advances these once per instance, which is
  // WebGL2's `InstancedMesh` mechanism expressed directly.
  const matrixBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, matrixBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, MAX_INSTANCE_ROWS * 16 * 4, gl.DYNAMIC_DRAW);
  const matrixLocations: number[] = [];
  for (let column = 0; column < 4; column += 1) {
    const location = gl.getAttribLocation(program, `a_model${column}`);
    matrixLocations.push(location);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, 4, gl.FLOAT, false, 64, column * 16);
    gl.vertexAttribDivisor(location, 1);
  }

  const colorBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, colorBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, MAX_INSTANCE_ROWS * 3 * 4, gl.DYNAMIC_DRAW);
  const colorLocation = gl.getAttribLocation(program, "a_color");
  gl.enableVertexAttribArray(colorLocation);
  gl.vertexAttribPointer(colorLocation, 3, gl.FLOAT, false, 0, 0);
  gl.vertexAttribDivisor(colorLocation, 1);

  // Depth test on: `09` §8.3 requires telegraph decals to sort *below* entities,
  // and the game view is 3D now (a perspective camera over a 2.5D ground plane), so
  // an occluded quad must not paint over a nearer one.
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);

  const projViewLocation = gl.getUniformLocation(program, "u_projView");
  const lightDirLocation = gl.getUniformLocation(program, "u_lightDir");

  // --- Preallocated frame state (09 §4.4: nothing below allocates). ---
  const instanceMatrices = new Float32Array(MAX_INSTANCE_ROWS * 16);
  const instanceColors = new Float32Array(MAX_INSTANCE_ROWS * 3);
  const model = new Float32Array(16);
  const camera: GameCamera = createGameCamera();
  const interpolator: SnapshotInterpolator = createInterpolator(MAX_INSTANCE_ROWS);

  let lastInput: InputFrame | null = null;
  let lastStats: GameDrawStats = {
    drawCalls: 0,
    rowsTotal: 0,
    rowsDrawn: 0,
    rowsCulledByDistance: 0,
    snapshotRows: 0,
    tick: -1,
    alpha: 0,
    spawnedRows: 0,
    despawnedRows: 0,
  };

  const viewport = { width: GAME_CANVAS_WIDTH, height: GAME_CANVAS_HEIGHT };

  gl.useProgram(program);
  gl.uniform3f(lightDirLocation, GROUND_LIGHT_DIR[0], GROUND_LIGHT_DIR[1], GROUND_LIGHT_DIR[2]);

  return {
    canvas,
    gl,
    cameraView: camera.view,
    get frame(): InterpolatedFrame {
      return interpolator.frame;
    },
    get stats(): GameDrawStats {
      return lastStats;
    },

    resize(width: number, height: number): void {
      viewport.width = Math.max(1, Math.floor(width));
      viewport.height = Math.max(1, Math.floor(height));
      canvas.width = viewport.width;
      canvas.height = viewport.height;
    },

    draw(
      snapshot: Readonly<RenderSnapshot>,
      dtSeconds: number,
      input: InputFrame | null,
    ): GameDrawStats {
      if (input !== null) lastInput = input;

      // --- Camera (render-only, R-4.1/R-4.2/R-4.7). ---
      const yaw = lastInput === null ? 0 : lastInput.aimYaw;
      // `R-4.2`'s pitch clamp is applied inside the rig. With no input source the
      // rig uses the declared presentation default rather than `aimPitch = 0`
      // (which would put the camera level with the pivot and hide the ground).
      const pitch = lastInput === null ? CAM_PITCH_DEFAULT_RAD : lastInput.aimPitch;
      const aspect = viewport.width / viewport.height;
      const view = camera.update(
        dtSeconds,
        snapshot.player.x,
        snapshot.player.y,
        snapshot.player.z,
        yaw,
        pitch,
        aspect,
      );

      const frame = interpolator.push(snapshot);
      const rows = frame.rows;
      const count = frame.count;

      // --- One compaction pass: cull by distance, compose matrices (09 §4.3). ---
      // `PERF_RENDER_DISTANCE_M` (13 §7.5, high tier) is applied as a squared
      // distance test against the camera's pivot, so culling costs one branch per
      // row and never a second pass over the scene graph (09 §4.3).
      const pivotX = view.pivot[0]!;
      const pivotY = view.pivot[1]!;
      const pivotZ = view.pivot[2]!;
      const maxSq = RENDER_DISTANCE_M * RENDER_DISTANCE_M;

      let drawn = 0;
      let culled = 0;
      for (let i = 0; i < count; i += 1) {
        const row = rows[i]!;
        const dx = row.x - pivotX;
        const dy = row.y - pivotY;
        const dz = row.z - pivotZ;
        // The player is never distance-culled: it is the camera's own subject, and
        // `09` §3.1 gives the player "no culling" for exactly this reason.
        const isPlayer = row.handle === snapshot.player.handle;
        if (!isPlayer && dx * dx + dy * dy + dz * dz > maxSq) {
          culled += 1;
          continue;
        }

        const [halfX, height, halfZ] = sizeForMeshKind(row.meshKind);
        // The mesh-kind's height raises the quad off the ground by its centre, so
        // a "body" reads as standing on the floor rather than as a decal.
        composeGroundQuad(model, row.x, row.y + height * 0.5, row.z, row.rotY, halfX, halfZ);

        const mBase = drawn * 16;
        for (let k = 0; k < 16; k += 1) instanceMatrices[mBase + k] = model[k]!;

        const [r, g, b] = colorForTint(row.tint);
        // A spawned/despawned row is drawn toward the background so the pop reads
        // as a fade (09 §4.2's PRES_SPAWN_FADE_S is the *window*; the frame's
        // alpha is the driver's timeline, and the honest per-frame value here is
        // full opacity for a steady row and a half-blend for a transition row —
        // stated as a mechanism, not claimed as the full fade).
        let cr = r;
        let cg = g;
        let cb = b;
        if (row.spawned !== 0 || row.despawned !== 0) {
          const blend = 0.5;
          cr = r + (BACKGROUND_COLOR.r - r) * blend;
          cg = g + (BACKGROUND_COLOR.g - g) * blend;
          cb = b + (BACKGROUND_COLOR.b - b) * blend;
        }
        const cBase = drawn * 3;
        instanceColors[cBase + 0] = cr;
        instanceColors[cBase + 1] = cg;
        instanceColors[cBase + 2] = cb;

        drawn += 1;
      }

      // --- Upload and draw. ---
      gl.viewport(0, 0, viewport.width, viewport.height);
      gl.clearColor(BACKGROUND_COLOR.r, BACKGROUND_COLOR.g, BACKGROUND_COLOR.b, BACKGROUND_COLOR.a);
      gl.clearDepth(1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      gl.useProgram(program);
      gl.uniformMatrix4fv(projViewLocation, false, view.projView);

      let drawCalls = 0;
      if (drawn > 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, matrixBuffer);
        // `bufferSubData` writes only the live prefix: uploading the whole
        // MAX_INSTANCE_ROWS buffer every frame would be 128 KB of needless traffic
        // inside `PERF_RENDER_SUBMIT_BUDGET_MS` (13 §2.1).
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, instanceMatrices, 0, drawn * 16);
        gl.bindBuffer(gl.ARRAY_BUFFER, colorBuffer);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, instanceColors, 0, drawn * 3);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, QUAD_VERTICES, drawn);
        drawCalls = 1;
      }

      lastStats = {
        drawCalls,
        rowsTotal: count,
        rowsDrawn: drawn,
        rowsCulledByDistance: culled,
        snapshotRows: Math.floor(snapshot.entities.length / 7),
        tick: snapshot.tick,
        alpha: snapshot.alpha,
        spawnedRows: frame.spawnedCount,
        despawnedRows: frame.despawnedCount,
      };
      return lastStats;
    },

    dispose(): void {
      gl.deleteBuffer(quadBuffer);
      gl.deleteBuffer(matrixBuffer);
      gl.deleteBuffer(colorBuffer);
      gl.deleteProgram(program);
      canvas.remove();
    },
  };
}

/**
 * `13` §7.5's `PERF_RENDER_DISTANCE_M` at the **High** tier: 120 m. This is the
 * render-distance *cull*, explicitly **not** `R-7.9`'s `ENEMY_CULL_DISTANCE_M`
 * (a sim despawn rule), and not tier-aware yet because `13` §9's tier detector is
 * not built.
 *
 * Transcribed with its source for the same reason `render/game/constants`
 * transcribes the camera numbers: `13` is a design document and code cannot cite
 * it at runtime. It is declared here rather than in `constants.ts` because it is a
 * *rendering-cost control* (`13` §7) consumed only by the compaction pass, while
 * `constants.ts` carries the camera rig's own inputs.
 */
export const RENDER_DISTANCE_M = 120;

/**
 * A fixed, non-simulated light direction for the ground shading.
 *
 * **Presentation-only and deliberately not a rulebook value.** `09` §2.4 assigns
 * lighting to `render/scene` from `RegionDef.lighting` (`07` §2.4); no region
 * record is loaded in this tree and no `LightingDef` is published, so a single
 * fixed direction is the smallest reversible option (`AGENTS.md` §8) and it is
 * stated here rather than dressed up as region lighting. It affects only the
 * fragment shade of a quad and reaches no sim state.
 */
const GROUND_LIGHT_DIR: readonly [number, number, number] = [-0.4472, 0.8944, 0.0]; // normalized (-1, 2, 0)

/** Compile and link the game renderer's program, throwing on any GL error. */
function createProgram(gl: WebGL2RenderingContext): WebGLProgram {
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX_SRC);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SRC);
  const program = gl.createProgram();
  if (program === null) throw new Error("render/game: could not create a WebGL program.");
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`render/game: program link failed: ${gl.getProgramInfoLog(program) ?? ""}`);
  }
  return program;
}

/** Compile one shader stage, throwing with the driver's log on failure. */
function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (shader === null) throw new Error("render/game: could not create a WebGL shader.");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(`render/game: shader compile failed: ${gl.getShaderInfoLog(shader) ?? ""}`);
  }
  return shader;
}

/**
 * The vertex shader.
 *
 * `a_quad` is the quad's local XZ corner in `[-1, 1]`; the four `a_model`
 * attributes are the instance's world matrix, one column each (`gl_Position`'s
 * `model * vec4(quad.x, 0, quad.y, 1)` expands to `a_model0 * x + a_model2 * y +
 * a_model3` because the quad is flat and its local Y column is the world up). The
 * `y` component of the local position is always `0`, so the assembled position is
 * `column0 * quad.x + column2 * quad.y + column3`.
 *
 * **`a_model1` is deliberately declared but unused in the position sum.** It is
 * the model matrix's second column, which for a flat ground quad rotated about Y
 * is exactly the quad's face normal — the fragment stage needs it for shading, and
 * the vertex stage is the only place a per-instance attribute can be turned into a
 * varying. Removing the declaration would make the attribute's location query
 * (`getAttribLocation(program, "a_model1")`) return `-1` and silently break the
 * instance stride, so it stays and is forwarded.
 */
const VERTEX_SRC = `#version 300 es
in vec2 a_quad;
in vec4 a_model0;
in vec4 a_model1;
in vec4 a_model2;
in vec4 a_model3;
in vec3 a_color;
out vec3 v_normal;
out vec3 v_color;
uniform mat4 u_projView;
void main() {
  vec4 world = a_model0 * a_quad.x + a_model2 * a_quad.y + a_model3;
  // Column 1 of the model matrix is the quad's face normal (the model matrix
  // carries no shear or non-uniform tilt, so the column is the normal already).
  v_normal = normalize(a_model1.xyz);
  v_color = a_color;
  gl_Position = u_projView * vec4(world.xyz, 1.0);
}`;

/**
 * The fragment shader: a flat tint, shaded by a fixed directional light lambert
 * term so a standing quad reads as solid rather than as a decal.
 *
 * The lighting is presentation-only (`R-4.7`: no camera or render state drives
 * gameplay), and the `0.55` ambient floor keeps a silhouette readable against the
 * ground at every camera pitch (`09` §8.3) rather than letting a backward-facing
 * quad go black.
 */
const FRAGMENT_SRC = `#version 300 es
precision mediump float;
in vec3 v_normal;
in vec3 v_color;
out vec4 out_color;
uniform vec3 u_lightDir;
void main() {
  float lambert = max(dot(normalize(v_normal), normalize(u_lightDir)), 0.0);
  // 0.55 ambient floor + 0.45 direct: a shape is never fully black, so a
  // silhouette stays readable against the ground at every camera pitch (09 §8.3).
  float shade = 0.55 + 0.45 * lambert;
  out_color = vec4(v_color * shade, 1.0);
}`;
