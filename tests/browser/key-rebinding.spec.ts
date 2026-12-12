/**
 * `@Key-rebinding` — Settings > Controls > Change keys (D-670): pick Change, press a key, and the
 * keycap and the saved record follow; a key another action holds is swapped; a menu key is
 * refused; Reset restores the defaults. Run:
 *
 *   CI=1 pnpm exec playwright test tests/browser/key-rebinding.spec.ts --project=chromium --workers=1 --trace off
 */

import { expect, test, type Page } from "@playwright/test";
import { openCamp } from "./p2-flow";

async function openControls(page: Page): Promise<void> {
  await page.getByTestId("tab-settings").click();
  await expect(page.getByTestId("key-rebinder")).toBeVisible();
}

async function change(page: Page, action: string, code: string): Promise<void> {
  await page.getByTestId(`rebind-${action}-change`).click();
  await expect(page.getByTestId(`rebind-${action}-change`)).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press(code);
}

test("keys rebind, swap, refuse menu keys, persist and reset", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/");
  await openCamp(page);
  await openControls(page);

  // A free key binds and the keycap follows.
  await change(page, "jump", "KeyX");
  await expect(page.getByTestId("rebind-jump-key")).toContainText("X");
  await expect(page.getByTestId("rebind-status")).toContainText("Jump is now X");

  // Pressing Esc while listening cancels and leaves the hub where it is.
  await page.getByTestId("rebind-dash-change").click();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("rebind-status")).toContainText("Left as it was");
  await expect(page.getByTestId("rebind-dash-change")).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByTestId("key-rebinder")).toBeVisible();

  // A menu key is refused and listening goes on.
  await page.getByTestId("rebind-dash-change").click();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("rebind-status")).toContainText("belongs to the menus");
  await expect(page.getByTestId("rebind-dash-change")).toHaveAttribute("aria-pressed", "true");

  // A key another action holds is swapped (W is Move forward's).
  await page.keyboard.press("KeyW");
  await expect(page.getByTestId("rebind-dash-key")).toContainText("W");
  await expect(page.getByTestId("rebind-moveForward-key")).toContainText("Shift");

  // The record is saved: it survives a reload.
  await page.waitForTimeout(1500);
  await page.reload();
  await openCamp(page);
  await openControls(page);
  await expect(page.getByTestId("rebind-jump-key")).toContainText("X");
  await expect(page.getByTestId("rebind-dash-key")).toContainText("W");

  // Reset restores every default.
  await page.getByTestId("rebind-reset").click();
  await expect(page.getByTestId("rebind-jump-key")).toContainText("Space");
  await expect(page.getByTestId("rebind-moveForward-key")).toContainText("W");
  await expect(page.getByTestId("rebind-reset")).toBeDisabled();
});
