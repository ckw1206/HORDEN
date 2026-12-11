import { test, expect } from "@playwright/test";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";
import { beginRun } from "./p2-flow";

/**
 * Feedback 3.1: one `Esc` press closes the pause menu and it stays closed. Headless Chromium
 * grants no pointer lock, so the lock-race half is pinned by the unit tests; this spec pins the
 * visible half: the key resumes the run exactly once, and neither a held key nor a repeat reopens it.
 */
test("@P0-esc a single Esc closes the pause menu and it stays closed", async ({ page }) => {
  test.setTimeout(120_000);
  const diagnostics = collectErrors(page);
  await page.goto("/");
  await beginRun(page);
  await page.locator("[data-game-host]").focus();
  await page.waitForTimeout(500);
  const hide = (hidden: boolean): Promise<void> =>
    page.evaluate((h) => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
  await hide(true);
  await hide(false);
  const menu = page.getByTestId("pause-menu");
  await expect(menu).toBeVisible();

  // One press, with a browser-style key repeat right behind it.
  await page.keyboard.down("Escape");
  await page.keyboard.down("Escape");
  await expect(menu).toHaveCount(0);
  await page.keyboard.up("Escape");
  await page.waitForTimeout(1200);
  await expect(menu).toHaveCount(0);

  // It still opens again for a real second pause, and closes again on one press.
  await hide(true);
  await hide(false);
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await page.waitForTimeout(800);
  await expect(menu).toHaveCount(0);
  assertNoErrors(diagnostics);
});
