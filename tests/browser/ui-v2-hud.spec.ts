/**
 * The in-run HUD in a live run, laid out as the design system's HudScreen (`08` §6.5): the wave
 * panel top-left and the minimap with the timer pill top-right, each on the safe margin; the
 * bottom row centred on the safe margin with the HP bar over the Lv/EXP row to the left of the
 * skill bar (abilities, ultimate, Flash); nothing overlaps the bottom row; the ultimate's keycap
 * reads the binding table (`R-5.15`); slots draw icons, not names; no social, camp, equipment or
 * skill-tree control and no run currency is on screen. At 1024×600 the row still fits and the
 * keycap stays. Writes `artifacts/ui-v2/hud-dock.png`, `artifacts/ui-v2/hud-dock-1024.png` and
 * `artifacts/ui-v2/hud-dock-zh.png`.
 */

import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Locator } from "@playwright/test";
import { beginRun, openCamp, beginRunFromCamp } from "./p2-flow";

const ARTIFACTS = resolve("artifacts/ui-v2");
const SAFE = 24;

async function box(locator: Locator) {
  const b = await locator.boundingBox();
  expect(b, "element has a box").not.toBeNull();
  return b!;
}

test("@UIv2-hud the HudScreen layout in a live run, at 1280×720 and 1024×600", async ({ page }) => {
  test.setTimeout(180_000);
  mkdirSync(ARTIFACTS, { recursive: true });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await beginRun(page);

  const dock = page.getByTestId("hud-dock");
  await expect(dock).toBeVisible();
  const d = await box(dock);
  expect(Math.abs(d.x + d.width / 2 - 640), "the bottom row is centred").toBeLessThanOrEqual(2);
  expect(
    Math.abs(720 - (d.y + d.height) - SAFE),
    "the bottom row sits on the safe margin",
  ).toBeLessThanOrEqual(2);

  const xp = await box(page.getByTestId("hud-xp"));
  const health = await box(page.getByTestId("hud-health"));
  const bar = await box(page.getByTestId("hud-skillbar"));
  expect(health.y + health.height, "HP above Lv/EXP").toBeLessThanOrEqual(xp.y + 0.5);
  expect(Math.abs(health.width - 300), "the HP bar is 300px").toBeLessThanOrEqual(1);
  expect(bar.x, "the skill bar is right of the vitals").toBeGreaterThan(health.x + health.width);
  await expect(page.locator("[data-testid^='hud-ability-slot-']")).toHaveCount(4);
  // The slot itself: its column is as wide as its key name.
  const flash = await box(page.locator("[data-testid='hud-dash'] .hz-slot"));
  const ult = await box(page.getByTestId("hud-ultimate"));
  expect(flash.x, "Flash is the skill bar's last slot").toBeGreaterThan(ult.x);
  expect(Math.abs(flash.width - 56), "Flash is a normal 56px slot").toBeLessThanOrEqual(1);
  await expect(page.getByTestId("hud-ultimate-key")).toHaveText("R");

  const topRight = await box(page.locator(".hz-hud-top-right"));
  expect(Math.abs(1280 - (topRight.x + topRight.width) - SAFE)).toBeLessThanOrEqual(2);
  expect(Math.abs(topRight.y - SAFE)).toBeLessThanOrEqual(2);
  const minimap = await box(page.getByTestId("hud-minimap"));
  const timer = await box(page.getByTestId("hud-timer"));
  expect(timer.y, "the timer pill is under the minimap").toBeGreaterThan(
    minimap.y + minimap.height,
  );
  expect(Math.abs(minimap.width - 136), "the minimap is 136px").toBeLessThanOrEqual(1);
  const topLeft = await box(page.getByTestId("hud-region-layer"));
  expect(Math.abs(topLeft.x - SAFE)).toBeLessThanOrEqual(2);
  expect(Math.abs(topLeft.y - SAFE)).toBeLessThanOrEqual(2);
  expect(topLeft.width, "the wave panel is at least 260px").toBeGreaterThanOrEqual(259.5);
  expect(topLeft.y + topLeft.height, "the wave panel clears the bottom row").toBeLessThan(d.y);
  expect(topRight.y + topRight.height, "the top-right column clears the bottom row").toBeLessThan(
    d.y,
  );
  await expect(page.getByTestId("hud-objective")).toHaveCount(0);

  const text = (await page.getByTestId("hud").textContent()) ?? "";
  expect(text).not.toMatch(/\bMP\b|chat|party|guild|friend|armory|equipment|skill tree|camp/i);
  await expect(page.getByTestId("hud").locator("button")).toHaveCount(0);
  await expect(page.getByTestId("hud-essence")).toHaveCount(0);
  await expect(page.getByTestId("hud-gold")).toHaveCount(0);

  await expect(page.locator(".hz-slot-name")).toHaveCount(0);
  await expect(
    page
      .locator(
        "[data-testid='hud-ability-slot-0'] .hz-slot-art, [data-testid='hud-ability-slot-0'] .hz-slot-icon",
      )
      .first(),
  ).toBeVisible();
  await page.screenshot({ path: resolve(ARTIFACTS, "hud-dock.png") });

  await page.setViewportSize({ width: 1024, height: 600 });
  await expect(page.getByTestId("hud-ultimate-key")).toBeVisible();
  const small = await box(dock);
  expect(small.y, "the bottom row fits the 1024×600 viewport").toBeGreaterThan(0);
  expect(small.x, "the bottom row keeps inside the width").toBeGreaterThanOrEqual(0);
  expect(small.x + small.width).toBeLessThanOrEqual(1024);
  await page.screenshot({ path: resolve(ARTIFACTS, "hud-dock-1024.png") });
});

test("@UIv2-hud the HUD in zh-Hant at 1280×720", async ({ page }) => {
  test.setTimeout(180_000);
  mkdirSync(ARTIFACTS, { recursive: true });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await openCamp(page);
  await page.getByTestId("hub-locale-button").click();
  await page.getByTestId("hub-locale-zh-Hant-TW").click();
  await beginRunFromCamp(page);
  await expect(page.getByTestId("hud")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("hud-wave-count")).toBeVisible();
  await expect(page.getByTestId("hud-health")).toHaveAttribute("aria-label", /生命/);
  await expect(page.getByTestId("hud-xp-text")).toHaveText(/^EXP \d+\.\d%$/);
  await expect(page.getByTestId("hud-minimap")).toBeVisible();
  await page.screenshot({ path: resolve(ARTIFACTS, "hud-dock-zh.png") });
});
