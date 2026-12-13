/**
 * `@Defense` — the Vigil of Solenne in a real browser (D-682): Camp offers the mode, the run
 * starts with the goddess bar and the altar open in the opening prep. Writes captures to
 * `artifacts/browser/defense/`.
 */

import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";

const ARTIFACTS = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../artifacts/browser/defense",
);

async function shot(page: Page, name: string): Promise<void> {
  mkdirSync(ARTIFACTS, { recursive: true });
  await page.screenshot({ path: resolve(ARTIFACTS, name) });
}

test.describe("@Defense Vigil of Solenne", () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  test("Camp offers the mode and the run opens with the goddess bar and altar", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const errors = collectErrors(page);
    await page.goto("/");
    await expect(page.getByTestId("start-play")).toBeFocused({ timeout: 60_000 });
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("camp")).toBeVisible({ timeout: 60_000 });

    const group = page.getByTestId("mode-group");
    await group.locator("label", { hasText: "Vigil of Solenne" }).click();
    await shot(page, "camp-defense.png");

    await page.getByTestId("begin-run").click();
    await expect(page.getByTestId("hud")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("goddess-bar")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("altar")).toBeVisible();
    await page.waitForTimeout(2_000);
    await page.keyboard.down("s");
    await page.waitForTimeout(1800);
    await page.keyboard.up("s");
    await shot(page, "defense-prep.png");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(25_000);
    await shot(page, "defense-assault.png");
    assertNoErrors(errors);
  });
});
