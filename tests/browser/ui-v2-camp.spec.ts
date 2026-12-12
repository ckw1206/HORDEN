/**
 * `@UIv2-camp` — Start with Boot inline and the Camp hub in a real browser (`08` §2.2, §2.5, §5;
 * UI v2 §5.0–§5.3, §6, F1, F9). Keyboard only: Enter on Start reaches Camp, Begin run holds
 * focus, `←`/`→` switch the creature (a locked one disables Begin run with its requirement),
 * `Q`/`E` cycle the tabs and Esc returns to Camp, the language menu switches the copy live, and
 * a second Enter starts the run with the default loadout. Writes the Start and Camp captures to
 * `artifacts/ui-v2/`.
 */

import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { SETTINGS_DEBOUNCE_MS } from "@/services/save";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";

const ARTIFACTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/ui-v2");

async function shot(page: Page, name: string): Promise<void> {
  mkdirSync(ARTIFACTS, { recursive: true });
  await page.screenshot({ path: resolve(ARTIFACTS, name) });
}

test.describe("@UIv2-camp Start and Camp", () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  test("Play, then Enter on Camp starts a run; the tabs, keys and locale work", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.goto("/");
    await expect(page.getByTestId("start-play")).toBeFocused();
    await expect(page.getByTestId("start-sign-in")).toBeDisabled();
    await expect(page.getByTestId("start-create-account")).toBeDisabled();
    await shot(page, "start.png");

    await page.keyboard.press("Enter");
    await expect(page.getByTestId("camp")).toBeVisible({ timeout: 60_000 });
    const begin = page.getByTestId("begin-run");
    await expect(begin).toBeFocused();
    await expect(page.getByTestId("roster-emberling")).toHaveAttribute("data-selected", "true");
    // R-20.1: the details window names the class and its role line.
    await expect(page.getByTestId("detail-class")).toContainText("Mage");
    await expect(page.getByTestId("detail-description")).toContainText("Fragile, slow to cast");
    // R-20.13: the class's attack range, read from the Mage record.
    await expect(page.getByTestId("detail-attack-range")).toHaveText("Attack range 16 m");
    await shot(page, "camp.png");

    // ←/→ switch the creature; a locked one disables Begin run with its requirement.
    await page.keyboard.press("ArrowRight");
    await expect(page.getByTestId("roster-aquafin")).toHaveAttribute("data-selected", "true");
    await expect(begin).toBeDisabled();
    await expect(begin).not.toHaveText(/Begin run/);
    await shot(page, "camp-locked.png");
    await page.keyboard.press("ArrowLeft");
    await expect(begin).toBeEnabled();
    await expect(begin).toBeFocused();

    // A Ctrl chord of E or → is unbound on the hub and not swallowed (08 §10.8).
    await page.keyboard.press("Control+e");
    await page.keyboard.press("Control+ArrowRight");
    await expect(page.getByTestId("camp")).toBeVisible();
    await expect(page.getByTestId("roster-emberling")).toHaveAttribute("data-selected", "true");
    await shot(page, "camp-chord-unbound.png");

    // Q/E cycle the tabs; Esc returns to Camp.
    await page.keyboard.press("e");
    await expect(page.getByTestId("creature-collection")).toBeVisible();
    await expect(page.getByTestId("bestiary")).toBeVisible();
    await expect(page.getByTestId("bestiary-progress")).toHaveText("0 / 10 discovered");
    await shot(page, "collection.png");
    await page.keyboard.press("e");
    await expect(page.getByTestId("tab-armory")).toHaveAttribute("aria-current", "page");
    await page.keyboard.press("q");
    await expect(page.getByTestId("tab-collection")).toHaveAttribute("aria-current", "page");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("camp")).toBeVisible();

    // The language menu switches the copy live, and back.
    await page.getByTestId("hub-locale-button").click();
    await page.getByTestId("hub-locale-zh-Hant-TW").click();
    await expect(page.getByTestId("tab-camp")).toHaveText("營地");
    await expect(page.getByTestId("detail-attack-range")).toHaveText("射程 16 公尺");
    await shot(page, "camp-zh.png");
    await page.getByTestId("hub-locale-button").click();
    await page.getByTestId("hub-locale-en-US").click();
    await expect(page.getByTestId("tab-camp")).toHaveText("Camp");

    // Enter on the focused Begin run starts the run with the default loadout.
    await begin.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("hud")).toBeVisible({ timeout: 60_000 });
    assertNoErrors(errors);
  });

  test("the language and the high-contrast HUD survive a reload, and the language applies before Start renders", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.goto("/");
    await page.getByTestId("start-play").click();
    await expect(page.getByTestId("camp")).toBeVisible({ timeout: 60_000 });
    await page.getByTestId("tab-settings").click();
    await page.getByTestId("settings-section-display").click();
    await page.getByTestId("setting-language-control-button").click();
    await page.getByTestId("setting-language-control-zh-Hant-TW").click();
    await page.getByTestId("settings-section-accessibility").click();
    const contrast = page.getByTestId("setting-high-contrast-hud-control");
    await contrast.click();
    await expect(contrast).toHaveAttribute("aria-pressed", "true");

    // Settings writes are debounced (`12` §8.1 T3); wait past the debounce so the record is on disk.
    await page.waitForTimeout(SETTINGS_DEBOUNCE_MS + 500);
    await page.reload();
    await expect(page.getByTestId("start-screen")).toHaveAttribute("lang", "zh-Hant-TW");
    await expect(page.getByTestId("start-play")).toContainText("開始遊戲");
    await page.getByTestId("start-play").click();
    await expect(page.getByTestId("camp")).toBeVisible({ timeout: 60_000 });
    await page.getByTestId("tab-settings").click();
    await page.getByTestId("settings-section-accessibility").click();
    await expect(page.getByTestId("setting-high-contrast-hud-control")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    assertNoErrors(errors);
  });
});

test.describe("@UIv2-camp Characters page naming (D-590)", () => {
  test.use({ viewport: { width: 960, height: 540 } });

  test("the tab, heading and progress line read Characters / 角色, with no collection or 圖鑑 text, on one line", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.goto("/");
    await expect(page.getByTestId("start-play")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("camp")).toBeVisible({ timeout: 60_000 });
    const cases = [
      { locale: "en-US", label: "Characters", old: /collection/i, file: "characters-en.png" },
      {
        locale: "zh-Hant-TW",
        label: "角色",
        old: /(?<!怪物)圖鑑|collection/i,
        file: "characters-zh.png",
      },
    ] as const;
    for (const c of cases) {
      await page.getByTestId("hub-locale-button").click();
      await page.getByTestId(`hub-locale-${c.locale}`).click();
      await page.getByTestId("tab-collection").click();
      const page_ = page.getByTestId("creature-collection");
      await expect(page_).toBeVisible();
      await expect(page.getByTestId("tab-collection")).toHaveText(c.label);
      await expect(page.getByTestId("collection-heading")).toHaveText(c.label);
      await expect(page.getByTestId("collection-bar")).toHaveAttribute("aria-label", c.label);
      await expect(page.getByTestId("collection-progress")).not.toHaveText(c.old);
      expect(await page.locator("body").innerText()).not.toMatch(c.old);
      expect(await page.locator("body").innerHTML()).not.toMatch(
        /aria-label="[^"]*(collection|(?<!怪物)圖鑑)/i,
      );
      for (const id of ["tab-collection", "collection-heading", "collection-progress"]) {
        // Counts the text's own lines: a tab is taller than its single line.
        const oneLine = await page.getByTestId(id).evaluate((el) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          const tops = [...range.getClientRects()].map((r) => Math.round(r.top));
          return Math.max(...tops) - Math.min(...tops) < 8;
        });
        expect(oneLine, id).toBe(true);
      }
      await shot(page, c.file);
    }
    assertNoErrors(errors);
  });
});
