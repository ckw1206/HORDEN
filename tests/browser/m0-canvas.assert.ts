import { expect, type Locator, type Page } from "@playwright/test";

/**
 * The `[M0]` browser assertions, factored out so the milestone spec and the
 * §15.4 vacuity controls run the *same* checks. `14` §15.4 requires that the
 * M0 spec **fail on a blank page** and **fail when its expected surface is
 * deleted**; a control that calls a different helper would prove nothing about
 * this one, so the controls import these functions rather than restating them.
 *
 * Every check is a positive assertion (`14` §15.2: "assert, not describe"), so
 * each one fails against an empty document.
 */

/** Selectors that would each be a piece of game surface M0 must not have built. */
const FORBIDDEN_UI_SELECTORS = [
  // Any HUD or menu region, however labelled.
  "[data-hud]",
  "[data-menu]",
  "[role='menu']",
  "[role='menubar']",
  "[role='dialog']",
  "[role='alertdialog']",
  "nav",
  // Any interactive control a visitor could operate.
  "button",
  "input",
  "select",
  "textarea",
  "a[href]",
  "[contenteditable='true']",
  "[tabindex]",
].join(", ");

/** Captured browser console/page errors for one page visit. */
export interface PageDiagnostics {
  /** `console.error` and `pageerror` messages, in arrival order. */
  readonly errors: string[];
}

/**
 * Attaches error collectors before the page navigates, so a boot-time error is
 * seen. `console.warn`/`console.log` are not errors and are recorded only when
 * the caller writes the console log artifact.
 */
export function collectErrors(page: Page): PageDiagnostics {
  const errors: string[] = [];
  page.on("pageerror", (error) => {
    errors.push(`pageerror: ${error.message}`);
  });
  page.on("console", (message) => {
    if (message.type() === "error") {
      errors.push(`console.error: ${message.text()}`);
    }
  });
  return { errors };
}

/** Asserts the page holds exactly one WebGL2 canvas with non-zero area. */
export async function assertCanvasPainted(page: Page): Promise<void> {
  const canvases = page.locator("canvas");
  await expect(canvases).toHaveCount(1);
  const canvas = canvases.first();

  // The context assertion 14 §15.5's M0 row names. `getContext('webgl2')` is
  // non-null only if the browser granted a WebGL2 context to this element.
  const hasWebgl2 = await canvas.evaluate((el) => {
    const htmlCanvas = el as HTMLCanvasElement;
    return htmlCanvas.getContext("webgl2") !== null;
  });
  expect(hasWebgl2, "canvas.getContext('webgl2') must not be null").toBe(true);

  const size = await canvas.evaluate((el) => {
    const htmlCanvas = el as HTMLCanvasElement;
    return { width: htmlCanvas.width, height: htmlCanvas.height };
  });
  expect(size.width, "canvas width must be > 0").toBeGreaterThan(0);
  expect(size.height, "canvas height must be > 0").toBeGreaterThan(0);

  await assertFlatBackground(canvas);
}

/**
 * Asserts the canvas is actually painted — one opaque, uniform colour across the
 * surface. `15` §5 M0's deliverable is "its rendered output is a single flat
 * background colour", so a bare `<canvas>` with a live but never-drawn context
 * (which reads back transparent) must fail this. The WebGL canvas is composited
 * onto a 2D canvas with `drawImage` and read back there, so the read is of what
 * a visitor would actually see rather than of the WebGL drawing buffer directly.
 * Samples three pixels (a corner, the centre and the opposite corner); a painted
 * background makes all three equal and opaque.
 */
async function assertFlatBackground(canvas: Locator): Promise<void> {
  const samples = await canvas.evaluate((el) => {
    const htmlCanvas = el as HTMLCanvasElement;
    const copy = document.createElement("canvas");
    copy.width = htmlCanvas.width;
    copy.height = htmlCanvas.height;
    const ctx = copy.getContext("2d");
    if (ctx === null) return null;
    ctx.drawImage(htmlCanvas, 0, 0);
    const pixels: number[][] = [];
    for (const [x, y] of [
      [0, 0],
      [Math.floor(htmlCanvas.width / 2), Math.floor(htmlCanvas.height / 2)],
      [htmlCanvas.width - 1, htmlCanvas.height - 1],
    ]) {
      const data = ctx.getImageData(x as number, y as number, 1, 1).data;
      pixels.push([data[0] as number, data[1] as number, data[2] as number, data[3] as number]);
    }
    return pixels;
  });
  expect(samples, "the canvas must be readable as an image to sample").not.toBeNull();
  const [first, ...rest] = samples as number[][];
  expect(first?.[3], "the background must be opaque, not an unpainted transparent canvas").toBe(
    255,
  );
  for (const pixel of rest) {
    expect(pixel, "every sampled pixel must be the same flat background colour").toEqual(first);
  }
}

/** Asserts the page contains no HUD, menu or interactive control. */
export async function assertNoGameSurface(page: Page): Promise<void> {
  const forbidden = page.locator(FORBIDDEN_UI_SELECTORS);
  await expect(
    forbidden,
    "M0 must paint nothing but an empty canvas (15-roadmap.md §5 M0 non-goals)",
  ).toHaveCount(0);
}

/** Asserts the run produced no `error`-level console message and no `pageerror`. */
export function assertNoErrors(diagnostics: PageDiagnostics): void {
  expect(
    diagnostics.errors,
    `the page must boot with zero errors:\n${diagnostics.errors.join("\n")}`,
  ).toEqual([]);
}

/**
 * Runs every M0 observation against an already-loaded page. The milestone spec
 * and the blank-page/boot controls both call this, so a control's failure is a
 * failure of the real assertions.
 */
export async function assertM0Surface(page: Page, diagnostics: PageDiagnostics): Promise<void> {
  await assertCanvasPainted(page);
  await assertNoGameSurface(page);
  assertNoErrors(diagnostics);
}
