/**
 * The permanent canvas owner for the project (15-roadmap.md §5 M0). `render/scene`
 * creates the WebGL2 canvas, mounts it into a host element and paints a single
 * flat background colour — and does nothing else. M6 **fills** this same module
 * with the root scene graph; it does not create the canvas, so neither this file
 * nor `main.tsx` is rewritten by a later milestone (§5 M0 non-goals).
 *
 * M0 has no `three` scene, so this uses the raw `WebGL2RenderingContext` rather
 * than pulling in a renderer. `sim` never imports this module; it is render-layer
 * (AGENTS.md §3).
 */

/** The flat background colour M0 paints, as 0..1 RGBA components. */
export const BACKGROUND_COLOR = { r: 0.05, g: 0.06, b: 0.09, a: 1 } as const;

/** The default canvas backing-store size in device-independent pixels. */
const CANVAS_WIDTH = 1280;
const CANVAS_HEIGHT = 720;

/** The canvas host mounted into the page. */
export interface CanvasHost {
  /** The canvas element, mounted into the host passed to `mountCanvas`. */
  readonly canvas: HTMLCanvasElement;
  /** The WebGL2 context the canvas was created with. Never null: M0 requires it. */
  readonly gl: WebGL2RenderingContext;
  /** Paints the flat background colour, clearing whatever was drawn before. */
  paintBackground(): void;
}

/**
 * Creates, mounts and paints the blank canvas. Throws if the host element or a
 * WebGL2 context is unavailable: M0's whole claim is that the shell boots with a
 * WebGL2 canvas, so a missing context is a boot failure, not something to paper
 * over (14-testing.md §15.5's M0 gate).
 */
export function mountCanvas(host: HTMLElement): CanvasHost {
  const canvas = document.createElement("canvas");
  canvas.width = CANVAS_WIDTH;
  canvas.height = CANVAS_HEIGHT;

  // `preserveDrawingBuffer` keeps the painted frame readable after compositing,
  // so the M0 evidence check can observe the flat colour a visitor sees
  // (`14` §15.5: the canvas is "painted"). M6 replaces the paint path and owns
  // whether this attribute stays.
  const gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true });
  if (gl === null) {
    throw new Error("render/scene: WebGL2 is unavailable; M0 requires a WebGL2 canvas.");
  }

  const paintBackground = (): void => {
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(BACKGROUND_COLOR.r, BACKGROUND_COLOR.g, BACKGROUND_COLOR.b, BACKGROUND_COLOR.a);
    gl.clear(gl.COLOR_BUFFER_BIT);
  };

  host.appendChild(canvas);
  paintBackground();

  return { canvas, gl, paintBackground };
}
