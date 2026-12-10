/**
 * Reset progress (`01` R-15.14, `08` §11.5) and hero names (`08` §5.1) in the dev build. The
 * reset path: Settings → Progress → Reset progress → the confirm (Cancel focused) → Erase
 * progress lands on Start, and Play boots into a first-launch profile while the language the
 * player picked survives. The cancel path (button and Esc) erases nothing, on screen or on disk.
 * Screenshots go to `artifacts/reset-progress/`.
 */

import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { openCamp } from "./p2-flow";

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/reset-progress");
const ESSENCE = 4321;
const OWNED = ["emberling", "aquafin", "thornback"];
/** The save barrel as the dev server serves it; a variable, so the import is resolved in the page. */
const SAVE_MODULE = "/src/services/save/index.ts";

interface Stored {
  essence: number;
  owned: string[];
  locale: string | null;
}

/** Give the profile Essence and every creature through the product's save service. */
async function seed(page: Page): Promise<void> {
  await page.evaluate(
    async ([saveModule, essence, owned]) => {
      const mod = (await import(/* @vite-ignore */ saveModule)) as {
        SaveService: new () => {
          load(): Promise<{
            doc: { currency: { essenceBalance: number }; unlocks: { ownedCreatureIds: string[] } };
          }>;
          saveProfile(doc: unknown): Promise<void>;
        };
      };
      const service = new mod.SaveService();
      const { doc } = await service.load();
      doc.currency.essenceBalance = essence as number;
      doc.unlocks.ownedCreatureIds = owned as string[];
      await service.saveProfile(doc);
    },
    [SAVE_MODULE, ESSENCE, OWNED] as const,
  );
}

/** What is on disk, read by a fresh save service. */
async function stored(page: Page): Promise<Stored> {
  return page.evaluate(async (saveModule) => {
    const mod = (await import(/* @vite-ignore */ saveModule)) as {
      SaveService: new () => {
        load(): Promise<{
          doc: { currency: { essenceBalance: number }; unlocks: { ownedCreatureIds: string[] } };
        }>;
        loadSettings(): Promise<{ doc: { locale?: string } }>;
      };
    };
    const service = new mod.SaveService();
    const { doc } = await service.load();
    const settings = await service.loadSettings();
    return {
      essence: doc.currency.essenceBalance,
      owned: [...doc.unlocks.ownedCreatureIds].sort(),
      locale: settings.doc.locale ?? null,
    };
  }, SAVE_MODULE);
}

async function openProgress(page: Page): Promise<void> {
  await page.getByTestId("tab-settings").click();
  await page.getByTestId("settings-section-progress").click();
  await expect(page.getByTestId("setting-reset-progress-control")).toBeEnabled();
}

async function seededCamp(page: Page): Promise<void> {
  await page.goto("/");
  await expect(page.getByTestId("start-play")).toBeVisible({ timeout: 60_000 });
  await seed(page);
  await openCamp(page);
  await expect(page.getByTestId("hub-essence")).toContainText("4,321");
}

test.describe("reset progress (R-15.14)", () => {
  test.beforeAll(() => mkdirSync(OUT, { recursive: true }));

  test("Cancel and Esc close the confirm and erase nothing", async ({ page }) => {
    await seededCamp(page);
    await openProgress(page);

    await page.getByTestId("setting-reset-progress-control").click();
    const dialog = page.getByTestId("reset-progress-confirm");
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId("confirm-safe")).toBeFocused();
    await page.screenshot({ path: resolve(OUT, "confirm-en.png"), animations: "disabled" });
    await page.getByTestId("confirm-safe").click();
    await expect(dialog).toHaveCount(0);

    await page.getByTestId("setting-reset-progress-control").click();
    await expect(page.getByTestId("confirm-safe")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    // Esc closed the dialog only: the hub stays on Settings.
    await expect(page.getByTestId("settings-screen")).toBeVisible();

    // Enter on the focused Cancel is also safe.
    await page.getByTestId("setting-reset-progress-control").click();
    await page.keyboard.press("Enter");
    await expect(dialog).toHaveCount(0);

    await expect(page.getByTestId("hub-essence")).toContainText("4,321");
    expect(await stored(page)).toMatchObject({ essence: ESSENCE, owned: [...OWNED].sort() });
  });

  test("Erase progress returns to Start and boots a fresh profile, keeping the language", async ({
    page,
  }) => {
    await seededCamp(page);
    await page.getByTestId("hub-locale-button").click();
    await page.getByTestId("hub-locale-zh-Hant-TW").click();
    await openProgress(page);

    await page.getByTestId("setting-reset-progress-control").click();
    await expect(page.getByTestId("reset-progress-confirm")).toContainText("無法復原");
    await page.screenshot({ path: resolve(OUT, "confirm-zh.png"), animations: "disabled" });
    await page.getByTestId("confirm-danger").click();

    await expect(page.getByTestId("start-play")).toBeVisible();
    await expect(page.getByTestId("camp")).toHaveCount(0);
    await expect(page.getByTestId("start-screen")).toHaveAttribute("lang", "zh-Hant-TW");
    await page.screenshot({ path: resolve(OUT, "after-reset-start.png"), animations: "disabled" });
    await expect
      .poll(() => stored(page))
      .toStrictEqual({ essence: 0, owned: ["emberling"], locale: "zh-Hant-TW" });

    await openCamp(page);
    await expect(page.getByTestId("hub-essence")).toContainText(/^\D*0\D*$/);
    await page
      .getByTestId("roster-aquafin-radio")
      .evaluate((el) => (el as HTMLInputElement).click());
    await expect(page.getByTestId("detail-status")).toHaveText(/🔒|鎖|未解鎖/);
    await expect(page.getByTestId("begin-run")).toBeDisabled();

    // The fresh profile is on disk, not only in memory.
    await page.reload();
    await expect(page.getByTestId("start-play")).toBeVisible({ timeout: 60_000 });
    expect(await stored(page)).toStrictEqual({
      essence: 0,
      owned: ["emberling"],
      locale: "zh-Hant-TW",
    });
  });
});

test.describe("hero names (D-562)", () => {
  test.beforeAll(() => mkdirSync(OUT, { recursive: true }));

  for (const [locale, names, classes] of [
    ["en-US", ["Maren", "Wren", "Bram"], ["Mage", "Archer", "Warrior"]],
    ["zh-Hant-TW", ["瑪倫", "芮恩", "布蘭"], ["法師", "弓箭手", "戰士"]],
  ] as const) {
    test(`${locale}: the hero select shows each hero name with its class`, async ({ page }) => {
      await seededCamp(page);
      if (locale !== "en-US") {
        await page.getByTestId("hub-locale-button").click();
        await page.getByTestId(`hub-locale-${locale}`).click();
      }
      const ids = ["emberling", "aquafin", "thornback"] as const;
      for (let i = 0; i < ids.length; i++) {
        await page
          .getByTestId(`roster-${ids[i]}-radio`)
          .evaluate((el) => (el as HTMLInputElement).click());
        await expect(page.getByTestId("detail-name")).toHaveText(names[i] as string);
        await expect(page.getByTestId("detail-class-tag")).toHaveText(classes[i] as string);
      }
      await page
        .getByTestId("roster-emberling-radio")
        .evaluate((el) => (el as HTMLInputElement).click());
      await page.screenshot({
        path: resolve(OUT, `hero-select-${locale}.png`),
        animations: "disabled",
      });
    });
  }
});
