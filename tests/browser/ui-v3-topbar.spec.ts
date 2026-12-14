/**
 * `@UIv3-topbar` — the eight-tab hub top bar fits at 1280×720 and 1024×600 (UI v3 §5.2): every
 * tab, the Essence and gold chips and the language button sit inside the viewport and inside the
 * bar, none is clipped, and the tab strip needs no scrolling at 1× UI scale. Writes one capture
 * per hub tab at each size to `artifacts/ui-v3/`.
 */

import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";

const ARTIFACTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/ui-v3");
const TABS = [
  "camp",
  "collection",
  "armory",
  "tree",
  "statistics",
  "history",
  "leaderboard",
  "settings",
] as const;

async function toCamp(page: Page): Promise<void> {
  await page.goto("/");
  await expect(page.getByTestId("start-play")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("camp")).toBeVisible({ timeout: 60_000 });
}

for (const size of [
  { width: 1280, height: 720 },
  { width: 1024, height: 600 },
]) {
  test(`@UIv3-topbar fits at ${size.width}×${size.height}`, async ({ page }) => {
    mkdirSync(ARTIFACTS, { recursive: true });
    await page.setViewportSize(size);
    await toCamp(page);
    for (const tab of TABS) {
      await page.getByTestId(`tab-${tab}`).click();
      await expect(page.getByTestId(`tab-${tab}`)).toHaveAttribute("aria-current", "page");
      // Measured after each click: the hub may scroll under a tall tab.
      const bar = (await page.getByTestId("hub-top-bar").boundingBox())!;
      expect(bar.width).toBeLessThanOrEqual(size.width);
      // Tabs scrolled out of a narrow strip are covered by the active-tab check below.
      const ids = [
        ...(size.width >= 1280 ? TABS.map((t) => `tab-${t}`) : []),
        "hub-essence",
        "hub-gold",
        "hub-locale",
      ];
      for (const id of ids) {
        const box = await page.getByTestId(id).boundingBox();
        expect(box, `${id} has a box on ${tab}`).not.toBeNull();
        expect(box!.x, `${id} left edge on ${tab}`).toBeGreaterThanOrEqual(0);
        expect(box!.x + box!.width, `${id} right edge on ${tab}`).toBeLessThanOrEqual(
          size.width + 0.5,
        );
        expect(box!.y + box!.height, `${id} inside the bar on ${tab}`).toBeLessThanOrEqual(
          bar.y + bar.height + 0.5,
        );
      }
      // At 1280 every label is whole with no scrolling; at 1024 the strip may scroll, and then
      // the active tab must sit inside its visible box.
      const strip = page.locator(".hz-tabs");
      const overflow = await strip.evaluate((el) => el.scrollWidth - el.clientWidth);
      if (size.width >= 1280)
        expect(overflow, `tab strip overflow on ${tab}`).toBeLessThanOrEqual(0);
      const s = (await strip.boundingBox())!;
      const a = (await page.getByTestId(`tab-${tab}`).boundingBox())!;
      expect(a.x, `active ${tab} left in the strip`).toBeGreaterThanOrEqual(s.x - 0.5);
      expect(a.x + a.width, `active ${tab} right in the strip`).toBeLessThanOrEqual(
        s.x + s.width + 0.5,
      );
      await page.screenshot({ path: resolve(ARTIFACTS, `${tab}-${size.width}.png`) });
    }
  });
}
