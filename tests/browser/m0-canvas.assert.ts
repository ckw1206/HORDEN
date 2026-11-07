import { expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { decodePngStats } from "./png-decode";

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

/**
 * Selectors that identify game UI: a HUD, a menu, a dialog or any control a visitor could
 * operate. A page that is only a bare canvas (an empty document the check is proven against)
 * must show none of them. The game host is focusable, so `[tabindex]` is not in the list.
 */
const FORBIDDEN_UI_SELECTORS = [
  // Any menu region, however labelled.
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
].join(", ");

const EVIDENCE_TMP = resolve(dirname(fileURLToPath(import.meta.url)), "../../test-results/m0");

/** The window's central square, clear of every HUD anchor (`08` §6.5), in CSS pixels. */
const CENTRE_PROBE_PX = 200;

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

/** Asserts the page holds exactly one WebGL2 canvas with non-zero area, and that it is painted. */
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

  await assertCentrePainted(page);
}

/**
 * Asserts the canvas is actually painted: the window's central square, which no HUD element
 * covers, holds more than a handful of colours. The scene is a lit ground grid with the player
 * on it, so a frame that was never drawn (an unpainted canvas, a placeholder, no canvas at all)
 * shows the page background alone and reads back as one colour. The frame is read from a page
 * screenshot, which is the composited image a visitor sees; the canvas does not preserve its
 * drawing buffer, so reading it back directly would not be a measurement of that image.
 */
async function assertCentrePainted(page: Page): Promise<void> {
  const viewport = page.viewportSize();
  expect(viewport, "the page must have a viewport to probe").not.toBeNull();
  const clip = {
    x: Math.floor(viewport!.width / 2 - CENTRE_PROBE_PX / 2),
    y: Math.floor(viewport!.height / 2 - CENTRE_PROBE_PX / 2),
    width: CENTRE_PROBE_PX,
    height: CENTRE_PROBE_PX,
  };
  mkdirSync(EVIDENCE_TMP, { recursive: true });
  const probe = resolve(EVIDENCE_TMP, "centre.png");
  await page.screenshot({ path: probe, clip });
  const stats = decodePngStats(probe, [13, 15, 23]);
  expect(
    stats.distinctColours,
    "the central square must show the drawn scene, not a single flat colour",
  ).toBeGreaterThan(3);
}

/** Asserts the page shows no HUD, menu, dialog or interactive control: a bare canvas page. */
export async function assertNoGameSurface(page: Page): Promise<void> {
  const forbidden = page.locator(FORBIDDEN_UI_SELECTORS);
  await expect(forbidden, "a bare page must show no HUD, menu, dialog or control").toHaveCount(0);
}

/**
 * Asserts a freshly loaded page shows the Start screen and holds no canvas: no WebGL context
 * exists until the player begins a run (`08` §3.2).
 */
export async function assertStartScreen(page: Page): Promise<void> {
  await expect(page.getByTestId("start-screen"), "the Start screen is first").toBeVisible();
  await expect(page.locator("canvas"), "no canvas exists before a run begins").toHaveCount(0);
}

/** Asserts the run produced no `error`-level console message and no `pageerror`. */
export function assertNoErrors(diagnostics: PageDiagnostics): void {
  expect(
    diagnostics.errors,
    `the page must boot with zero errors:\n${diagnostics.errors.join("\n")}`,
  ).toEqual([]);
}

/**
 * Runs every M0 observation against a page whose run has begun. The milestone spec
 * and the blank-page/boot controls both call this, so a control's failure is a
 * failure of the real assertions.
 */
export async function assertM0Surface(page: Page, diagnostics: PageDiagnostics): Promise<void> {
  await assertCanvasPainted(page);
  await expect(page.getByTestId("hud"), "the run's HUD is on screen").toBeVisible();
  assertNoErrors(diagnostics);
}
