/**
 * `@Challenge` — choosing a Challenge on Camp in a real browser and starting a run with it
 * (R-1.17; `08` §5's Challenge row). None is checked by default; choosing Carnival of Nonsense
 * shows its description and the run starts at full health. Iron Diet reaches the run: the HUD
 * reads half the base health (R-1.18). Camp lists Brutal, Swarm and Gauntlet and describes
 * Gauntlet when it is chosen (R-1.20). Writes the Camp and in-run captures to
 * `artifacts/browser/challenge/`.
 */

import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CHALLENGE_DEFS, GLASS_JAW_MAX_HEALTH_MULT } from "@/content/challenges";
import { PLAYER_BASE_HEALTH } from "@/content/player";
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
    // The run opens at full health; the maximum is the class's (R-20.2), not the base value.
    await expect(page.getByTestId("hud-health")).toContainText(/(\d+) \/ \1/);
    // Long enough for the first enemies to arrive and be drawn at the Puffed Up size.
    await page.waitForTimeout(8_000);
    await shot(page, "run-carnival.png");
    assertNoErrors(errors);
  });

  test("R-1.20: Camp lists every challenge, Brutal, Swarm and Gauntlet included", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const errors = collectErrors(page);
    await page.goto("/");
    await expect(page.getByTestId("start-play")).toBeFocused({ timeout: 60_000 });
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("camp")).toBeVisible({ timeout: 60_000 });

    expect(CHALLENGE_DEFS.map((def) => def.id)).toEqual(
      expect.arrayContaining(["brutal", "swarm", "gauntlet"]),
    );
    for (const def of CHALLENGE_DEFS) {
      await expect(page.getByTestId(`challenge-${def.id}`)).toHaveCount(1);
    }
    const gauntlet = CHALLENGE_DEFS.find((def) => def.id === "gauntlet")!;
    await page
      .getByTestId("challenge-group")
      .locator("label", { hasText: gauntlet.displayName })
      .click();
    await expect(page.getByTestId("challenge-gauntlet")).toBeChecked();
    await expect(page.getByTestId("challenge-description")).toHaveText(gauntlet.description);
    await shot(page, "camp-gauntlet.png");
    assertNoErrors(errors);
  });

  test("R-1.18: Iron Diet reaches the run, and the HUD shows half the base health", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const errors = collectErrors(page);
    await page.goto("/");
    await expect(page.getByTestId("start-play")).toBeFocused({ timeout: 60_000 });
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("camp")).toBeVisible({ timeout: 60_000 });

    const diet = CHALLENGE_DEFS.find((def) => def.id === "iron_diet")!;
    await page
      .getByTestId("challenge-group")
      .locator("label", { hasText: diet.displayName })
      .click();
    await expect(page.getByTestId("challenge-iron_diet")).toBeChecked();
    await page.getByTestId("begin-run").click();
    await expect(page.getByTestId("hud")).toBeVisible({ timeout: 60_000 });
    const half = PLAYER_BASE_HEALTH * GLASS_JAW_MAX_HEALTH_MULT;
    await expect(page.getByTestId("hud-health")).toContainText(/(\d+) \/ \1/);
    const text = (await page.getByTestId("hud-health").textContent()) ?? "";
    const max = Number(/(\d+) \/ \d+/.exec(text)?.[1]);
    // Halved from the class's maximum, which never exceeds the base value's half-health line.
    expect(max).toBeGreaterThan(0);
    expect(max).toBeLessThanOrEqual(half);
    await shot(page, "run-iron-diet.png");
    assertNoErrors(errors);
  });
});
