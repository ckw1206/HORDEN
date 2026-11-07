/**
 * `tests/browser/p2-flow` — the hub's click path as a helper for every browser spec that needs a
 * live run (`08` §2.2: Start → Boot → Main menu → Character select → Mode select → Run). The
 * production page shows the hub first; there is no way to a run that skips it. Every control is
 * read by its `data-testid`, so the helper drives what a player clicks.
 */

import { expect, type Page } from "@playwright/test";

export interface RunChoice {
  readonly creature?: string;
  readonly mode?: "classic" | "survival";
  readonly difficulty?: "Easy" | "Normal" | "Hard";
}

/** Press Play on the Start screen and wait for the main menu (Boot loads content and profile). */
export async function openMainMenu(page: Page): Promise<void> {
  await page.getByTestId("start-play").click();
  await expect(page.getByTestId("main-menu")).toBeVisible({ timeout: 60_000 });
}

/** From the main menu: Play, pick a creature, pick mode and difficulty, then Begin run. */
export async function beginRunFromMainMenu(page: Page, choice: RunChoice = {}): Promise<void> {
  const { creature = "emberling", mode = "classic", difficulty = "Normal" } = choice;
  await page.getByTestId("menu-play").click();
  await expect(page.getByTestId("character-select")).toBeVisible();
  await page.getByTestId(`roster-${creature}-radio`).check();
  await page.getByTestId("select").click();
  await expect(page.getByTestId("mode-select")).toBeVisible();
  await page.getByTestId(`mode-${mode}`).check();
  await page.getByTestId(`difficulty-${difficulty}`).check();
  await page.getByTestId("begin-run").click();
}

/** Open the page's hub and begin a run; resolves once the HUD is on screen. */
export async function beginRun(page: Page, choice: RunChoice = {}): Promise<void> {
  await openMainMenu(page);
  await beginRunFromMainMenu(page, choice);
  await expect(page.getByTestId("hud")).toBeVisible({ timeout: 60_000 });
}
