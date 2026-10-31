/**
 * The blank canvas the M0 shell paints (15-roadmap.md §5 M0): a page that mounts,
 * paints an empty `<canvas>`, and nothing else — no game, no HUD, no input.
 *
 * `render/scene` owns the canvas for the project's lifetime; M6 fills the root
 * scene graph behind this same module boundary. M0 has no `three` scene, so this
 * creates a bare `<canvas>` element and does not depend on a renderer.
 */

/** The canvas host handed to the composition root. */
export interface CanvasHost {
  /** The canvas element to mount into the page. */
  readonly canvas: HTMLCanvasElement;
}

/** Creates a blank, sized canvas host. Pure: no DOM mutation beyond the element. */
export function createCanvasHost(): CanvasHost {
  const canvas = document.createElement("canvas");
  canvas.width = 1280;
  canvas.height = 720;
  return { canvas };
}
