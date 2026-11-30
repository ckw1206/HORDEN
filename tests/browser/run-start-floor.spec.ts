/**
 * `tests/browser/run-start-floor` — browser evidence for the run-start floor (`08` §13,
 * `R-1.22`). Below the floor the hub's Begin run builds no run: the hub stays on screen, styled
 * and focused, and the notices strip shows the required minimum and the measured window in the
 * player's locale. The hub stays navigable by keyboard while the notice stands. At the floor
 * a run still starts. Both shipped locales (`docs/design/localization-zh-hant.md`).
 *
 * command: pnpm exec playwright test tests/browser/run-start-floor.spec.ts --project=chromium
 */

import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { beginRunFromCamp, openCamp } from "./p2-flow";

/** Where the screenshots land: the user-facing evidence (`AGENTS.md` §6). */
const ARTIFACTS = resolve("artifacts/run-start-floor");

/** The shipped locales, each read through its own copy (UI v2 F9). */
const LOCALES = ["en-US", "zh-Hant-TW"] as const;

/** The notices-strip line of the floor's refusal (`NOTICE_KEY_RUN_START_FLOOR`). */
const FLOOR_NOTICE = '[data-testid="app-notice"][data-notice-key="run-start-floor"]';

/** The refusal line at 900 × 500, as the player reads it. */
const REFUSAL_COPY = {
  "en-US": "A run needs a window of at least 960 × 540. This window is 900 × 500.",
  "zh-Hant-TW": "開始冒險需要至少 960 × 540 的視窗。目前的視窗是 900 × 500。",
} as const;

/** Open Camp and pick `locale` on the hub's language menu, before anything is begun. */
async function enterCamp(page: Page, locale: (typeof LOCALES)[number]): Promise<void> {
  await page.goto("/");
  await openCamp(page);
  if (locale !== "en-US") {
    await page.getByTestId("hub-locale-button").click();
    await page.getByTestId(`hub-locale-${locale}`).click();
  }
}

test.describe("@R122 the run-start floor refuses Begin run below it and starts a run at it", () => {
  test("900 × 500 keeps the hub up with the notice, both locales", async ({ page }) => {
    test.setTimeout(180_000);
    mkdirSync(ARTIFACTS, { recursive: true });
    for (const locale of LOCALES) {
      await page.setViewportSize({ width: 900, height: 500 });
      await enterCamp(page, locale);
      await beginRunFromCamp(page);

      // The notice names the minimum and the measured window, in the player's language.
      const notice = page.locator(FLOOR_NOTICE);
      await expect(notice).toHaveCount(1);
      await expect(notice).toBeVisible();
      await expect(notice.locator(`span[lang="${locale}"]`)).toHaveText(REFUSAL_COPY[locale]);

      // At the same time the hub is still up, styled, on Camp, with focus inside it.
      await expect(page.getByTestId("hub")).toBeVisible();
      await expect(page.getByTestId("hub")).toHaveAttribute("lang", locale);
      await expect(page.getByTestId("hub-shell")).toHaveAttribute("data-screen", "camp");
      await expect(page.getByTestId("camp")).toBeVisible();
      expect(
        await page.evaluate(
          () =>
            document.activeElement !== null &&
            document.querySelector("[data-testid='hub-shell']")!.contains(document.activeElement),
        ),
        "focus stays inside the hub",
      ).toBe(true);

      // No run was built: no host, no run UI, no HUD, no run canvas (Camp's portrait has its own).
      await expect(page.locator("[data-game-host]")).toHaveCount(0);
      await expect(page.getByTestId("run-ui")).toHaveCount(0);
      await expect(page.getByTestId("hud")).toHaveCount(0);
      await expect(page.locator("[data-game-host] canvas")).toHaveCount(0);

      // The user-facing evidence, made by the command in this file's header.
      await page.screenshot({ path: resolve(ARTIFACTS, `refused-${locale}.png`) });

      // A second refusal replaces the line rather than stacking a second one.
      await page.getByTestId("begin-run").click();
      await expect(page.locator(FLOOR_NOTICE)).toHaveCount(1);
      await expect(page.locator("[data-game-host]")).toHaveCount(0);

      // The standing notice sits below the hub's top bar, so the tabs stay reachable by pointer.
      const topBar = page.getByTestId("hub-top-bar");
      await topBar.scrollIntoViewIfNeeded();
      const barBox = await topBar.boundingBox();
      const stripBox = await page.getByTestId("app-notices").boundingBox();
      expect(barBox, "the top bar is laid out").not.toBeNull();
      expect(stripBox, "the notices strip is laid out").not.toBeNull();
      expect(barBox!.y, "the top bar is scrolled into view").toBeGreaterThanOrEqual(0);
      expect(stripBox!.y, "the strip starts below the top bar").toBeGreaterThanOrEqual(
        barBox!.y + barBox!.height,
      );

      // The hub stays navigable by keyboard while the notice stands: E steps to the next tab.
      await page.keyboard.press("e");
      await expect(page.getByTestId("hub-shell")).toHaveAttribute("data-screen", "collection");
      await page.getByTestId("tab-settings").click();
      await expect(page.getByTestId("hub-shell")).toHaveAttribute("data-screen", "settings");
    }
  });

  test("960 × 540 starts a run with no notice, both locales", async ({ page }) => {
    test.setTimeout(180_000);
    for (const locale of LOCALES) {
      await page.setViewportSize({ width: 960, height: 540 });
      await enterCamp(page, locale);
      await beginRunFromCamp(page);
      await expect(page.getByTestId("hud")).toBeVisible({ timeout: 60_000 });
      await expect(page.locator(FLOOR_NOTICE)).toHaveCount(0);
    }
  });
});
