/**
 * `@ClassModels` — the human class models in a real browser (`23` §8): the camp portrait draws
 * the selected class's model on its own canvas, and a run draws the player as the rigged
 * model with no console error. Writes `artifacts/class-models/camp-<class>.png` and
 * `run.png`.
 */

import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";
import { decodePngStats } from "./png-decode";

const ARTIFACTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/class-models");

async function shot(page: Page, name: string): Promise<void> {
  mkdirSync(ARTIFACTS, { recursive: true });
  await page.screenshot({ path: resolve(ARTIFACTS, name) });
}

test.describe("@ClassModels", () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  test("the camp portrait shows each class's model and a run draws it", async ({ page }) => {
    const errors = collectErrors(page);
    test.setTimeout(180_000);
    await page.goto("/");
    await expect(page.getByTestId("start-play")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("camp")).toBeVisible({ timeout: 60_000 });

    // The portrait mounts its own canvas once the model has loaded, and hides the flat chip.
    const portrait = page.getByTestId("camp-portrait");
    await expect(portrait.getByTestId("character-preview")).toBeVisible({ timeout: 30_000 });
    await expect(portrait.getByTestId("creature-chip")).toHaveCount(0);
    // The canvas is drawn: its screenshot holds many colours (a WebGL canvas cannot be read back directly).
    mkdirSync(ARTIFACTS, { recursive: true });
    const canvasShot = resolve(ARTIFACTS, "camp-mage-canvas.png");
    await portrait.getByTestId("character-preview").screenshot({ path: canvasShot });
    expect(decodePngStats(canvasShot, [0, 0, 0]).distinctColours).toBeGreaterThan(20);
    await shot(page, "camp-mage.png");

    // Another class: the canvas is replaced by that class's model.
    await page.getByTestId("roster-thornback").click();
    await expect(portrait.getByTestId("character-preview")).toBeVisible({ timeout: 30_000 });
    await shot(page, "camp-warrior.png");
    await page.getByTestId("roster-emberling").click();

    await page.getByTestId("begin-run").click();
    await expect(page.locator("canvas").first()).toBeVisible({ timeout: 60_000 });
    await page.waitForTimeout(2500);
    await shot(page, "run.png");
    assertNoErrors(errors);
  });
});
