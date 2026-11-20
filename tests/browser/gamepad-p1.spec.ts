/**
 * `@Gamepad-P1` — a stub pad plays a short run, and the HUD follows the active input method
 * (R-33.1, R-33.2, R-33.4, R-33.6, R-33.9, R-33.11). `navigator.getGamepads` is stubbed
 * (`./support/pad-stub`), so this proves OUR use of the API and not any real pad
 * (`artifacts/gamepad-p1/HARDWARE-CHECKLIST.md` is the real-hardware half).
 *
 * Flow: keyboard HUD (ultimate keycap `R`) → a stub Xbox-layout pad appears on a button press
 * and the keycap becomes the right-trigger glyph → the stick moves the player → the trigger
 * fires the ultimate → Start pauses (no pointer lock is held) → resume, then a disconnect
 * pauses and the pause menu says so → a key press returns the HUD to keys. Screenshots of
 * both HUD states at desktop and phone width go to `artifacts/gamepad-p1/`. Run:
 *
 *   CI=1 pnpm exec playwright test tests/browser/gamepad-p1.spec.ts --project=chromium --workers=1 --trace off
 */

import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  ENEMY_INSTANCE_CAPACITY,
  PLAYER_INSTANCE_CAPACITY,
  POOL_ORB_CAPACITY,
  PROJECTILE_INSTANCE_CAPACITY,
} from "@/render/scene";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";
import { installProbe, readPositions } from "./p15-probe";
import { beginRun } from "./p2-flow";
import { installPadStub, type PadStub } from "./support/pad-stub";

const ARTIFACTS = resolve("artifacts/gamepad-p1");
const PINNED_SEED = 0xc1a5_51c0;
const ENEMY_FLOATS = ENEMY_INSTANCE_CAPACITY * 16;
const MATRIX_FLOATS = [
  PLAYER_INSTANCE_CAPACITY * 16,
  ENEMY_FLOATS,
  PROJECTILE_INSTANCE_CAPACITY * 16,
  POOL_ORB_CAPACITY * 16,
];
const XBOX = "Xbox 360 Controller (XInput STANDARD GAMEPAD)";
const SONY = "054c-09cc-Wireless Controller";
/** More polled frames than the R-33.1 lockout: the lockout counts frames, and a software-GL page runs far under 60 Hz. */
const LOCKOUT_POLLS = 45;

const BUTTON = { bottom: 0, leftBumper: 4, rightTrigger: 7, start: 9 } as const;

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

/** Wait until the page has polled the pad more often than the R-33.1 lockout. */
async function pastLockout(page: Page): Promise<void> {
  const start = (await page.evaluate("window.__pad.polls()")) as number;
  await page.waitForFunction(
    ([from, count]) => (window as unknown as { __pad: PadStub }).__pad.polls() >= from! + count!,
    [start, LOCKOUT_POLLS],
  );
}

/** The run can earn a level while the test waits; its overlay is not a live phase, so skip it (Esc). */
async function clearLevelUp(page: Page): Promise<void> {
  if ((await page.getByTestId("level-up-overlay").count()) === 0) return;
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("level-up-overlay")).toHaveCount(0);
}

const method = (page: Page): Promise<string | null> =>
  page.getByTestId("run-ui").getAttribute("data-input-method");

async function dockBox(page: Page) {
  const box = await page.getByTestId("hud-dock").boundingBox();
  expect(box, "the dock has a box").not.toBeNull();
  return box!;
}

async function settleAnimations(page: Page): Promise<void> {
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (a) =>
          a.playState !== "running" ||
          a.effect === null ||
          !Number.isFinite(a.effect.getTiming().iterations ?? 1),
      ),
  );
}

test("@Gamepad-P1 a stub pad plays a run and the HUD follows the input method", async ({
  page,
}) => {
  test.setTimeout(300_000);
  mkdirSync(ARTIFACTS, { recursive: true });
  const diagnostics = collectErrors(page);
  await page.addInitScript(installPadStub);
  await page.addInitScript(installProbe, {
    seed: PINNED_SEED,
    matrixFloats: MATRIX_FLOATS,
    positionFloats: [16, ENEMY_FLOATS],
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");

  // The gesture rule: a connected pad is invisible until its first press.
  await pad(page, `connect(${JSON.stringify(XBOX)})`);
  expect(await page.evaluate("navigator.getGamepads().filter(Boolean).length")).toBe(0);

  await beginRun(page);
  await expect(page.getByTestId("hud-ultimate-key")).toHaveText("R");
  expect(await method(page)).toBe("keyboard-mouse");
  const keyboardDock = await dockBox(page);
  await settleAnimations(page);
  await page.screenshot({ path: resolve(ARTIFACTS, "hud-keyboard-1280x720.png") });

  // 1. A button press connects the pad and the keycap becomes the trigger glyph.
  await tap(page, BUTTON.bottom);
  await expect(page.getByTestId("run-ui")).toHaveAttribute("data-input-method", "gamepad");
  const ultimate = page.getByTestId("hud-ultimate-key");
  await expect(ultimate).toHaveAttribute("data-glyph", "rt");
  await expect(ultimate).toHaveAttribute("data-family", "letters");
  await expect(ultimate).toBeVisible();
  // The sprite the glyph points at parses as XML in the browser and holds the symbol it names.
  const spriteOk = await page.evaluate(
    async (url) => {
      const doc = new DOMParser().parseFromString(await (await fetch(url)).text(), "image/svg+xml");
      return doc.querySelector("parsererror") === null && doc.getElementById("rt") !== null;
    },
    new URL((await ultimate.locator("use").getAttribute("href")) as string, page.url()).href.split(
      "#",
    )[0]!,
  );
  expect(spriteOk, "the glyph sprite is well-formed and holds #rt").toBe(true);
  const glyphBox = await ultimate.boundingBox();
  expect(glyphBox!.width, "the glyph has a drawn box").toBeGreaterThan(12);
  expect(glyphBox!.height, "the glyph has a drawn box").toBeGreaterThan(12);
  const padDock = await dockBox(page);
  expect(Math.abs(padDock.width - keyboardDock.width), "dock width is stable").toBeLessThanOrEqual(
    1,
  );
  expect(
    Math.abs(padDock.height - keyboardDock.height),
    "dock height is stable",
  ).toBeLessThanOrEqual(1);
  expect(Math.abs(padDock.y - keyboardDock.y), "dock position is stable").toBeLessThanOrEqual(1);
  await settleAnimations(page);
  await page.screenshot({ path: resolve(ARTIFACTS, "hud-gamepad-1280x720.png") });

  await clearLevelUp(page);
  // 2. The left stick moves the player (R-33.3, R-33.7); at rest it does not (control).
  const read = (): ReturnType<typeof readPositions> => readPositions(page, ENEMY_FLOATS);
  await page.waitForTimeout(400);
  const rest0 = (await read()).player;
  await page.waitForTimeout(600);
  const rest1 = (await read()).player;
  expect(rest0).not.toBeNull();
  expect(
    Math.hypot(rest1!.x - rest0!.x, rest1!.z - rest0!.z),
    "no stick, no movement",
  ).toBeLessThan(0.05);
  await pad(page, "axis(1, -1)");
  await page.waitForTimeout(1500);
  const moved = (await read()).player;
  await pad(page, "axis(1, 0)");
  const travelled = Math.hypot(moved!.x - rest1!.x, moved!.z - rest1!.z);
  expect(travelled, "the stick moved the player").toBeGreaterThan(0.5);

  // 3. The right stick turns the camera: the view's yaw changes the player's heading target.
  // (The yaw reaches the sim as aimYaw; the unit and tape tests prove the number.)
  await pad(page, "axis(2, 1)");
  await page.waitForTimeout(600);
  await pad(page, "axis(2, 0)");

  // 4. The right trigger fires the ultimate.
  await clearLevelUp(page);
  const ult = page.getByTestId("hud-ultimate");
  await expect(ult).toHaveAttribute("data-ready", "true");
  await pad(page, `press(${BUTTON.rightTrigger})`);
  await expect(ult).toHaveAttribute("data-ready", "false", { timeout: 5_000 });
  await pad(page, `release(${BUTTON.rightTrigger})`);

  await clearLevelUp(page);
  // 5. Start pauses with no pointer lock held, and Resume shows the start glyph.
  await tap(page, BUTTON.start);
  await expect(page.getByTestId("pause-menu")).toBeVisible();
  await expect(page.getByTestId("pause-resume").locator("[data-glyph='start']")).toHaveCount(1);
  await settleAnimations(page);
  await page.screenshot({ path: resolve(ARTIFACTS, "pause-gamepad-1280x720.png") });
  await page.getByTestId("pause-resume").click();
  await expect(page.getByTestId("pause-menu")).toHaveCount(0);

  // 6. A key press after the lockout returns the HUD to keys, with no layout shift.
  await pastLockout(page);
  await page.keyboard.press("KeyW");
  await expect(page.getByTestId("run-ui")).toHaveAttribute("data-input-method", "keyboard-mouse");
  await expect(page.getByTestId("hud-ultimate-key")).toHaveText("R");
  const backDock = await dockBox(page);
  expect(Math.abs(backDock.width - keyboardDock.width)).toBeLessThanOrEqual(1);
  expect(Math.abs(backDock.height - keyboardDock.height)).toBeLessThanOrEqual(1);

  // 7. Sub-threshold noise switches nothing: a 0.3 stick for a second, a hand on the pad.
  await pad(page, "axis(1, 0.3)");
  await page.waitForTimeout(1000);
  await pad(page, "axis(1, 0)");
  expect(await method(page)).toBe("keyboard-mouse");

  // 8. Back to the pad, then a disconnect pauses once and the menu says so.
  await clearLevelUp(page);
  await pastLockout(page);
  await tap(page, BUTTON.bottom);
  await expect(page.getByTestId("run-ui")).toHaveAttribute("data-input-method", "gamepad");
  await pad(page, "disconnect()");
  await expect(page.getByTestId("pause-menu")).toBeVisible();
  await expect(page.getByTestId("pause-pad-lost")).toBeVisible();
  await settleAnimations(page);
  await page.screenshot({ path: resolve(ARTIFACTS, "pause-disconnected-1280x720.png") });

  // 9. The pad family follows the id: a Sony-vendor pad draws the plain dots (D-555).
  await pad(page, `connect(${JSON.stringify(SONY)})`);
  // The bottom face button would activate Resume in the pause (R-33.10); the bumper only wakes the pad.
  await tap(page, BUTTON.leftBumper);
  await expect(page.getByTestId("pause-resume").locator("[data-glyph='start']")).toHaveCount(1);
  await expect(page.getByTestId("pause-pad-lost")).toHaveCount(0);
  await page.getByTestId("pause-resume").click(); // a click is mouse use: it may switch the method back
  await expect(page.getByTestId("pause-menu")).toHaveCount(0);
  await pastLockout(page);
  await tap(page, BUTTON.bottom);
  await expect(page.getByTestId("run-ui")).toHaveAttribute("data-input-method", "gamepad");
  const sonyUltimate = page.getByTestId("hud-ultimate-key");
  await expect(sonyUltimate).toHaveAttribute("data-glyph", "rt");
  await expect(sonyUltimate).toHaveAttribute("data-family", "plain");

  await clearLevelUp(page);
  // 10. The same two HUD states at phone width.
  await page.setViewportSize({ width: 390, height: 844 });
  await settleAnimations(page);
  await expect(page.getByTestId("hud-ultimate-key")).toBeVisible();
  await page.screenshot({ path: resolve(ARTIFACTS, "hud-gamepad-390x844.png") });
  await pastLockout(page);
  await page.keyboard.press("KeyW");
  await expect(page.getByTestId("hud-ultimate-key")).toHaveText("R");
  await settleAnimations(page);
  await page.screenshot({ path: resolve(ARTIFACTS, "hud-keyboard-390x844.png") });
  const noScroll = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth + 1,
  );
  expect(noScroll, "no horizontal scroll at phone width").toBe(true);

  assertNoErrors(diagnostics);
});
