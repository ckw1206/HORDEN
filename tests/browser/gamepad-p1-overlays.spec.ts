/**
 * `@Gamepad-P1-overlays` — a pad-only player works the in-run overlays (R-33.2, R-33.8, R-33.10,
 * `08` §10.4): pauses and resumes with Start, moves focus with the d-pad and activates with the
 * bottom face button, goes back with the right face button, picks a level-up card by moving to
 * it, and acts on the results (any button advances the reveal, left retries, right goes to Camp).
 * After the run is begun with one click (menus outside a run are P2), no key and no mouse event
 * is sent: every step is the stub pad (`./support/pad-stub`). It also checks the prompts tell the
 * truth: glyphs in the overlays the pad drives, keycaps on the hub tabs it does not.
 *
 *   CI=1 pnpm exec playwright test tests/browser/gamepad-p1-overlays.spec.ts --project=chromium --workers=1 --trace off
 */

import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";
import { beginRun, openCamp } from "./p2-flow";
import { installPadStub } from "./support/pad-stub";

const ARTIFACTS = resolve("artifacts/gamepad-p1");
const XBOX = "Xbox 360 Controller (XInput STANDARD GAMEPAD)";

/** Standard-mapping button indices. */
const BTN = {
  bottom: 0,
  right: 1,
  left: 2,
  leftBumper: 4,
  rightBumper: 5,
  start: 9,
  dpadUp: 12,
  dpadDown: 13,
  dpadLeft: 14,
  dpadRight: 15,
} as const;

async function pad(page: Page, call: string): Promise<void> {
  await page.evaluate(`window.__pad.${call}`);
}

/** Press and release a button across enough frames for the polling page to see both edges. */
async function tap(page: Page, button: number): Promise<void> {
  await pad(page, `press(${button})`);
  await page.waitForTimeout(160);
  await pad(page, `release(${button})`);
  await page.waitForTimeout(160);
}

const focusedTestId = (page: Page): Promise<string | null> =>
  page.evaluate(() => document.activeElement?.getAttribute("data-testid") ?? null);

interface AdminWindow {
  __hordenAdmin: { actions: Record<string, (...args: unknown[]) => void> };
}

async function admin(page: Page, call: string, ...args: unknown[]): Promise<void> {
  await page.evaluate(
    ([name, rest]) => {
      const act = (window as unknown as AdminWindow).__hordenAdmin.actions;
      act[name as string]!(...(rest as unknown[]));
    },
    [call, args] as const,
  );
}

async function startRun(page: Page): Promise<void> {
  await beginRun(page);
  await page.waitForFunction(
    () => (window as unknown as { __hordenAdmin?: unknown }).__hordenAdmin !== undefined,
  );
  await admin(page, "setFlag", "godMode", true);
}

test("@Gamepad-P1-overlays a pad-only player pauses, picks a level-up card and acts on the results", async ({
  page,
}) => {
  test.setTimeout(300_000);
  mkdirSync(ARTIFACTS, { recursive: true });
  const diagnostics = collectErrors(page);
  await page.addInitScript(installPadStub);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");

  // The run is begun with one click: the Camp is a P2 menu. From here on, only the pad.
  await startRun(page);
  await pad(page, `connect(${JSON.stringify(XBOX)})`);
  await tap(page, BTN.leftBumper); // a button the run does not use wakes the pad
  await expect(page.getByTestId("run-ui")).toHaveAttribute("data-input-method", "gamepad");

  // 1. Start pauses (no lock is held) and Start resumes.
  await tap(page, BTN.start);
  await expect(page.getByTestId("pause-menu")).toBeVisible();
  expect(await page.evaluate("document.pointerLockElement === null")).toBe(true);
  await expect(page.getByTestId("pause-resume").locator("[data-glyph='start']")).toHaveCount(1);
  await tap(page, BTN.start);
  await expect(page.getByTestId("pause-menu")).toHaveCount(0);

  // 2. In the pause: the d-pad moves focus, the bottom face button activates, the right face
  // button goes back one step and, from the top step, resumes.
  await tap(page, BTN.start);
  await expect(page.getByTestId("pause-menu")).toBeVisible();
  await expect.poll(() => focusedTestId(page)).toBe("pause-resume");
  await tap(page, BTN.dpadDown);
  await expect.poll(() => focusedTestId(page)).toBe("pause-settings");
  await tap(page, BTN.bottom);
  await expect(page.getByTestId("pause-menu")).toHaveAttribute("data-step", "settings");
  await tap(page, BTN.right);
  await expect(page.getByTestId("pause-menu")).toHaveAttribute("data-step", "menu");
  await expect.poll(() => focusedTestId(page)).toBe("pause-resume");
  await tap(page, BTN.right);
  await expect(page.getByTestId("pause-menu")).toHaveCount(0);

  // 3. Level-up: the d-pad moves to the second card and the bottom face button picks that one.
  await admin(page, "grantLevels", 1);
  const overlay = page.getByTestId("level-up-overlay");
  await expect(overlay).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("[data-testid^='level-up-card-']")).toHaveCount(3);
  await expect(
    page.getByTestId("level-up-skip").locator("[data-glyph='letters-right']"),
  ).toHaveCount(1);
  await page.waitForTimeout(500); // the deal-in settles
  await expect(page.getByTestId("level-up-card-0")).toHaveAttribute("data-focused", "true");
  await tap(page, BTN.dpadRight);
  await expect(page.getByTestId("level-up-card-1")).toHaveAttribute("data-focused", "true");
  const pickedName = (
    (await page.getByTestId("level-up-card-1").locator(".hz-card-name").textContent()) ?? ""
  ).trim();
  expect(pickedName).not.toBe("");
  await page.screenshot({ path: resolve(ARTIFACTS, "levelup-pad-1280x720.png") });
  await tap(page, BTN.bottom);
  await expect(overlay).toHaveCount(0, { timeout: 10_000 });
  // The pick that landed is the focused card's: the pause's build list names it.
  await tap(page, BTN.start);
  await expect(page.getByTestId("pause-menu")).toBeVisible();
  await expect(page.getByTestId("pause-build")).toContainText(pickedName.replace(/\s*\+.*$/, ""));

  // 4. Exit run by pad: down to Exit run, confirm opens the dialog on its safe option, right
  // moves to Abandon, the bottom face button abandons.
  await tap(page, BTN.dpadDown);
  await tap(page, BTN.dpadDown);
  await expect.poll(() => focusedTestId(page)).toBe("pause-exit");
  await tap(page, BTN.bottom);
  await expect(page.getByTestId("pause-confirm")).toBeVisible();
  await expect.poll(() => focusedTestId(page)).toBe("confirm-safe");
  await tap(page, BTN.dpadRight);
  await expect.poll(() => focusedTestId(page)).toBe("confirm-danger");
  await tap(page, BTN.bottom);

  // 5. Results: a button advances the reveal and acts on nothing; the glyphs name the buttons;
  // left retries.
  const results = page.getByTestId("results-screen");
  await expect(results).toBeVisible();
  await tap(page, BTN.dpadUp);
  await expect(results).toHaveAttribute("data-stage", "4");
  await expect(results).toBeVisible();
  await expect(
    page.getByTestId("results-restart").locator("[data-glyph='letters-left']"),
  ).toHaveCount(1);
  await expect(
    page.getByTestId("results-main-menu").locator("[data-glyph='letters-right']"),
  ).toHaveCount(1);
  await page.screenshot({ path: resolve(ARTIFACTS, "results-pad-1280x720.png") });
  await tap(page, BTN.left);
  await expect(results).toHaveCount(0, { timeout: 30_000 });
  await expect(page.getByTestId("hud")).toBeVisible({ timeout: 60_000 });

  // 6. A second run ends and the right face button goes to Camp.
  await page.waitForFunction(
    () => (window as unknown as { __hordenAdmin?: unknown }).__hordenAdmin !== undefined,
  );
  await tap(page, BTN.start);
  await expect(page.getByTestId("pause-menu")).toBeVisible();
  await tap(page, BTN.dpadDown);
  await tap(page, BTN.dpadDown);
  await tap(page, BTN.bottom);
  await expect(page.getByTestId("pause-confirm")).toBeVisible();
  await tap(page, BTN.dpadRight);
  await tap(page, BTN.bottom);
  await expect(results).toBeVisible();
  await tap(page, BTN.dpadUp);
  await expect(results).toHaveAttribute("data-stage", "4");
  await tap(page, BTN.right);
  await expect(results).toHaveCount(0, { timeout: 30_000 });

  // 7. Back in the hub the bumpers are the tab keys (R-33.17): the prompts show the pad, and a bumper steps the tab.
  await expect(page.getByTestId("tab-key-prev")).toHaveAttribute("data-prompt", "gamepad");
  await expect(page.getByTestId("tab-key-next")).toHaveAttribute("data-prompt", "gamepad");
  await expect(page.getByTestId("tab-camp")).toHaveAttribute("aria-current", "page");
  await tap(page, BTN.rightBumper);
  await expect(page.getByTestId("tab-camp")).not.toHaveAttribute("aria-current", "page");

  assertNoErrors(diagnostics);
});

/** Press `button` until the focused control has this test id; fails after `max` presses. */
async function padTo(page: Page, testId: string, button: number, max = 40): Promise<void> {
  for (let i = 0; i < max; i += 1) {
    if ((await focusedTestId(page)) === testId) return;
    await tap(page, button);
  }
  expect(await focusedTestId(page)).toBe(testId);
}

test("@Gamepad-P1-overlays a pad-only player changes a volume slider in pause Settings and it persists", async ({
  page,
}) => {
  test.setTimeout(300_000);
  const diagnostics = collectErrors(page);
  await page.addInitScript(installPadStub);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await startRun(page);
  await pad(page, `connect(${JSON.stringify(XBOX)})`);
  await tap(page, BTN.leftBumper);
  await expect(page.getByTestId("run-ui")).toHaveAttribute("data-input-method", "gamepad");

  await tap(page, BTN.start);
  await expect(page.getByTestId("pause-menu")).toBeVisible();
  await padTo(page, "pause-settings", BTN.dpadDown);
  await tap(page, BTN.bottom);
  await expect(page.getByTestId("pause-menu")).toHaveAttribute("data-step", "settings");

  // Focus starts on Back, the last control; up reaches the Audio section tab, then its master
  // slider: right steps it by the slider's own step.
  await padTo(page, "settings-section-audio", BTN.dpadUp);
  await tap(page, BTN.bottom);
  const master = page.getByTestId("setting-master-volume-control");
  await expect(master).toBeVisible();
  await padTo(page, "setting-master-volume-control", BTN.dpadDown);
  const start = Number(await master.inputValue());
  const step = Number(await master.getAttribute("step"));
  await tap(page, BTN.dpadRight);
  await tap(page, BTN.dpadRight);
  await tap(page, BTN.dpadRight);
  await tap(page, BTN.dpadLeft);
  expect(Number(await master.inputValue())).toBeCloseTo(start + 2 * step, 5);
  expect(await focusedTestId(page), "left and right on a slider do not move focus").toBe(
    "setting-master-volume-control",
  );
  // Confirm on a range does nothing harmful: same value, same step, same focus.
  const changed = await master.inputValue();
  await tap(page, BTN.bottom);
  expect(await master.inputValue()).toBe(changed);
  await expect(page.getByTestId("pause-menu")).toHaveAttribute("data-step", "settings");
  expect(await focusedTestId(page)).toBe("setting-master-volume-control");

  // Back to the menu and resume, then reload: the value persisted.
  await tap(page, BTN.right);
  await expect(page.getByTestId("pause-menu")).toHaveAttribute("data-step", "menu");
  await tap(page, BTN.start);
  await expect(page.getByTestId("pause-menu")).toHaveCount(0);
  await page.waitForTimeout(800);
  await page.reload();
  await openCamp(page);
  await page.getByTestId("tab-settings").click();
  await page.getByTestId("settings-section-audio").click();
  expect(Number(await page.getByTestId("setting-master-volume-control").inputValue())).toBeCloseTo(
    Number(changed),
    5,
  );
  assertNoErrors(diagnostics);
});
