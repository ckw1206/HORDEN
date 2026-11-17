/**
 * The compact Dock HUD in a live run (`08` §6.5, UI v3 §5.4): the dock is one bottom-centre
 * window at 56% of the width (at least 620px) inside the safe margin, vitals on the left and the
 * slots on the right, the top-left and top-right windows sit at the safe margin, nothing overlaps
 * the dock, and the ultimate's keycap reads the binding table (`R-5.15`). Slots draw icons, not
 * names, at every size; at 1024×600 the dock still fits and the keycap stays. Writes
 * `artifacts/ui-v2/hud-dock.png` and `artifacts/ui-v2/hud-dock-1024.png`.
 */

import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Locator } from "@playwright/test";
import { beginRun } from "./p2-flow";

const ARTIFACTS = resolve("artifacts/ui-v2");
const SAFE = 24;

async function box(locator: Locator) {
  const b = await locator.boundingBox();
  expect(b, "element has a box").not.toBeNull();
  return b!;
}

test("@UIv2-hud the Dock layout in a live run, at 1280×720 and 1024×600", async ({ page }) => {
  test.setTimeout(180_000);
  mkdirSync(ARTIFACTS, { recursive: true });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await beginRun(page);

  const dock = page.getByTestId("hud-dock");
  await expect(dock).toBeVisible();
  const d = await box(dock);
  expect(Math.abs(d.width - 1280 * 0.56), "dock is 56% wide").toBeLessThanOrEqual(2);
  expect(Math.abs(d.x + d.width / 2 - 640), "dock is centred").toBeLessThanOrEqual(2);
  expect(
    Math.abs(720 - (d.y + d.height) - SAFE),
    "dock sits on the safe margin",
  ).toBeLessThanOrEqual(2);

  const xp = await box(page.getByTestId("hud-xp"));
  const health = await box(page.getByTestId("hud-health"));
  const slots = await box(page.getByTestId("hud-abilities"));
  expect(health.y, "health above XP").toBeLessThan(xp.y);
  expect(slots.x, "slots right of the vitals").toBeGreaterThan(health.x + health.width);
  await expect(page.locator("[data-testid^='hud-ability-slot-']")).toHaveCount(4);
  await expect(page.getByTestId("hud-ultimate-key")).toHaveText("R");

  const topRight = await box(page.locator(".hz-hud-top-right"));
  expect(Math.abs(1280 - (topRight.x + topRight.width) - SAFE)).toBeLessThanOrEqual(2);
  expect(Math.abs(topRight.y - SAFE)).toBeLessThanOrEqual(2);
  const topLeft = page.getByTestId("hud-region-layer");
  if ((await topLeft.count()) > 0) {
    const tl = await box(topLeft);
    expect(Math.abs(tl.x - SAFE)).toBeLessThanOrEqual(2);
    expect(tl.y + tl.height, "top-left window clears the dock").toBeLessThan(d.y);
  }
  expect(topRight.y + topRight.height, "top-right window clears the dock").toBeLessThan(d.y);

  await expect(page.locator(".hz-slot-name")).toHaveCount(0);
  await expect(page.locator("[data-testid='hud-ability-slot-0'] .hz-slot-art")).toBeVisible();
  await page.screenshot({ path: resolve(ARTIFACTS, "hud-dock.png") });

  await page.setViewportSize({ width: 1024, height: 600 });
  await expect(page.getByTestId("hud-ultimate-key")).toBeVisible();
  const small = await box(dock);
  expect(small.y, "dock fits the 1024×600 viewport").toBeGreaterThan(0);
  expect(small.x, "dock keeps inside the width").toBeGreaterThanOrEqual(0);
  await page.screenshot({ path: resolve(ARTIFACTS, "hud-dock-1024.png") });
});
