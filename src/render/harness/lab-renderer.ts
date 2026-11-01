/**
 * `render/harness/lab-renderer` — the harness's canvas renderer (`15` §11.3.1,
 * `16` §5.3 point 5). L4.
 *
 * It draws the §11.3 damage lab's flat placeholder quads from a {@link LabFrame}
 * and places the frame's world-space damage numbers as text. It is a **renderer
 * with a small scene, not a debug renderer** (`15` §11.3.1): the quads are the
 * placeholder silhouette of an entity, tinted from the snapshot's tint lane, and
 * the hit flash is written into the drawn colour rather than a second pass
 * (`09` §7.3).
 *
 * **Why raw WebGL2 and not `three`.** No renderer library is a project dependency
 * at M2 (`package.json` has no `three`), and `15` §11.3.2 forbids the harness
 * needing a `13` §7 budget. M0's canvas host already draws with the raw
 * `WebGL2RenderingContext` for the same reason, so this follows the existing path
 * rather than pulling a renderer forward. The harness is deleted at M6
 * (`15` §11.3.5), which is when the real renderer arrives.
 */

import type { LabFrame } from "./lab-frame";

/** The per-frame draw surface the entry drives. */
export interface LabRenderer {
  /** The canvas the lab draws into. */
  readonly canvas: HTMLCanvasElement;
  /** Upload and draw one frame's geometry; then place its damage numbers. */
  draw(frame: LabFrame): void;
  /** Detach the canvas from its host. */
  dispose(): void;
}

/**
 * A flat prototype palette: one tint lane value maps to one RGB hue.
 *
 * **This is the palette's single declaration site** (`AGENTS.md` §1). The
 * read-back tool `tools/read-playtest-artifacts.py` verifies a capture against
 * these exact values, and it **parses this declaration** rather than restating
 * the numbers — a second copy in the tool drifted by one on lane 2
 * (`0.3 × 255 = 76.5`) and was absorbed only by the tool's match tolerance,
 * which is precisely the silent divergence a duplicated table produces.
 * Renaming or reshaping this literal therefore requires updating
 * `_palette_from_source` in that tool, and the tool fails loudly if it cannot
 * parse rather than falling back to a stale copy.
 */
export const PALETTE: readonly (readonly [number, number, number])[] = [
  [0.75, 0.75, 0.78], // 0 — unspecified / grey
  [0.86, 0.42, 0.26], // 1 — ember/orange
  [0.3, 0.62, 0.86], // 2 — aqua
  [0.46, 0.74, 0.36], // 3 — thorn/green
  [0.88, 0.82, 0.34], // 4 — shock/yellow
  [0.66, 0.44, 0.86], // 5 — shadow/violet
  [0.9, 0.36, 0.52], // 6 — crit/red
];

/** The world units one placeholder quad spans (a lab scale, not a rule value). */
const QUAD_HALF_M = 0.4;

/** The vertical field of view in world metres the lab maps into canvas height. */
export const LAB_VIEW_HEIGHT_M = 20;

/** The lab canvas's backing-store size in device-independent pixels. */
export const LAB_CANVAS_WIDTH = 1280;
/** The lab canvas's backing-store height. */
export const LAB_CANVAS_HEIGHT = 720;

/**
 * Create the lab renderer, mounting its canvas into `host`. Throws if WebGL2 is
 * unavailable — the lab's whole claim is that it renders, so a missing context is
 * a boot failure, not something to paper over (`14` §15.5's M0 precedent).
 */
export function createLabRenderer(host: HTMLElement, numberLayer: HTMLElement): LabRenderer {
  const canvas = document.createElement("canvas");
  canvas.width = LAB_CANVAS_WIDTH;
  canvas.height = LAB_CANVAS_HEIGHT;
  const gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true });
  if (gl === null) {
    throw new Error("render/harness: WebGL2 is unavailable; the feel-check harness requires it.");
  }
  host.appendChild(canvas);

  const program = createProgram(gl);
  gl.useProgram(program);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  const positionLocation = gl.getAttribLocation(program, "a_position");
  const colorLocation = gl.getAttribLocation(program, "a_color");
  gl.enableVertexAttribArray(positionLocation);
  gl.enableVertexAttribArray(colorLocation);

  return {
    canvas,
    draw(frame: LabFrame): void {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0.05, 0.06, 0.09, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      numberLayer.replaceChildren();

      // One quad per entity, two triangles each, six vertices of 5 floats.
      const vertices = new Float32Array(frame.quads.length * 6 * 5);
      let v = 0;
      const corners: readonly (readonly [number, number])[] = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, -1],
        [1, 1],
        [-1, 1],
      ];
      for (const quad of frame.quads) {
        const [r, g, b] =
          PALETTE[((quad.tint % PALETTE.length) + PALETTE.length) % PALETTE.length]!;
        // The flash brightens toward white in proportion to its discharge (09 §7.3).
        const flash = quad.flash;
        const rr = r + (1 - r) * flash;
        const gg = g + (1 - g) * flash;
        const bb = b + (1 - b) * flash;
        for (const [cx, cy] of corners) {
          vertices[v++] = quad.x + cx * QUAD_HALF_M;
          vertices[v++] = quad.z + cy * QUAD_HALF_M;
          vertices[v++] = rr;
          vertices[v++] = gg;
          vertices[v++] = bb;
        }
      }

      gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.DYNAMIC_DRAW);
      const stride = 5 * 4;
      gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, stride, 0);
      gl.vertexAttribPointer(colorLocation, 3, gl.FLOAT, false, stride, 2 * 4);
      gl.drawArrays(gl.TRIANGLES, 0, frame.quads.length * 6);

      placeNumbers(frame, numberLayer);
    },
    dispose(): void {
      canvas.remove();
      numberLayer.replaceChildren();
    },
  };
}

/**
 * Place the frame's damage numbers as text rows. `09` §7.2's numbers are
 * world-space; this projects the anchor to screen space with the lab's flat
 * orthographic mapping (the same mapping the geometry uses) and never invents a
 * position — a number with no anchor was already dropped by `buildDamageLabFrame`.
 */
function placeNumbers(frame: LabFrame, numberLayer: HTMLElement): void {
  const doc = numberLayer.ownerDocument;
  for (const number of frame.numbers) {
    const el = doc.createElement("span");
    el.className = number.crit ? "m2-damage-number m2-damage-number--crit" : "m2-damage-number";
    el.textContent = number.crit ? `${Math.round(number.amount)}!` : `${Math.round(number.amount)}`;
    // Flat orthographic projection: world XZ → pixel. The lab owns no camera rig
    // (`15` §11.3.2 point 1 keeps the camera rig to M6); this is the minimal map
    // that makes a hit legible.
    const pixelsPerMetre = LAB_CANVAS_HEIGHT / LAB_VIEW_HEIGHT_M;
    const screenX = LAB_CANVAS_WIDTH / 2 + number.x * pixelsPerMetre;
    const screenY = LAB_CANVAS_HEIGHT / 2 - number.z * pixelsPerMetre;
    el.style.left = `${screenX}px`;
    el.style.top = `${screenY}px`;
    numberLayer.appendChild(el);
  }
}

/** Compile the lab's two-attribute shader program. */
function createProgram(gl: WebGL2RenderingContext): WebGLProgram {
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX_SRC);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SRC);
  const program = gl.createProgram();
  if (program === null) throw new Error("render/harness: could not create a WebGL program.");
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`render/harness: program link failed: ${gl.getProgramInfoLog(program) ?? ""}`);
  }
  return program;
}

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (shader === null) throw new Error("render/harness: could not create a WebGL shader.");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(`render/harness: shader compile failed: ${gl.getShaderInfoLog(shader) ?? ""}`);
  }
  return shader;
}

const VERTEX_SRC = `#version 300 es
in vec2 a_position;
in vec3 a_color;
out vec3 v_color;
void main() {
  v_color = a_color;
  gl_Position = vec4(a_position.x / 10.0, a_position.y / 10.0, 0.0, 1.0);
}`;

const FRAGMENT_SRC = `#version 300 es
precision mediump float;
in vec3 v_color;
out vec4 out_color;
void main() {
  out_color = vec4(v_color, 1.0);
}`;
