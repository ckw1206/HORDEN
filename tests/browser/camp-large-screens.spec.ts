/**
 * `@camp-scale` — the camp lobby on large screens (design system: CampScreen, CharacterStage). The
 * camp is drawn at 1440×900 and zoomed as one piece, so at 1280×720, 1920×1080 and 2560×1440 it
 * fills the window; the roster, stage and details share one top line and one bottom line; the
 * stage is a framed diorama that fills its cell; and the hero's feet sit on the stage disc at every
 * size. Writes a capture per size to `artifacts/camp-scale/`.
 */

import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";

const ARTIFACTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/camp-scale");

const SIZES = [
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
  { width: 2560, height: 1440 },
] as const;

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

async function box(page: Page, testId: string): Promise<Box> {
  const found = await page.getByTestId(testId).boundingBox();
  if (found === null) throw new Error(`${testId} has no box`);
  return found;
}

for (const size of SIZES) {
  test.describe(`@camp-scale ${size.width}×${size.height}`, () => {
    test.use({ viewport: size });
    test.setTimeout(180_000);

    test("the camp fills the window and the hero stands on the disc", async ({ page }) => {
      const errors = collectErrors(page);
      await page.goto("/");
      await expect(page.getByTestId("start-play")).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("camp")).toBeVisible({ timeout: 60_000 });
      // The 3D model is loaded when the canvas reports where the feet landed.
      const canvas = page.locator('[data-testid="camp-portrait-model"] canvas[data-feet-frac]');
      await expect(canvas).toBeVisible({ timeout: 60_000 });

      // Every hero card carries its drawn portrait and emblem, not the flat chip.
      for (const id of ["mage", "warrior", "archer"]) {
        const card = page.locator(`.hz-charcard[data-hero="${id}"]`);
        await expect(card.locator("img.hz-charcard-portrait")).toHaveCount(1);
        await expect(card.locator("img.hz-charcard-emblem")).toHaveCount(1);
        await expect(card.locator('[data-testid="creature-chip"]')).toHaveCount(0);
      }

      const scale = Math.min(2, Math.max(0.8, Math.min(size.width / 1440, size.height / 900)));
      const roster = await box(page, "camp-roster");
      const stage = await box(page, "camp-stage");
      const detail = await box(page, "creature-detail");
      const launch = await box(page, "launch-bar");

      // One top line and one bottom line for the three panels.
      expect(Math.abs(roster.y - stage.y)).toBeLessThanOrEqual(1);
      expect(Math.abs(detail.y - stage.y)).toBeLessThanOrEqual(1);
      expect(Math.abs(roster.y + roster.height - (stage.y + stage.height))).toBeLessThanOrEqual(1);
      expect(Math.abs(detail.y + detail.height - (stage.y + stage.height))).toBeLessThanOrEqual(1);
      // Roster and details keep their design widths (340 and 420) times the zoom; only the stage grows.
      expect(Math.abs(roster.width - 340 * scale)).toBeLessThanOrEqual(2);
      expect(Math.abs(detail.width - 420 * scale)).toBeLessThanOrEqual(2);
      // The camp fills the window: the setup panel ends at the bottom margin, the details at the right.
      expect(size.height - (launch.y + launch.height)).toBeLessThanOrEqual(24 * scale);
      expect(size.width - (detail.x + detail.width)).toBeLessThanOrEqual(26 * scale);
      // The stage fills its cell: the canvas covers the whole stage box.
      const canvasBox = await box(page, "camp-portrait-model");
      expect(Math.abs(canvasBox.width - stage.width)).toBeLessThanOrEqual(4 * scale + 2);
      expect(Math.abs(canvasBox.height - stage.height)).toBeLessThanOrEqual(4 * scale + 2);

      mkdirSync(ARTIFACTS, { recursive: true });
      const heroes = ["mage", "archer", "warrior"];
      for (const [index, hero] of heroes.entries()) {
        if (index > 0) {
          const before = await page.getByTestId("camp-stage-plate").innerText();
          await page.getByTestId("camp-next").click();
          await expect(page.getByTestId("camp-stage-plate")).not.toHaveText(before);
          await expect(canvas).toBeVisible({ timeout: 60_000 });
        }
        // The feet sit on the disc: the model's feet line (18% from the bottom of the stage) is the
        // disc's centre, and the rendered figure is 66% of the box tall.
        const feet = Number(await canvas.getAttribute("data-feet-frac"));
        const top = Number(await canvas.getAttribute("data-top-frac"));
        expect(feet).toBeGreaterThan(0.17);
        expect(feet).toBeLessThan(0.19);
        expect(top - feet).toBeGreaterThan(0.6);
        expect(top - feet).toBeLessThan(0.7);
        // The weapon may rise above the body line but its tip stays inside the stage.
        const weapon = Number(await canvas.getAttribute("data-weapon-frac"));
        expect(weapon).toBeLessThan(0.99);
        // The backing store follows the on-screen size, not the design size, at any hub zoom.
        const backingWidth = await canvas.evaluate((el) => (el as HTMLCanvasElement).width);
        const dpr = await page.evaluate(() => window.devicePixelRatio);
        expect(Math.abs(backingWidth - canvasBox.width * dpr)).toBeLessThanOrEqual(
          canvasBox.width * dpr * 0.02 + 2,
        );

        const disc = await box(page, "camp-stage-disc");
        // The name plate sits under the disc at the bottom of the stage.
        const plate = await box(page, "camp-stage-plate");
        expect(plate.y).toBeGreaterThan(disc.y + disc.height - 2);
        expect(plate.y + plate.height).toBeLessThanOrEqual(stage.y + stage.height);
        const feetY = canvasBox.y + canvasBox.height * (1 - feet);
        expect(Math.abs(disc.y + disc.height / 2 - feetY)).toBeLessThanOrEqual(3);
        expect(Math.abs(disc.x + disc.width / 2 - (stage.x + stage.width / 2))).toBeLessThanOrEqual(
          2,
        );

        await page.screenshot({
          path: resolve(ARTIFACTS, `camp-${size.width}x${size.height}-${hero}.png`),
        });
        if (index === 0) {
          await page.screenshot({
            path: resolve(ARTIFACTS, `camp-${size.width}x${size.height}.png`),
          });
        }
      }
      assertNoErrors(errors);
    });
  });
}
