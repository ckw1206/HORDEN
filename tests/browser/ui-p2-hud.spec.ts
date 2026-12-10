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
import { installPadStub, pad, tap } from "./support/pad-stub";

const OUT = resolve("artifacts/ui-p2");
/** The standard mapping's d-pad left, which drives nothing during a held run. */
const PAD_BUTTON = { LEFT: 14 } as const;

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
    // The hub is zoomed (`--hz-hub-scale`); the computed outline width scales with it and snaps to
    // device pixels, so it is read back in design px.
    const zoom = Number(style.getPropertyValue("--hz-hub-scale")) || 1;
    return { width: parseFloat(style.outlineWidth) / zoom, style: style.outlineStyle };
  });
  expect(focused.style).toBe("solid");
  expect(Math.abs(focused.width - 3)).toBeLessThan(0.3);
  await page.screenshot({ path: resolve(OUT, "kit-focus.png") });
  await page.getByTestId("hub-locale-zh-Hant-TW").click();

  await beginRunFromCamp(page);
  await expect(page.getByTestId("hud")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("hud-health")).toHaveAttribute("aria-label", /生命/);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: resolve(OUT, "hud-zh-Hant-1280x720.png") });
  expect(errors).toEqual([]);
});

/** Every keycap against every slot icon and every other keycap, as the pairs that touch. */
function keycapClashes(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const bar = document.querySelector('[data-testid="hud-skillbar"]')!;
    const keys = [...bar.querySelectorAll<HTMLElement>(".hz-key,.hz-glyph")];
    const arts = [...bar.querySelectorAll(".hz-slot-art")];
    const hit = (a: DOMRect, b: DOMRect): boolean =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
    const out: string[] = [];
    keys.forEach((key, i) => {
      const r = key.getBoundingClientRect();
      const name = key.textContent ?? "";
      if (arts.some((art) => hit(r, art.getBoundingClientRect())))
        out.push(`"${name}" covers a slot icon`);
      if (keys.slice(i + 1).some((other) => hit(r, other.getBoundingClientRect())))
        out.push(`"${name}" meets another keycap`);
      if (key.scrollWidth > key.clientWidth + 1) out.push(`"${name}" is cut`);
      if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight)
        out.push(`"${name}" leaves the viewport`);
    });
    return out;
  });
}

for (const locale of ["en-US", "zh-Hant-TW"] as const) {
  test(`@UIP2-hud no keycap covers a slot icon or another keycap in ${locale}`, async ({
    page,
  }) => {
    test.setTimeout(180_000);
    mkdirSync(OUT, { recursive: true });
    const errors = collectPageErrors(page);
    await page.addInitScript(installPadStub);
    await startRun(page, locale);
    await admin(page, "setFlag", "godMode", true);
    await admin(page, "setFlag", "freezeEnemies", true);
    await page.waitForTimeout(800);
    await admin(page, "setTimeScale", 0);
    const bar = page.getByTestId("hud-skillbar");
    const box = (await bar.boundingBox())!;
    await page.screenshot({
      path: resolve(OUT, `keycap-${process.env.KEYCAP_TAG ?? "after"}-${locale}.png`),
      clip: { x: box.x - 24, y: box.y - 40, width: box.width + 48, height: box.height + 56 },
    });

    // No rebinding screen ships, so a long rebound name is written into the keycaps in the page.
    const failures: string[] = [];
    for (const longName of [null, "Numpad Decimal"]) {
      if (longName !== null) {
        await bar.locator(".hz-key").evaluateAll((keys, text) => {
          for (const key of keys) key.textContent = text;
        }, longName);
      }
      for (const scale of [0.8, 1, 1.25, 1.5]) {
        await page.getByTestId("run-ui").evaluate((root, value) => {
          (root as HTMLElement).style.setProperty("--hz-ui-scale", String(value));
          root.setAttribute("data-ui-wrap", value >= 1.3 ? "true" : "false");
        }, scale);
        for (const viewport of [
          { width: 1280, height: 720 },
          { width: VIEWPORT_FLOOR_W_PX, height: VIEWPORT_FLOOR_H_PX },
        ]) {
          await page.setViewportSize(viewport);
          await page.waitForTimeout(100);
          for (const line of await keycapClashes(page))
            failures.push(`${viewport.width} x${scale} ${longName ?? "bound"}: ${line}`);
          if (longName === null && scale === 1.25 && viewport.width === VIEWPORT_FLOOR_W_PX) {
            const health = (await page.getByTestId("hud-health").boundingBox())!;
            expect((await bar.boundingBox())!.x, "the bottom row is one line").toBeGreaterThan(
              health.x + health.width,
            );
          }
        }
      }
    }

    // The pad's glyphs take the keycaps' place and are taller.
    await page.setViewportSize({ width: 1280, height: 720 });
    await pad(page, 'connect("Xbox Wireless Controller (STANDARD GAMEPAD)")');
    await tap(page, PAD_BUTTON.LEFT);
    await expect(bar.locator(".hz-glyph")).toHaveCount(2);
    for (const line of await keycapClashes(page)) failures.push(`pad: ${line}`);
    expect(failures).toEqual([]);
    expect(errors).toEqual([]);
  });
}
