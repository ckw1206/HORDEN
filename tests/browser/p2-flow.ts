/**
 * `tests/browser/p2-flow` — the hub's click path as a helper for every browser spec that needs a
 * live run (`08` §2.2: Start → Boot → Camp → Run). The production page shows the hub first; there
 * is no way to a run that skips it. Every control is read by its `data-testid`, so the helper
 * drives what a player clicks.
 */

import { expect, type Page } from "@playwright/test";

export interface RunChoice {
  readonly creature?: string;
  readonly mode?: "classic" | "survival";
  readonly difficulty?: "Easy" | "Normal" | "Hard";
}

/** Press Play on the Start screen and wait for Camp (Boot loads content and profile). */
export async function openCamp(page: Page): Promise<void> {
  await page.getByTestId("start-play").click();
  await expect(page.getByTestId("camp")).toBeVisible({ timeout: 60_000 });
}

/** On Camp: pick a creature, a mode and a difficulty, then Begin run. */
export async function beginRunFromCamp(page: Page, choice: RunChoice = {}): Promise<void> {
  const { creature = "emberling", mode = "classic", difficulty = "Normal" } = choice;
  await page
    .getByTestId(`roster-${creature}-radio`)
    .evaluate((el) => (el as HTMLInputElement).click());
  await page.getByTestId(`mode-${mode}`).evaluate((el) => (el as HTMLInputElement).click());
  await page
    .getByTestId(`difficulty-${difficulty}`)
    .evaluate((el) => (el as HTMLInputElement).click());
  await page.getByTestId("begin-run").click();
}

/** Open the page's hub and begin a run; resolves once the HUD is on screen. */
export async function beginRun(page: Page, choice: RunChoice = {}): Promise<void> {
  await openCamp(page);
  await beginRunFromCamp(page, choice);
  await expect(page.getByTestId("hud")).toBeVisible({ timeout: 60_000 });
}
