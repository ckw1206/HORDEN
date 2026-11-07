import { test, expect, type Page } from "@playwright/test";
import { mkdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";
import { decodePngStats } from "./png-decode";
import { ENEMY_INSTANCE_CAPACITY } from "@/render/scene";

/**
 * `[P1]` — the first-playable gate (`15-roadmap.md` §12 P1, `14` §15.5; charter §6.5).
 *
 * It runs in the `production` Playwright project: against `vite build` served by `vite
 * preview`, never the dev server. The shipped bundle publishes no test API (`14` §13), so
 * everything here is observed from outside the page, the way a player or a driver would:
 *
 * - **HUD and overlays** are read from the DOM the player sees (`data-testid` values owned by
 *   `ui/**`).
 * - **The player and the enemies** are read from what the renderer uploads to the GPU. The
 *   renderer keeps one instanced mesh per kind; an init script wraps `bufferData` and
 *   `bufferSubData` and keeps the latest upload of the player's matrix buffer (one instance)
 *   and of the enemy matrix buffer (`ENEMY_INSTANCE_CAPACITY` instances). A live instance's
 *   matrix ends in a 1 (its `w`), a released slot is all zeros, and the translation is in
 *   elements 12..14. These are the positions the renderer was told to draw, so a player or
 *   an enemy that does not move in the sim cannot move here.
 * - **The seed** is pinned by replacing the page's `crypto.getRandomValues`, the app's
 *   session RNG (R-1.2), so a run is the same run each time the gate runs. The app is not
 *   told; only its entropy source is.
 *
 * **Vacuity controls (`14` §15.4).** The gate's movement and liveness readers are checked
 * against a frozen run: the page reports `visibilitychange → hidden`, which pauses the run
 * (R-14.5), and every reader must then report *no* movement and an unchanged HUD.
 *
 * The grep tag `@P1` selects this file. Artifacts are written to `artifacts/browser/`.
 */

const ARTIFACTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/browser");

/** The run seed the page's entropy source returns. */
const PINNED_SEED = 0xc1a5_51c0;

/** One enemy matrix buffer holds this many floats. */
const ENEMY_BUFFER_FLOATS = ENEMY_INSTANCE_CAPACITY * 16;

/** Wall time one held direction lasts in the movement pattern, ms. */
const LEG_MS = 900;

/** A frame's worth of real time the sampler waits between two enemy reads, ms. */
const SAMPLE_GAP_MS = 250;

/** Furthest an enemy can plausibly travel between two reads, metres. Beyond it a row is a respawn. */
const MAX_STEP_M = 3;

/** Least displacement counted as movement, metres. */
const MIN_STEP_M = 0.02;

interface Point {
  readonly x: number;
  readonly z: number;
}

interface Readings {
  readonly player: Point | null;
  readonly enemies: Point[];
  /** How many matrix uploads the probe has seen; proves the renderer is drawing. */
  readonly uploads: number;
}

interface Hud {
  readonly hp: string;
  readonly xp: string;
  readonly level: string;
  readonly timer: string;
}

/** Installed before any page script: pins the run seed and records the renderer's uploads. */
function installProbes(args: { seed: number; enemyFloats: number }): void {
  const realGetRandomValues = Crypto.prototype.getRandomValues;
  Crypto.prototype.getRandomValues = function getRandomValues<T extends ArrayBufferView | null>(
    this: Crypto,
    array: T,
  ): T {
    if (array instanceof Uint32Array && array.length === 1) {
      array[0] = args.seed;
      return array;
    }
    return realGetRandomValues.call(this, array as never) as T;
  } as typeof Crypto.prototype.getRandomValues;

  const probe = {
    player: null as Float32Array | null,
    enemy: null as Float32Array | null,
    uploads: 0,
  };
  (window as unknown as { __p1Probe: typeof probe }).__p1Probe = probe;
  const proto = WebGL2RenderingContext.prototype;
  for (const name of ["bufferData", "bufferSubData"] as const) {
    const original = proto[name] as (...a: unknown[]) => void;
    (proto as unknown as Record<string, unknown>)[name] = function wrapped(
      this: WebGL2RenderingContext,
      ...a: unknown[]
    ): void {
      const data = a.find((value) => value instanceof Float32Array) as Float32Array | undefined;
      if (data !== undefined) {
        if (data.length === 16) {
          probe.player = Float32Array.from(data);
          probe.uploads += 1;
        } else if (data.length === args.enemyFloats) {
          probe.enemy = Float32Array.from(data);
          probe.uploads += 1;
        }
      }
      original.apply(this, a);
    };
  }
}

/** What the renderer was last told to draw, as world positions. */
async function readings(page: Page): Promise<Readings> {
  return page.evaluate(() => {
    const probe = (
      window as unknown as {
        __p1Probe: { player: Float32Array | null; enemy: Float32Array | null; uploads: number };
      }
    ).__p1Probe;
    const live = (m: Float32Array, base: number): boolean => m[base + 15] === 1;
    let player: { x: number; z: number } | null = null;
    if (probe.player !== null && live(probe.player, 0)) {
      player = { x: probe.player[12]!, z: probe.player[14]! };
    }
    const enemies: { x: number; z: number }[] = [];
    if (probe.enemy !== null) {
      for (let base = 0; base + 16 <= probe.enemy.length; base += 16) {
        if (live(probe.enemy, base))
          enemies.push({ x: probe.enemy[base + 12]!, z: probe.enemy[base + 14]! });
      }
    }
    return { player, enemies, uploads: probe.uploads };
  });
}

async function hud(page: Page): Promise<Hud> {
  const text = async (id: string): Promise<string> =>
    ((await page.getByTestId(id).textContent()) ?? "").replace(/\s+/g, " ").trim();
  return {
    hp: await text("hud-hp-text"),
    xp: await text("hud-xp-text"),
    // The element reads "Level 3": keep the number.
    level: (await text("hud-level")).replace(/\D+/g, ""),
    timer: await text("hud-timer"),
  };
}

const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.z - b.z);

/**
 * Whether some enemy in `after` is a moved copy of one in `before`: its nearest counterpart is
 * further than {@link MIN_STEP_M} and within {@link MAX_STEP_M}. Rows further than the upper
 * bound from every earlier enemy are spawns, not movement, and do not count.
 */
function someEnemyMoved(before: readonly Point[], after: readonly Point[]): boolean {
  for (const enemy of after) {
    let nearest = Number.POSITIVE_INFINITY;
    for (const earlier of before) nearest = Math.min(nearest, distance(enemy, earlier));
    if (nearest > MIN_STEP_M && nearest <= MAX_STEP_M) return true;
  }
  return false;
}

/** Hold each of W, D, S, A in turn so the player circles among the enemies, until `done`. */
async function playUntil(
  page: Page,
  done: () => Promise<boolean>,
  budgetMs: number,
  what: string,
): Promise<void> {
  const started = Date.now();
  const keys = ["KeyW", "KeyD", "KeyS", "KeyA"] as const;
  for (let leg = 0; Date.now() - started < budgetMs; leg += 1) {
    const key = keys[leg % keys.length]!;
    await page.keyboard.down(key);
    await page.waitForTimeout(LEG_MS);
    await page.keyboard.up(key);
    if (await done()) return;
  }
  throw new Error(`${what}: not observed within ${budgetMs} ms of play`);
}

async function open(page: Page): Promise<void> {
  await page.addInitScript(installProbes, { seed: PINNED_SEED, enemyFloats: ENEMY_BUFFER_FLOATS });
  await page.goto("/");
  await expect(page.getByTestId("hud")).toBeVisible();
  // Keys go to the focused game host (the input service listens there).
  await page.locator("[data-game-host]").focus();
  // The renderer has drawn: it uploaded the player's matrix at least once.
  await expect.poll(async () => (await readings(page)).player).not.toBeNull();
}

async function assertPng(path: string): Promise<void> {
  expect(statSync(path).size, `${path} must be non-empty`).toBeGreaterThan(0);
  const stats = decodePngStats(path, [13, 15, 23]);
  expect(stats.distinctColours, `${path} must not be a flat frame`).toBeGreaterThan(3);
}

test.describe("[P1] first playable, production build", () => {
  test("@P1 the game fills the window at two viewport sizes", async ({ page }) => {
    const diagnostics = collectErrors(page);
    await open(page);
    for (const size of [
      { width: 1280, height: 720 },
      { width: 800, height: 600 },
    ]) {
      await page.setViewportSize(size);
      // The canvas follows the window: its client size is the viewport, and the drawing buffer
      // is that size at the device pixel ratio (RESOLUTION_SCALE is 1).
      await expect
        .poll(async () =>
          page.evaluate(() => {
            const canvas = document.querySelector("canvas")!;
            return {
              client: [canvas.clientWidth, canvas.clientHeight],
              viewport: [window.innerWidth, window.innerHeight],
              buffer: [canvas.width, canvas.height],
              ratio: window.devicePixelRatio,
            };
          }),
        )
        .toMatchObject({ client: [size.width, size.height], viewport: [size.width, size.height] });
      const metrics = await page.evaluate(() => {
        const canvas = document.querySelector("canvas")!;
        const doc = document.documentElement;
        return {
          buffer: [canvas.width, canvas.height],
          ratio: window.devicePixelRatio,
          scroll: [doc.scrollWidth, doc.scrollHeight],
          bodyMargin: getComputedStyle(document.body).margin,
          canvasRect: canvas.getBoundingClientRect().toJSON() as { x: number; y: number },
        };
      });
      expect(metrics.buffer, "drawing buffer matches the window").toEqual([
        Math.round(size.width * metrics.ratio),
        Math.round(size.height * metrics.ratio),
      ]);
      expect(metrics.scroll, "no scrollbars: the page is exactly the viewport").toEqual([
        size.width,
        size.height,
      ]);
      expect(metrics.bodyMargin, "no margins").toBe("0px");
      expect([metrics.canvasRect.x, metrics.canvasRect.y], "canvas at the window origin").toEqual([
        0, 0,
      ]);
    }
    assertNoErrors(diagnostics);
  });

  // Needs `RenderSnapshot.player` to carry the player's real pose and the mesh-kind lanes to
  // be the shared ones: until both are merged the player draws at the origin and enemies draw
  // as the projectile kind, so neither reading below can see them move.
  test.fixme("@P1 holding movement keys moves the player and an enemy, and HP or XP changes", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const diagnostics = collectErrors(page);
    await open(page);
    mkdirSync(ARTIFACTS, { recursive: true });

    const start = (await readings(page)).player!;
    const hud0 = await hud(page);

    // The player moves under held input.
    await playUntil(
      page,
      async () => {
        const now = (await readings(page)).player;
        return now !== null && distance(now, start) > 1;
      },
      20_000,
      "the player moving",
    );

    // An enemy moves, and the player is still moving while it does.
    let enemyMoved = false;
    await playUntil(
      page,
      async () => {
        const before = (await readings(page)).enemies;
        await page.waitForTimeout(SAMPLE_GAP_MS);
        const after = (await readings(page)).enemies;
        enemyMoved = someEnemyMoved(before, after);
        return enemyMoved;
      },
      60_000,
      "an enemy moving",
    );
    expect(enemyMoved).toBe(true);

    // HP or XP changes (R-9.7 XP from kills; R-7.1 damage from contact).
    await playUntil(
      page,
      async () => {
        const now = await hud(page);
        return now.hp !== hud0.hp || now.xp !== hud0.xp || now.level !== hud0.level;
      },
      120_000,
      "HP or XP changing",
    );
    const hud1 = await hud(page);
    expect(
      hud1.hp !== hud0.hp || hud1.xp !== hud0.xp || hud1.level !== hud0.level,
      `HUD ${JSON.stringify(hud0)} -> ${JSON.stringify(hud1)}`,
    ).toBe(true);
    expect(hud1.timer, "the run timer advanced (R-1.15)").not.toBe(hud0.timer);

    const hudShot = resolve(ARTIFACTS, "P1-hud.png");
    await page.screenshot({ path: hudShot });
    await assertPng(hudShot);
    assertNoErrors(diagnostics);
  });

  // Reads enemies from the enemy matrix buffer, so it waits on the same mesh-kind fix.
  test.fixme("@P1 control: a paused run shows no movement and no HUD change", async ({ page }) => {
    test.setTimeout(120_000);
    await open(page);

    // Let the run get going so there is something to freeze.
    await page.keyboard.down("KeyW");
    await expect
      .poll(async () => (await readings(page)).enemies.length, { timeout: 30_000 })
      .toBeGreaterThan(0);

    // The page reports it is hidden: R-14.5 pauses a live run.
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect(page.getByTestId("pause-notice")).toBeVisible();
    await page.waitForTimeout(500);

    const frozenHud = await hud(page);
    const frozenA = await readings(page);
    await page.waitForTimeout(1_000);
    const frozenB = await readings(page);
    expect(frozenB.player, "the player is where it was").toEqual(frozenA.player);
    expect(someEnemyMoved(frozenA.enemies, frozenB.enemies), "no enemy moves while paused").toBe(
      false,
    );
    expect(await hud(page), "the HUD is frozen while paused").toEqual(frozenHud);

    // Resume is a real control and the run moves again afterwards.
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.getByTestId("pause-resume").click();
    await expect(page.getByTestId("pause-notice")).toHaveCount(0);
    await expect
      .poll(async () => (await hud(page)).timer, { timeout: 10_000 })
      .not.toBe(frozenHud.timer);
    await page.keyboard.up("KeyW");
  });

  // Needs the sim to publish the offered candidates: a level opens the overlay mid-run and,
  // with no cards, the run would wait in LEVEL_UP for good.
  test.fixme("@P1 dying shows the results screen and Retry starts a new run", async ({ page }) => {
    test.setTimeout(420_000);
    const diagnostics = collectErrors(page);
    await open(page);
    mkdirSync(ARTIFACTS, { recursive: true });

    // Stand still: the enemies reach the player and the run ends (R-7.8). Each level-up is
    // answered with Skip so that a level never holds the run frozen.
    const results = page.getByTestId("results-screen");
    const skip = page.getByTestId("level-up-skip");
    const started = Date.now();
    while (!(await results.isVisible())) {
      if (Date.now() - started > 360_000) throw new Error("the player did not die within 360 s");
      if (await skip.isVisible()) await skip.click();
      await page.waitForTimeout(250);
    }
    await expect(page.getByTestId("results-headline")).not.toHaveText("");
    await expect(page.getByTestId("results-restart")).toBeVisible();
    const resultsShot = resolve(ARTIFACTS, "P1-results.png");
    await page.screenshot({ path: resultsShot });
    await assertPng(resultsShot);

    // Retry disposes the old run and builds a new one: one canvas, full health, a fresh timer.
    await page.getByTestId("results-restart").click();
    await expect(results).toHaveCount(0);
    await expect(page.locator("canvas")).toHaveCount(1);
    await expect.poll(async () => (await hud(page)).hp).toBe("100 / 100");
    await expect.poll(async () => (await hud(page)).timer, { timeout: 10_000 }).toMatch(/00:0\d$/);
    assertNoErrors(diagnostics);
  });

  // Needs the sim to publish the offered candidates (`UiProjection.choice.candidates`); until
  // that fix lands the overlay has no cards to pick.
  test.fixme("@P1 picks a level-up option and captures the HUD and the overlay", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const diagnostics = collectErrors(page);
    await open(page);
    mkdirSync(ARTIFACTS, { recursive: true });

    const levelBefore = (await hud(page)).level;
    const overlay = page.getByTestId("level-up-overlay");
    await playUntil(page, async () => await overlay.isVisible(), 180_000, "a level-up offer");

    const overlayShot = resolve(ARTIFACTS, "P1-level-up.png");
    await page.screenshot({ path: overlayShot });
    await assertPng(overlayShot);

    await page.getByTestId("level-up-card-0").click();
    await expect(overlay).toHaveCount(0);
    await expect
      .poll(async () => Number((await hud(page)).level))
      .toBeGreaterThan(Number(levelBefore));
    assertNoErrors(diagnostics);
  });
});
