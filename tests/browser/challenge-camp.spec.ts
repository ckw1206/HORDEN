/**
 * `@Challenge` — choosing a Challenge on Camp in a real browser and starting a run with it
 * (R-1.17; `08` §5's Challenge row). None is checked by default; choosing Carnival of Nonsense
 * shows its description and the run starts. Writes the Camp and in-run captures to
 * `artifacts/browser/challenge/`.
 */

import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CHALLENGE_DEFS } from "@/content/challenges";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";

const ARTIFACTS = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../artifacts/browser/challenge",
);

async function shot(page: Page, name: string): Promise<void> {
  mkdirSync(ARTIFACTS, { recursive: true });
  await page.screenshot({ path: resolve(ARTIFACTS, name) });
}

test.describe("@Challenge Camp's Challenge control", () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  test("R-1.17: None by default; Carnival is chosen, described, and its run starts", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const errors = collectErrors(page);
    await page.goto("/");
    await expect(page.getByTestId("start-play")).toBeFocused({ timeout: 60_000 });
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("camp")).toBeVisible({ timeout: 60_000 });

    const group = page.getByTestId("challenge-group");
    await expect(group).toBeVisible();
    await expect(page.getByTestId("challenge-none")).toBeChecked();
    await expect(page.getByTestId("challenge-description")).toHaveCount(0);

    const carnival = CHALLENGE_DEFS.find((def) => def.id === "carnival")!;
    await group.locator("label", { hasText: carnival.displayName }).click();
    await expect(page.getByTestId("challenge-carnival")).toBeChecked();
    await expect(page.getByTestId("challenge-description")).toHaveText(carnival.description);
    await shot(page, "camp-carnival.png");

    await page.getByTestId("begin-run").click();
    await expect(page.getByTestId("hud")).toBeVisible({ timeout: 60_000 });
    // Long enough for the first enemies to arrive and be drawn at the Puffed Up size.
    await page.waitForTimeout(8_000);
    await shot(page, "run-carnival.png");
    assertNoErrors(errors);
  });
});
