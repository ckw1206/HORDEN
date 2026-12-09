/**
 * `@UIP2-hud` — the HUD's states in a live run (`08` §6.2, §6.5, §6.11; `R-28.13`, `R-1.22`):
 * a spent ultimate and a spent Flash are veiled and swept with their seconds; low health pulses
 * the HP frame and holds it still under reduced motion; a kit control takes the sand hover and
 * the 3px focus ring; the pieces stay apart at 1024 wide and at the run-start floor; and the HUD
 * holds no focusable element and no objective card (the sim sends no objective). Health is brought
 * down by spawned enemies, and the sim is held by the dev admin's time scale while a state is
 * read. Writes `artifacts/ui-p2/`.
 *
 *     pnpm exec playwright test tests/browser/ui-p2-hud.spec.ts --project=chromium
 */

import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { VIEWPORT_FLOOR_H_PX, VIEWPORT_FLOOR_W_PX } from "../../src/ui/root/ui-tokens";
import { beginRunFromCamp, openCamp } from "./p2-flow";

const OUT = resolve("artifacts/ui-p2");

type Actions = Record<string, (...args: unknown[]) => void>;

async function admin(page: Page, name: string, ...args: unknown[]): Promise<void> {
  await page.evaluate(
    ([action, rest]) => {
      const host = (window as unknown as { __hordenAdmin: { actions: Actions } }).__hordenAdmin;
      host.actions[action as string]!(...(rest as unknown[]));
    },
    [name, args] as const,
  );
}

async function startRun(page: Page, locale: "en-US" | "zh-Hant-TW" = "en-US"): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await openCamp(page);
  if (locale !== "en-US") {
    await page.getByTestId("hub-locale-button").click();
    await page.getByTestId(`hub-locale-${locale}`).click();
  }
  await beginRunFromCamp(page);
  await expect(page.getByTestId("hud")).toBeVisible({ timeout: 60_000 });
  await page.waitForFunction(
    () => (window as unknown as { __hordenAdmin?: unknown }).__hordenAdmin !== undefined,
  );
}

/**
 * Console errors and uncaught exceptions. The site ships no favicon, and a headed browser
 * channel logs that missing file as an error, so that one line is not counted.
 */
function collectPageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error" && !message.location().url.endsWith("/favicon.ico"))
      errors.push(message.text());
  });
  page.on("pageerror", (error) => errors.push(String(error)));
  return errors;
}

/** The pieces that must stay apart, as overlapping pairs; an absent piece is skipped. */
function overlaps(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const picks: [string, string][] = [
      ["wave panel", ".hz-wave-panel"],
      ["minimap", '[data-testid="hud-minimap"]'],
      ["timer", '[data-testid="hud-timer"]'],
      ["dock", '[data-testid="hud-dock"]'],
      ["round banner", ".hz-event-banner"],
    ];
    const boxes = picks.flatMap(([name, sel]) => {
      const el = document.querySelector(sel);
      return el === null ? [] : [{ name, r: el.getBoundingClientRect() }];
    });
    const out: string[] = [];
    for (let i = 0; i < boxes.length; i += 1) {
      const a = boxes[i]!;
      if (a.r.left < 0 || a.r.top < 0 || a.r.right > innerWidth || a.r.bottom > innerHeight)
        out.push(`${a.name} leaves the viewport`);
      for (let j = i + 1; j < boxes.length; j += 1) {
        const b = boxes[j]!;
        const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
        const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
        if (w > 0.5 && h > 0.5) out.push(`${a.name} overlaps ${b.name}`);
      }
    }
    return out;
  });
}

test("@UIP2-hud normal, cooldowns, 1024 wide and the run-start floor", async ({ page }) => {
  test.setTimeout(240_000);
  mkdirSync(OUT, { recursive: true });
  const errors = collectPageErrors(page);
  await startRun(page);
  await admin(page, "setFlag", "godMode", true);
  await admin(page, "setFlag", "freezeEnemies", true);
  // The first round's banner is on screen from the start: hold the sim at the floor with it up.
  const banner = page.locator(".hz-event-banner");
  await expect(banner).toBeVisible();
  await admin(page, "setTimeScale", 0);
  await page.setViewportSize({ width: VIEWPORT_FLOOR_W_PX, height: VIEWPORT_FLOOR_H_PX });
  await page.waitForTimeout(600);
  await page.screenshot({ path: resolve(OUT, "hud-banner-960x540.png") });
  expect(await overlaps(page), "the banner sits between the corners").toEqual([]);
  const bannerBox = (await banner.boundingBox())!;
  expect(bannerBox.y + bannerBox.height, "the banner clears the middle of the floor").toBeLessThan(
    VIEWPORT_FLOOR_H_PX / 3,
  );
  await page.setViewportSize({ width: 1280, height: 720 });
  await admin(page, "setTimeScale", 1);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: resolve(OUT, "hud-normal-1280x720.png") });
  await expect(page.getByTestId("hud-objective")).toHaveCount(0);
  await expect(
    page.getByTestId("hud").locator("button,input,select,a[href],[tabindex]"),
  ).toHaveCount(0);

  await page.keyboard.press("KeyR");
  const ult = page.locator('[data-testid="hud-ultimate"] .hz-slot');
  await expect(ult).toHaveAttribute("data-cooling", "true");
  const flash = page.locator('[data-testid="hud-dash"] .hz-slot');
  await expect
    .poll(
      async () => {
        await page.keyboard.press("ShiftLeft", { delay: 80 });
        return flash.getAttribute("data-cooling");
      },
      { timeout: 30_000, intervals: [150] },
    )
    .toBe("true");
  await admin(page, "setTimeScale", 0);
  await expect(page.getByTestId("hud-ultimate-seconds")).toBeVisible();
  await expect(page.getByTestId("hud-dash-seconds")).toBeVisible();
  const veil = await ult
    .locator(".hz-slot-sweep")
    .evaluate((el) => getComputedStyle(el).backgroundImage);
  expect(veil, "a cooling slot is swept").toContain("conic-gradient");
  await page.screenshot({ path: resolve(OUT, "hud-cooldowns-1280x720.png") });

  for (const viewport of [
    { width: 1024, height: 600 },
    { width: VIEWPORT_FLOOR_W_PX, height: VIEWPORT_FLOOR_H_PX },
  ]) {
    await page.setViewportSize(viewport);
    await page.waitForTimeout(400);
    await page.screenshot({
      path: resolve(OUT, `hud-${viewport.width}x${viewport.height}.png`),
    });
    expect(await overlaps(page), `${viewport.width}x${viewport.height}`).toEqual([]);
  }
  expect(errors).toEqual([]);
});

test("@UIP2-hud low health pulses, and holds still under reduced motion", async ({ page }) => {
  test.setTimeout(240_000);
  mkdirSync(OUT, { recursive: true });
  const errors = collectPageErrors(page);
  await startRun(page);
  const health = page.getByTestId("hud-health");
  await page.evaluate(() => {
    const host = (window as unknown as { __hordenAdmin: { actions: Actions } }).__hordenAdmin;
    new MutationObserver((_, observer) => {
      if (document.querySelector('[data-testid="hud-health"][data-low="true"]') === null) return;
      observer.disconnect();
      host.actions["setTimeScale"]!(0);
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["data-low"] });
  });
  await expect
    .poll(
      async () => {
        const card = page.getByTestId("level-up-card-0");
        if (await card.isVisible()) await card.click();
        const low = await health.getAttribute("data-low");
        if (low !== "true") await admin(page, "spawn", "basic_crawler", 1, 1);
        return low;
      },
      { timeout: 150_000, intervals: [700] },
    )
    .toBe("true");
  const frame = health.locator(".hz-hp-frame");
  const motion = () =>
    frame.evaluate((el) => {
      const style = getComputedStyle(el);
      return { animation: style.animationName, glow: style.boxShadow };
    });
  expect((await motion()).animation).toBe("hz-hp-pulse");
  await page.screenshot({ path: resolve(OUT, "hud-low-hp-1280x720.png") });

  await page.emulateMedia({ reducedMotion: "reduce" });
  const still = await motion();
  expect(still.animation, "no pulse under reduced motion").toBe("none");
  expect(still.glow, "the danger glow stays").not.toBe("none");
  await page.screenshot({ path: resolve(OUT, "hud-low-hp-reduced-motion.png") });
  expect(errors).toEqual([]);
});

test("@UIP2-hud kit hover and focus, and the HUD in zh-Hant", async ({ page }) => {
  test.setTimeout(180_000);
  mkdirSync(OUT, { recursive: true });
  const errors = collectPageErrors(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await openCamp(page);
  const button = page.getByTestId("hub-locale-button");
  const rest = await button.evaluate((el) => getComputedStyle(el).backgroundImage);
  await button.hover();
  const hovered = await button.evaluate((el) => getComputedStyle(el).backgroundImage);
  expect(hovered, "the hover changes the face").not.toBe(rest);
  await page.screenshot({ path: resolve(OUT, "kit-hover.png") });
  await button.press("Enter");
  await page.keyboard.press("ArrowDown");
  await page.waitForTimeout(400);
  const focused = await page.evaluate(() => {
    const style = getComputedStyle(document.activeElement!);
    return `${style.outlineWidth} ${style.outlineStyle}`;
  });
  expect(focused).toBe("3px solid");
  await page.screenshot({ path: resolve(OUT, "kit-focus.png") });
  await page.getByTestId("hub-locale-zh-Hant-TW").click();

  await beginRunFromCamp(page);
  await expect(page.getByTestId("hud")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("hud-health")).toHaveAttribute("aria-label", /生命/);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: resolve(OUT, "hud-zh-Hant-1280x720.png") });
  expect(errors).toEqual([]);
});
