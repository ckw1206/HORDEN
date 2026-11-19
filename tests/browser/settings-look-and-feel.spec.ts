import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";
import { openCamp, beginRunFromCamp } from "./p2-flow";

/**
 * `@SettingsFeel` — the look-and-feel settings (`01` R-28.15 shake, R-29.14 bloom, R-24.16 damage
 * numbers, R-4.14 camera distance; `DECISIONS.md` D-543, D-551) in the real game: each option is
 * changed in the Settings screen, the page is reloaded, the controls still show it, and a real
 * run then draws accordingly. What the run drew is read from the renderer's own counters through
 * the dev admin overlay's readout (`render`), so the check is of the game and not of a stub.
 *
 *     pnpm exec playwright test tests/browser/settings-look-and-feel.spec.ts --project=chromium
 *
 * `?post=on` forces the post chain (SwiftShader would otherwise run without one, R-29.7), so the
 * bloom option has a pass to turn off; its frames are too slow for a fight, so the fight runs
 * with `?post=off`. Screenshots of the Settings menu at desktop and phone
 * width go to `artifacts/settings-feel/` (gitignored).
 */

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/settings-feel");
/** The post chain forced on: frames are slow under SwiftShader, so it is used to read the bloom pass only. */
const POST_ON = "/?post=on";
/** The post chain forced off: frames are fast enough for enemies to hurt the player. */
const POST_OFF = "/?post=off";

interface Render {
  shakeImpulses: number;
  eyeDistance: number;
  numbersLive: number;
  numbersDrawn: number;
  bloomOn: boolean;
}
interface Admin {
  actions: {
    spawn(id: string, count: number, distM: number): void;
  };
  state(): { readout: { render: Render } };
}

const readRender = (page: Page): Promise<Render> =>
  page.evaluate(
    () => (window as unknown as { __hordenAdmin: Admin }).__hordenAdmin.state().readout.render,
  );

interface Seen {
  bloomOn: boolean;
  /** The camera's distance before anything is spawned, once it has settled. */
  eyeDistance: number;
  maxShake: number;
  maxLive: number;
  maxDrawn: number;
}

/** Begin a run from Camp, stand a few enemies around the player (they hurt it, and its own attacks hit them), and record what is drawn. */
async function observeRun(page: Page, withEnemies: boolean): Promise<Seen> {
  await beginRunFromCamp(page);
  await expect(page.getByTestId("hud")).toBeVisible({ timeout: 60_000 });
  await page.locator("[data-game-host]").focus();
  await page.waitForTimeout(1_500);
  const settled = await readRender(page);
  if (!withEnemies) {
    return {
      bloomOn: settled.bloomOn,
      eyeDistance: settled.eyeDistance,
      maxShake: 0,
      maxLive: 0,
      maxDrawn: 0,
    };
  }
  // An in-page frame loop keeps the maxima, so no frame's counters are missed between reads.
  await page.evaluate(() => {
    const w = window as unknown as { __hordenAdmin: Admin; __max: Record<string, number> };
    w.__max = { shake: 0, live: 0, drawn: 0, frames: 0 };
    const loop = (): void => {
      const r = w.__hordenAdmin.state().readout.render;
      w.__max.shake = Math.max(w.__max.shake!, r.shakeImpulses);
      w.__max.live = Math.max(w.__max.live!, r.numbersLive);
      w.__max.drawn = Math.max(w.__max.drawn!, r.numbersDrawn);
      w.__max.frames! += 1;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    w.__hordenAdmin.actions.spawn("basic_crawler", 5, 2.5);
  });
  const until = Date.now() + 6_000;
  while (Date.now() < until && (await page.getByTestId("hud").count()) > 0) {
    await page.waitForTimeout(100);
  }
  const max = await page.evaluate(
    () => (window as unknown as { __max: Record<string, number> }).__max,
  );
  return {
    bloomOn: settled.bloomOn,
    eyeDistance: settled.eyeDistance,
    maxShake: max.shake!,
    maxLive: max.live!,
    maxDrawn: max.drawn!,
  };
}

const openLook = async (page: Page): Promise<void> => {
  await page.getByTestId("tab-settings").click();
  await page.getByTestId("settings-section-look").click();
};

test.describe("[SettingsFeel] look and feel", () => {
  test("@SettingsFeel each option persists across a reload and changes what a run draws", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    mkdirSync(OUT, { recursive: true });
    const diagnostics = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(POST_OFF);
    await openCamp(page);

    // Defaults: every option as it shipped, so a first run is unchanged.
    await openLook(page);
    await expect(page.getByTestId("setting-shake-intensity-1")).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expect(page.getByTestId("setting-bloom-control")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("setting-camera-distance-1")).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expect(page.getByTestId("setting-damage-numbers-control")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.waitForTimeout(800); // the screen fades in
    await page.screenshot({ path: resolve(OUT, "settings-look-desktop.png") });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: resolve(OUT, "settings-look-phone.png"), fullPage: true });
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.getByTestId("tab-camp").click();

    const before = await observeRun(page, true);
    expect(before.eyeDistance, "the camera sits at the base distance (7 m)").toBeCloseTo(7, 1);
    expect(before.maxShake, "a hit shakes the camera").toBeGreaterThan(0);
    expect(before.maxLive, "numbers are produced").toBeGreaterThan(0);
    expect(before.maxDrawn, "and drawn").toBeGreaterThan(0);
    await page.goto(POST_ON);
    await openCamp(page);
    expect((await observeRun(page, false)).bloomOn, "bloom runs by default").toBe(true);

    // Change every option, reload, and the controls still show it.
    await page.goto(POST_OFF);
    await openCamp(page);
    await openLook(page);
    await page.getByTestId("setting-shake-intensity-0").click();
    await page.getByTestId("setting-bloom-control").click();
    await page.getByTestId("setting-camera-distance-1.25").click();
    await page.getByTestId("setting-damage-numbers-control").click();
    await page.screenshot({ path: resolve(OUT, "settings-look-changed-desktop.png") });
    // Settings are written debounced (`SETTINGS_DEBOUNCE_MS`, 400 ms): let the write land first.
    await page.waitForTimeout(1_000);
    await page.goto(POST_ON);
    await openCamp(page);
    await openLook(page);
    await expect(page.getByTestId("setting-shake-intensity-0")).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expect(page.getByTestId("setting-bloom-control")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await expect(page.getByTestId("setting-camera-distance-1.25")).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expect(page.getByTestId("setting-damage-numbers-control")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    await page.getByTestId("tab-camp").click();
    const postOn = await observeRun(page, false);
    expect(postOn.bloomOn, "bloom off: the pass is skipped").toBe(false);
    expect(postOn.eyeDistance, "far camera: 1.25 × 7 m").toBeCloseTo(8.75, 1);

    await page.goto(POST_OFF);
    await openCamp(page);
    const after = await observeRun(page, true);
    expect(after.maxShake, "shake off: no impulse is ever taken").toBe(0);
    expect(after.maxLive, "damage numbers off: the hits still happen").toBeGreaterThan(0);
    expect(after.maxDrawn, "damage numbers off: none is drawn").toBe(0);

    assertNoErrors(diagnostics);
  });
});
