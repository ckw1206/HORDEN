import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";
import { openCamp, beginRunFromCamp } from "./p2-flow";

/**
 * `@PauseSettingsLayout` — the settings panel fits whatever width its host gives it (`08` §4.5,
 * §8.1, §13): opened over Pause at a short window and at the `08` §13 floor, in English and in
 * zh-Hant, every section's controls lie inside the panel, nothing scrolls sideways, and no label
 * or help line is squeezed into a one-character column. The hub's Settings tab keeps its two
 * columns at the minimum supported viewport and stacks on a phone-width window.
 *
 *     pnpm exec playwright test tests/browser/pause-settings-layout.spec.ts --project=chromium
 *
 * Screenshots of the pause menu's settings go to `artifacts/pause-settings/` (gitignored).
 */

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/pause-settings");
const SECTIONS = ["controls", "display", "look", "accessibility", "audio", "progress"] as const;
/** A window shorter than the `R-1.22` run-start floor, and the floor itself (`08` §13). */
const PAUSE_VIEWPORTS = [
  { width: 1000, height: 470 },
  { width: 960, height: 540 },
] as const;
const LOCALES = ["en-US", "zh-Hant-TW"] as const;

interface Fit {
  /** Elements whose box leaves the panel sideways, as `tag.class` and the overshoot in px. */
  outside: string[];
  /** Scroll containers in the panel's ancestry, or the panel itself, that scroll sideways. */
  sideScroll: string[];
  /** Labels taller than two lines, with their line count. */
  tallLabels: string[];
  /** Labels narrower than 1.8 characters' width (one character per line), unless a single character. */
  narrowLabels: string[];
  /** Help lines narrower than eight characters' width. */
  narrowHelp: string[];
  /** The number of grid columns of the panel's layout. */
  layoutColumns: number;
}

/** Measure the open settings panel's fit against its own box. */
function measure(page: Page): Promise<Fit> {
  return page.getByTestId("settings-panel").evaluate((panel) => {
    const box = panel.getBoundingClientRect();
    const name = (el: Element): string =>
      `${el.tagName.toLowerCase()}.${[...el.classList].join(".")}[${el.getAttribute("data-testid") ?? ""}]`;
    const outside: string[] = [];
    for (const el of panel.querySelectorAll("*")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const over = Math.max(box.left - r.left, r.right - box.right);
      if (over > 1) outside.push(`${name(el)} +${over.toFixed(1)}px`);
    }
    const sideScroll: string[] = [];
    for (
      let el: Element | null = panel;
      el !== null && el !== document.body;
      el = el.parentElement
    ) {
      if (el.scrollWidth > el.clientWidth + 1) {
        sideScroll.push(`${name(el)} ${el.scrollWidth}>${el.clientWidth}`);
      }
    }
    // The hub is zoomed (`--hz-hub-scale`): rects are in screen px, computed font sizes in design px.
    const zoom = Number(getComputedStyle(panel).getPropertyValue("--hz-hub-scale")) || 1;
    const tallLabels: string[] = [];
    const narrowLabels: string[] = [];
    for (const el of panel.querySelectorAll(".hz-setting-label")) {
      const lh = parseFloat(getComputedStyle(el).lineHeight);
      const lines = el.getBoundingClientRect().height / zoom / lh;
      if (lines > 2.5) tallLabels.push(`${el.textContent ?? ""}: ${lines.toFixed(1)} lines`);
      const fs = parseFloat(getComputedStyle(el).fontSize);
      const w = el.getBoundingClientRect().width / zoom;
      if ((el.textContent ?? "").length > 1 && w < 1.8 * fs) {
        narrowLabels.push(`${el.textContent ?? ""}: ${w.toFixed(0)}px`);
      }
    }
    const narrowHelp: string[] = [];
    for (const el of panel.querySelectorAll(".hz-setting .hz-help")) {
      const fs = parseFloat(getComputedStyle(el).fontSize);
      const w = el.getBoundingClientRect().width / zoom;
      if (w > 0 && w < 8 * fs) narrowHelp.push(`${el.textContent ?? ""}: ${w.toFixed(0)}px`);
    }
    const layout = panel.querySelector(".hz-settings-layout");
    const layoutColumns =
      layout === null ? 0 : getComputedStyle(layout).gridTemplateColumns.split(" ").length;
    return { outside, sideScroll, tallLabels, narrowLabels, narrowHelp, layoutColumns };
  });
}

function expectFits(fit: Fit, where: string): void {
  expect(fit.outside, `${where}: controls outside the panel`).toEqual([]);
  expect(fit.sideScroll, `${where}: sideways scroll`).toEqual([]);
  expect(fit.tallLabels, `${where}: labels over two lines`).toEqual([]);
  expect(fit.narrowLabels, `${where}: labels narrower than two characters`).toEqual([]);
  expect(fit.narrowHelp, `${where}: help squeezed to a column`).toEqual([]);
}

async function setHidden(page: Page, hidden: boolean): Promise<void> {
  await page.evaluate((value) => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => value });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
}

async function setLocale(page: Page, locale: string): Promise<void> {
  await page.getByTestId("hub-locale-button").click();
  await page.getByTestId(`hub-locale-${locale}`).click();
}

for (const locale of LOCALES) {
  test(`@PauseSettingsLayout the settings over Pause fit a short window in ${locale}`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    mkdirSync(OUT, { recursive: true });
    const diagnostics = collectErrors(page);
    // The run starts at the minimum supported viewport: a guarded start below the `R-1.22`
    // floor is refused, while a live run is never stopped by a resize, so each case's size is
    // set after the run is up.
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("/");
    await openCamp(page);
    await setLocale(page, locale);
    await beginRunFromCamp(page);
    await expect(page.getByTestId("hud")).toBeVisible({ timeout: 60_000 });
    // The run pauses the way a hidden page does (`R-14.5`), as the p2 gate pauses it.
    await expect
      .poll(
        async () => {
          await setHidden(page, true);
          const paused = await page.getByTestId("pause-menu").count();
          await setHidden(page, false);
          return paused;
        },
        { timeout: 20_000, message: "the hidden page pauses" },
      )
      .toBe(1);
    await page.getByTestId("pause-settings").click();
    await expect(page.getByTestId("pause-menu")).toHaveAttribute("data-step", "settings");

    for (const viewport of PAUSE_VIEWPORTS) {
      await page.setViewportSize(viewport);
      for (const section of SECTIONS) {
        await page.getByTestId(`settings-section-${section}`).click();
        await expect(page.getByTestId(`settings-rows-${section}`)).toBeAttached();
        expectFits(
          await measure(page),
          `${locale} ${viewport.width}x${viewport.height} ${section}`,
        );
      }
      await page.getByTestId("settings-section-controls").click();
      await page.screenshot({
        path: resolve(OUT, `pause-settings-${locale}-${viewport.width}x${viewport.height}.png`),
      });
    }
    assertNoErrors(diagnostics);
  });
}

test("@PauseSettingsLayout the hub Settings tab keeps two columns on desktop and stacks on a phone", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const diagnostics = collectErrors(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await openCamp(page);
  await setLocale(page, "zh-Hant-TW");
  await page.getByTestId("tab-settings").click();
  for (const [viewport, columns] of [
    [{ width: 1280, height: 720 }, 2],
    [{ width: 390, height: 844 }, 1],
  ] as const) {
    await page.setViewportSize(viewport);
    for (const section of SECTIONS) {
      await page.getByTestId(`settings-section-${section}`).click();
      const fit = await measure(page);
      const where = `hub ${viewport.width}x${viewport.height} ${section}`;
      expect(fit.layoutColumns, `${where}: layout columns`).toBe(columns);
      expectFits(fit, where);
    }
  }
  assertNoErrors(diagnostics);
});
