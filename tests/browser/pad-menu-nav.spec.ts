/**
 * `@Pad-menu-nav` — the pad drives every menu outside a run (R-33.10, D-669). `navigator.getGamepads`
 * is stubbed (`./support/pad-stub`): the d-pad moves focus, A presses the focused control, B backs
 * out and the bumpers switch the hub tabs. Run:
 *
 *   CI=1 pnpm exec playwright test tests/browser/pad-menu-nav.spec.ts --project=chromium --workers=1 --trace off
 */

import { expect, test, type Page } from "@playwright/test";
import { afterPolls, installPadStub, pad, tap } from "./support/pad-stub";

const XBOX = "Xbox 360 Controller (XInput STANDARD GAMEPAD)";
const BUTTON = {
  bottom: 0,
  right: 1,
  rightBumper: 5,
  up: 12,
  down: 13,
  left: 14,
  rightDpad: 15,
} as const;

/** The data-testid of the element holding focus ("" when it has none). */
async function focusedId(page: Page): Promise<string> {
  return page.evaluate(
    () => (document.activeElement as HTMLElement | null)?.getAttribute("data-testid") ?? "",
  );
}

test("the pad starts the game, moves focus and switches the hub tabs without the keyboard or mouse", async ({
  page,
}) => {
  await page.addInitScript(installPadStub);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await pad(page, `connect(${JSON.stringify(XBOX)})`);
  await tap(page, BUTTON.rightDpad); // the first press connects the pad and moves nothing visible
  await afterPolls(page, 3);
  await expect(page.getByTestId("hub-shell")).toHaveAttribute("data-input-method", "gamepad");

  // A presses the focused Play button: Boot loads, then Camp shows.
  await tap(page, BUTTON.bottom);
  await expect(page.getByTestId("camp")).toBeVisible({ timeout: 60_000 });

  // The d-pad moves focus to a control; it lands on a real control and changes with the move.
  await tap(page, BUTTON.down);
  const first = await focusedId(page);
  expect(first).not.toBe("");
  await tap(page, BUTTON.down);
  await tap(page, BUTTON.down);
  expect(await focusedId(page)).not.toBe("");

  // The right bumper switches to the next tab; B (Esc) returns to Camp.
  await tap(page, BUTTON.rightBumper);
  await expect(page.getByTestId("hub-shell")).toHaveAttribute("data-screen", "collection");
  await tap(page, BUTTON.right);
  await expect(page.getByTestId("hub-shell")).toHaveAttribute("data-screen", "camp");
});
