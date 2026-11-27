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
    grantLevels(count: number): void;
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
async function observeRun(
  page: Page,
  withEnemies: boolean,
  /** Which counters must have moved before the maxima are read: every one, or only that a hit landed. */
  waitFor: "everything" | "a-hit" = "everything",
): Promise<Seen> {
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
    w.__max = { shake: 0, live: 0, drawn: 0, frames: 0, leveled: 0 };
    const loop = (): void => {
      const r = w.__hordenAdmin.state().readout.render;
      w.__max.shake = Math.max(w.__max.shake!, r.shakeImpulses);
      w.__max.live = Math.max(w.__max.live!, r.numbersLive);
      w.__max.drawn = Math.max(w.__max.drawn!, r.numbersDrawn);
      w.__max.frames! += 1;
      // The player's attack kills the crawlers before any reaches it, so no hurt cue is certain:
      // once a hit has landed, a level-up gives the shake its cue (`R-28.9`). Not sooner, as the
      // level-up pauses the run before a hit could land.
      if (w.__max.live! > 0 && !w.__max.leveled) {
        w.__max.leveled = 1;
        w.__hordenAdmin.actions.grantLevels(1);
      }
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
    w.__hordenAdmin.actions.spawn("basic_crawler", 5, 2.5);
  });
  // Wait on the counters, not the clock: a slow frame rate only delays the hit. A hit has landed
  // once a damage number is live (it is produced whether or not it is drawn).
  const readMax = (): Promise<Record<string, number>> =>
    page.evaluate(() => (window as unknown as { __max: Record<string, number> }).__max);
  await page
    .waitForFunction(
      (all) => {
        const m = (window as unknown as { __max: Record<string, number> }).__max;
        return m.live! > 0 && (!all || (m.shake! > 0 && m.drawn! > 0));
      },
      waitFor === "everything",
      { timeout: 90_000, polling: 100 },
    )
    .catch(async (error: unknown) => {
      // Name the counter that never moved, and whether the run was still live.
      const seen = await readMax();
      const hud = await page.getByTestId("hud").count();
      throw new Error(`${String(error)}; maxima ${JSON.stringify(seen)}; hud shown: ${hud}`);
    });
  const max = await readMax();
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
    expect(before.maxShake, "a level-up shakes the camera").toBeGreaterThan(0);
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
    const after = await observeRun(page, true, "a-hit");
    expect(after.maxShake, "shake off: no impulse is ever taken").toBe(0);
    expect(after.maxLive, "damage numbers off: the hits still happen").toBeGreaterThan(0);
    expect(after.maxDrawn, "damage numbers off: none is drawn").toBe(0);

    assertNoErrors(diagnostics);
  });

  test("@SettingsFeel R-29.14 turning bloom off changes the drawn frame around a bright effect", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const diagnostics = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.route(
      (url) => url.pathname === "/",
      (route) => {
        void route.fulfill({
          contentType: "text/html",
          body: "<!doctype html><title>bloom</title><body style='margin:0;background:#0d0f17'>",
        });
      },
    );
    await page.goto(POST_ON);
    const result = await page.evaluate(async () => {
      interface Look {
        shakeIntensity: number;
        bloom: boolean;
        damageNumbers: boolean;
        cameraDistance: number;
      }
      interface Renderer {
        readonly canvas: HTMLCanvasElement;
        readonly post?: { active: boolean; bloomOn: boolean };
        setLook?(look: Look): void;
        draw(snapshot: unknown, dtSeconds: number, input: unknown): void;
        skillCast(info: Record<string, unknown>): void;
        dispose(): void;
      }
      const url = "/src/render/scene/index.ts";
      const mod = (await import(/* @vite-ignore */ url)) as {
        createRunRenderer(host: HTMLElement): Renderer;
      };
      const host = document.createElement("div");
      host.style.cssText = "position:fixed;left:0;top:0;width:1280px;height:720px;";
      document.body.appendChild(host);
      const renderer = mod.createRunRenderer(host);
      const handleOf = (id: number): number => 2 ** 32 + id + 1;
      const entities = new Float32Array(7);
      entities.set([1, 0, 0, 0, Math.PI, 4, 0]);
      const snapshot = (tick: number) => ({
        tick,
        alpha: 1,
        entities,
        entityHandles: new Float64Array([handleOf(0)]),
        orbValues: new Float32Array(1),
        player: { handle: handleOf(0), x: 0, y: 0, z: 0, rotY: 0, grounded: true },
        lockOnHandle: null,
        bosses: [],
      });
      const probe = document.createElement("canvas");
      probe.width = renderer.canvas.width;
      probe.height = renderer.canvas.height;
      const ctx = probe.getContext("2d", { willReadFrequently: true })!;
      const read = (): Uint8ClampedArray => {
        ctx.drawImage(renderer.canvas, 0, 0);
        return ctx.getImageData(0, 0, probe.width, probe.height).data;
      };
      const look: Look = { shakeIntensity: 1, bloom: true, damageNumbers: true, cameraDistance: 1 };
      // Let the effect sprites and the model load, then light the frame with a fire cast.
      await new Promise((done) => setTimeout(done, 4000));
      renderer.draw(snapshot(1), 0.016, null);
      renderer.skillCast({ skillId: "flame_nova", x: 0, y: 0, z: 0.5, targetHandle: handleOf(0) });
      for (let t = 0; t < 4; t += 1) renderer.draw(snapshot(2 + t), 0.04, null);
      // A zero step freezes every effect, so the same frame can be drawn again.
      renderer.draw(snapshot(8), 0, null);
      const on1 = Uint8ClampedArray.from(read());
      renderer.draw(snapshot(8), 0, null);
      const on2 = Uint8ClampedArray.from(read());
      renderer.setLook?.({ ...look, bloom: false });
      renderer.draw(snapshot(8), 0, null);
      const off = Uint8ClampedArray.from(read());
      const postOn = renderer.post?.bloomOn ?? null;
      let repeatDiff = 0;
      let bloomDiff = 0;
      let bloomMax = 0;
      let onSum = 0;
      let offSum = 0;
      for (let i = 0; i < on1.length; i += 4) {
        const sum = (d: Uint8ClampedArray): number => d[i]! + d[i + 1]! + d[i + 2]!;
        if (Math.abs(sum(on1) - sum(on2)) > 6) repeatDiff += 1;
        const delta = sum(on1) - sum(off);
        if (Math.abs(delta) > 6) bloomDiff += 1;
        bloomMax = Math.max(bloomMax, Math.abs(delta));
        onSum += sum(on1);
        offSum += sum(off);
      }
      const active = renderer.post?.active ?? false;
      renderer.dispose();
      return { active, postOn, repeatDiff, bloomDiff, bloomMax, onSum, offSum };
    });
    console.log("bloom pixel probe", JSON.stringify(result));
    expect(result.active, "?post=on runs the composer").toBe(true);
    expect(result.postOn, "the readout follows the pass").toBe(false);
    expect(result.repeatDiff, "control: the same frame drawn twice is identical").toBe(0);
    expect(result.bloomDiff, "bloom off changes the pixels around the effect").toBeGreaterThan(
      1000,
    );
    expect(result.onSum, "bloom adds light, so the frame is brighter with it").toBeGreaterThan(
      result.offSum,
    );
    assertNoErrors(diagnostics);
  });

  test("@SettingsFeel the Settings sections do not overflow sideways at 390 x 844", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const diagnostics = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(POST_OFF);
    await openCamp(page);
    await page.getByTestId("tab-settings").click();
    await page.setViewportSize({ width: 390, height: 844 });
    for (const section of ["controls", "display", "accessibility", "audio", "look"]) {
      await page.getByTestId(`settings-section-${section}`).click();
      await page.waitForTimeout(500); // the screen fades in
      const overflow = await page.evaluate(() => {
        const panel = document.querySelector<HTMLElement>("[data-testid='settings-panel']")!;
        const box = panel.getBoundingClientRect();
        const wide: string[] = [];
        for (const el of panel.querySelectorAll<HTMLElement>("*")) {
          const r = el.getBoundingClientRect();
          if (r.width > 0 && (r.right > box.right + 1 || r.left < box.left - 1)) {
            wide.push(el.getAttribute("data-testid") ?? el.tagName);
          }
        }
        const doc = document.documentElement;
        return {
          page: doc.scrollWidth - doc.clientWidth,
          panel: panel.scrollWidth - panel.clientWidth,
          wide,
        };
      });
      expect(overflow, `section ${section}`).toEqual({ page: 0, panel: 0, wide: [] });
    }
    assertNoErrors(diagnostics);
  });
});
