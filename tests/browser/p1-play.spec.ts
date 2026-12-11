import { test, expect, type Page } from "@playwright/test";
import { mkdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";
import { beginRun } from "./p2-flow";
import { decodePngStats } from "./png-decode";
import { calibrateAxes, fleeUntil } from "./p15-bot";
import { installProbe } from "./p15-probe";
import { throttleCpu } from "./support/cpu-throttle";
import { runSeconds } from "./support/run-clock";
import { ARENA_HALF_EXTENT_M, ENEMY_INSTANCE_CAPACITY } from "@/render/scene";
import {
  MIN_MOVERS,
  enemyCount,
  moversWithinOneKind,
  type Point,
  type Readings,
} from "./p1-movement";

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
 *   renderer keeps one instanced mesh, and so one matrix buffer, per kind. An init script wraps
 *   `bindBuffer`, `bufferData` and `bufferSubData` and keeps the latest upload of each buffer,
 *   keyed by the `WebGLBuffer` it went to: the player's (one instance) and each enemy kind's
 *   (`ENEMY_INSTANCE_CAPACITY` instances; the three enemy kinds have equal capacity, so the
 *   buffer, not its length, tells them apart). A live instance's matrix ends in a 1 (its `w`),
 *   a released slot is all zeros, and the translation is in elements 12..14. These are the
 *   positions the renderer was told to draw, so a player or an enemy that does not move in the
 *   sim cannot move here. Enemy movement is judged inside one buffer (`./p1-movement`).
 * - **The seed** is pinned by replacing the page's `crypto.getRandomValues`, the app's
 *   session RNG (R-1.2), so a run is the same run each time the gate runs. The app is not
 *   told; only its entropy source is.
 *
 * **Vacuity controls (`14` §15.4).** The gate's movement and liveness readers are checked
 * against a frozen run: the page reports `visibilitychange → hidden`, which pauses the run
 * (R-14.5), and every reader must then report *no* movement and an unchanged HUD, while the
 * renderer's upload counter keeps advancing (a paused run still draws). The same test first
 * shows the reader reporting movement while the run is live, so "none" is not an unread buffer.
 *
 * The grep tag `@P1` selects this file. Artifacts are written to `artifacts/browser/`.
 */

const ARTIFACTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/browser");

/** The run seed the page's entropy source returns. */
const PINNED_SEED = 0xc1a5_51c0;

/** One enemy matrix buffer holds this many floats. */
const ENEMY_BUFFER_FLOATS = ENEMY_INSTANCE_CAPACITY * 16;

/** Wall time one held direction lasts in the movement pattern, ms. */
/** First draw on a 2-vCPU software-GL runner: shader compiles can outrun Playwright's 5 s poll default. */
const FIRST_DRAW_MS = 60_000;
const LEG_MS = 900;

/** A frame's worth of real time the sampler waits between two enemy reads, ms. */
const SAMPLE_GAP_MS = 250;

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
    /** The latest upload of each enemy-sized matrix buffer, by buffer identity. */
    enemyBuffers: [] as Array<{ id: number; data: Float32Array }>,
    uploads: 0,
  };
  (window as unknown as { __p1Probe: typeof probe }).__p1Probe = probe;
  const proto = WebGL2RenderingContext.prototype;

  const ARRAY_BUFFER = 0x8892;
  const ids = new WeakMap<object, number>();
  let bound: object | null = null;
  const realBind = proto.bindBuffer as (target: number, buffer: WebGLBuffer | null) => void;
  proto.bindBuffer = function wrappedBind(
    this: WebGL2RenderingContext,
    target: number,
    buffer: WebGLBuffer | null,
  ): void {
    if (target === ARRAY_BUFFER) bound = buffer;
    realBind.call(this, target, buffer);
  } as typeof proto.bindBuffer;

  for (const name of ["bufferData", "bufferSubData"] as const) {
    const original = proto[name] as (...a: unknown[]) => void;
    (proto as unknown as Record<string, unknown>)[name] = function wrapped(
      this: WebGL2RenderingContext,
      ...a: unknown[]
    ): void {
      const data = a.find((value) => value instanceof Float32Array) as Float32Array | undefined;
      if (data !== undefined && a[0] === ARRAY_BUFFER) {
        if (data.length === 16) {
          probe.player = Float32Array.from(data);
          probe.uploads += 1;
        } else if (data.length === args.enemyFloats && bound !== null) {
          const known0 = ids.get(bound);
          const id: number = known0 ?? probe.enemyBuffers.length;
          if (known0 === undefined) ids.set(bound, id);
          const copy = Float32Array.from(data);
          const known = probe.enemyBuffers.find((entry) => entry.id === id);
          if (known === undefined) probe.enemyBuffers.push({ id, data: copy });
          else known.data = copy;
          probe.uploads += 1;
        }
      }
      original.apply(this, a);
    };
  }
}

/** What the renderer was last told to draw, as world positions, one list per enemy buffer. */
async function readings(page: Page): Promise<Readings> {
  return page.evaluate(() => {
    const probe = (
      window as unknown as {
        __p1Probe: {
          player: Float32Array | null;
          enemyBuffers: Array<{ id: number; data: Float32Array }>;
          uploads: number;
        };
      }
    ).__p1Probe;
    const live = (m: Float32Array, base: number): boolean => m[base + 15] === 1;
    let player: { x: number; z: number } | null = null;
    if (probe.player !== null && live(probe.player, 0)) {
      player = { x: probe.player[12]!, z: probe.player[14]! };
    }
    const enemyBuffers: Array<{ id: number; points: { x: number; z: number }[] }> = [];
    for (const entry of probe.enemyBuffers) {
      const points: { x: number; z: number }[] = [];
      for (let base = 0; base + 16 <= entry.data.length; base += 16) {
        if (live(entry.data, base))
          points.push({ x: entry.data[base + 12]!, z: entry.data[base + 14]! });
      }
      enemyBuffers.push({ id: entry.id, points });
    }
    return { player, enemyBuffers, uploads: probe.uploads };
  });
}

async function hud(page: Page): Promise<Hud> {
  const text = async (id: string): Promise<string> =>
    ((await page.getByTestId(id).textContent()) ?? "").replace(/\s+/g, " ").trim();
  return {
    hp: await text("hud-hp-text"),
    xp: await text("hud-xp-text"),
    // The element reads "Lv. 3": keep the number.
    level: (await text("hud-level")).replace(/\D+/g, ""),
    timer: await text("hud-timer"),
  };
}

const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.z - b.z);

/**
 * Two reads {@link SAMPLE_GAP_MS} apart: did at least {@link MIN_MOVERS} enemies of one kind
 * move between them (see `./p1-movement`)? Spawns do not count.
 */
async function enemiesMoved(page: Page): Promise<boolean> {
  const before = await readings(page);
  await page.waitForTimeout(SAMPLE_GAP_MS);
  const after = await readings(page);
  return moversWithinOneKind(before, after) >= MIN_MOVERS;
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
  await beginRun(page);
  // The host holds focus for the pointer-lock gesture; gameplay keys are read at the
  // document whatever is focused (`08` §10.7).
  await page.locator("[data-game-host]").focus();
  // The renderer has drawn: it uploaded the player's matrix at least once.
  await expect
    .poll(async () => (await readings(page)).player, { timeout: FIRST_DRAW_MS })
    .not.toBeNull();
}

/**
 * Stand still: the enemies reach the player and the run ends (R-7.8). Each level-up is
 * answered with Skip so that a level never holds the run frozen.
 */
async function standStillUntilResults(page: Page): Promise<void> {
  const results = page.getByTestId("results-screen");
  const skip = page.getByTestId("level-up-skip");
  const started = Date.now();
  while (!(await results.isVisible())) {
    if (Date.now() - started > 360_000) throw new Error("the player did not die within 360 s");
    if (await skip.isVisible()) await skip.click();
    await page.waitForTimeout(250);
  }
}

async function assertPng(path: string): Promise<void> {
  expect(statSync(path).size, `${path} must be non-empty`).toBeGreaterThan(0);
  const stats = decodePngStats(path, [13, 15, 23]);
  expect(stats.distinctColours, `${path} must not be a flat frame`).toBeGreaterThan(3);
}

test.describe("[P1] first playable, production build", () => {
  test("@P1 the game fills the window at two viewport sizes", async ({ page }) => {
    // `beginRun` bounds Boot→Camp and Camp→HUD at 60 s each (`./p2-flow`); on software GL that
    // path alone can pass the 30 s default budget.
    test.setTimeout(150_000);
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
      // The client size follows at once (layout), the drawing buffer at the next rendering
      // opportunity: the renderer resizes from a ResizeObserver, whose observations are
      // broadcast after the animation frame callbacks and before the frame is painted (HTML
      // "update the rendering"). The second animation frame callback therefore runs after the
      // first frame painted at the new size, which must already have the matching buffer.
      const metrics = await page.evaluate(async () => {
        for (let i = 0; i < 2; i += 1) await new Promise((r) => requestAnimationFrame(r));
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

  test("@P1 holding movement keys moves the player and an enemy, and HP or XP changes", async ({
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
    await playUntil(page, () => enemiesMoved(page), 60_000, "enemies of one kind moving");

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

  test("@P1 control: a paused run shows no movement and no HUD change", async ({ page }) => {
    test.setTimeout(240_000);
    await throttleCpu(page);
    await open(page);
    const uploads = async (): Promise<number> => (await readings(page)).uploads;

    // Let the run get going so there is something to freeze.
    await page.keyboard.down("KeyW");
    await expect
      .poll(async () => enemyCount(await readings(page)), { timeout: 30_000 })
      .toBeGreaterThan(0);

    // Positive control: while the run is live the same reader reports movement, so the
    // "no movement" below is a reading of a frozen run, not of an empty or unread buffer.
    await expect.poll(() => enemiesMoved(page), { timeout: 60_000 }).toBe(true);
    // Frames are waited for, never assumed from elapsed time: a slow host can draw fewer than
    // one in any fixed wait.
    const liveUploads = await uploads();
    await expect
      .poll(uploads, { timeout: 30_000, message: "while live, the renderer uploads every frame" })
      .toBeGreaterThan(liveUploads);

    // The page reports it is hidden: R-14.5 pauses a live run.
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect(page.getByTestId("pause-menu")).toBeVisible({ timeout: 30_000 });
    // Let the frame that was in flight land before the reference reading: two more uploads.
    const pausedUploads = await uploads();
    await expect.poll(uploads, { timeout: 30_000 }).toBeGreaterThan(pausedUploads + 1);
    await page.waitForTimeout(500);

    const frozenHud = await hud(page);
    const frozenSeconds = await runSeconds(page);
    expect(frozenSeconds, "the HUD shows the run timer while paused").toBeGreaterThanOrEqual(0);
    const frozenA = await readings(page);
    await page.waitForTimeout(1_000);
    // The second reading is taken only after the paused run has drawn again, so "nothing
    // moved" compares two drawn frames however slowly they arrive.
    await expect
      .poll(uploads, { timeout: 30_000, message: "a paused run still draws every frame" })
      .toBeGreaterThan(frozenA.uploads);
    const frozenB = await readings(page);
    expect(frozenA.player, "the player is drawn while paused").not.toBeNull();
    expect(enemyCount(frozenA), "enemies are still on screen while paused").toBeGreaterThan(0);
    expect(frozenB.player, "the player is where it was").toEqual(frozenA.player);
    expect(moversWithinOneKind(frozenA, frozenB), "no enemy moves while paused").toBe(0);
    expect(await hud(page), "the HUD is frozen while paused").toEqual(frozenHud);
    // The agreed behaviour (`run-driver` frame loop): the sim stops, the renderer keeps drawing.
    expect(frozenB.uploads, "a paused run still draws every frame").toBeGreaterThan(
      frozenA.uploads,
    );

    // Resume is a real control and the run moves again afterwards.
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await page.getByTestId("pause-resume").click();
    await expect(page.getByTestId("pause-menu")).toHaveCount(0, { timeout: 30_000 });
    // The sim is ticking again when the held key moves the drawn player off its frozen place:
    // that shows within a tick or two, on any host.
    await expect
      .poll(async () => (await readings(page)).player, {
        timeout: 30_000,
        message: "after Resume the held key moves the player again",
      })
      .not.toEqual(frozenB.player);
    // The timer shows whole seconds of the run, so it may need a full run second to change, and
    // a frame runs at most `MAX_SUB_STEPS` ticks (`R-14.2`): on a slow host that is many
    // seconds of wall time. The run is already known to tick, so this wait only has to outlast
    // a slow second; a timer that stays frozen, or a HUD that is gone, still fails. The timer
    // is read in one page-side read that never waits (`./support/run-clock`): a live run on a
    // slow host leaves the page too little idle time for four waiting reads inside one poll.
    await expect
      .poll(() => runSeconds(page), {
        timeout: 60_000,
        message: "after Resume the run timer advances",
      })
      .toBeGreaterThan(frozenSeconds);
    await page.keyboard.up("KeyW");
  });

  test("@P1 a blurred game host still drives the run — keys are read at the document (08 §10.7)", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await open(page);
    // Focus leaves the focusable host the way a real blur moves it: back to the document.
    await page.locator("[data-game-host]").blur();
    expect(await page.evaluate(() => document.activeElement?.tagName), "focus left the host").toBe(
      "BODY",
    );
    const start = (await readings(page)).player!;
    expect(start, "the player is drawn").not.toBeNull();
    await page.keyboard.down("KeyW");
    await page.waitForTimeout(LEG_MS * 2);
    await page.keyboard.up("KeyW");
    expect(
      distance(start, (await readings(page)).player!),
      "a held key moves the player with focus back on the document",
    ).toBeGreaterThan(0.5);
  });

  test("@P1 a window blur clears held keys; with no lock held it does not pause (08 §10.7)", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await open(page);
    const hud0 = await hud(page);
    const start = (await readings(page)).player!;
    expect(start, "the player is drawn").not.toBeNull();
    await page.keyboard.down("KeyW");
    await expect
      .poll(async () => distance(start, (await readings(page)).player!), { timeout: 10_000 })
      .toBeGreaterThan(0.5);

    // Whole-window focus loss while the key is held: the key state clears, the run stays live.
    await page.evaluate(() => window.dispatchEvent(new Event("blur")));
    await page.waitForTimeout(1_000);
    const stopped = (await readings(page)).player!;
    await page.waitForTimeout(1_000);
    expect(
      distance(stopped, (await readings(page)).player!),
      "the cleared key leaves no phantom drift",
    ).toBeLessThan(0.05);

    // No pause was requested: the menu never opens, and the live run keeps moving enemies
    // and counting the timer (the hidden-tab pause is `R-14.5`'s own, not a blur handler).
    await expect(page.getByTestId("pause-menu")).toHaveCount(0);
    expect(await enemiesMoved(page), "the run is still live after the blur").toBe(true);
    expect((await hud(page)).timer, "the run timer advanced").not.toBe(hud0.timer);

    // A fresh press moves again: the clear zeroed the state, it did not break the input path.
    await page.keyboard.up("KeyW");
    const idle = (await readings(page)).player!;
    await page.keyboard.down("KeyW");
    await page.waitForTimeout(LEG_MS * 2);
    await page.keyboard.up("KeyW");
    expect(
      distance(idle, (await readings(page)).player!),
      "a fresh press after the clear moves again",
    ).toBeGreaterThan(0.5);
  });

  test("@P1 dying shows the results screen and Retry starts a new run", async ({ page }) => {
    test.setTimeout(420_000);
    const diagnostics = collectErrors(page);
    await open(page);
    mkdirSync(ARTIFACTS, { recursive: true });

    await standStillUntilResults(page);
    await expect(page.getByTestId("results-headline")).not.toHaveText("");
    await expect(page.getByTestId("results-restart")).toBeVisible();
    // The kills row is the sim's real tally: digits, never the "not measured" mark (`08` §8.3).
    await expect(page.getByTestId("results-kills").locator("dd")).toHaveText(/^\d+$/);
    const resultsShot = resolve(ARTIFACTS, "P1-results.png");
    await page.screenshot({ path: resultsShot });
    await assertPng(resultsShot);

    // Retry disposes the old run and builds a new one: one canvas, full health, a fresh timer.
    await page.getByTestId("results-restart").click();
    await expect(page.getByTestId("results-screen")).toHaveCount(0);
    await expect(page.locator("canvas")).toHaveCount(1);
    // Full health is current = max; the max is the class's (`R-20.2`), so it is not a constant.
    // Building the new run takes several seconds on a slow software-rendering runner (the GB10), so
    // the health wait is longer than the 5 s default; the timer check below still bounds the age.
    await expect
      .poll(async () => (await hud(page)).hp, { timeout: 30_000 })
      .toMatch(/^(\d+) \/ \1$/);
    await expect.poll(async () => (await hud(page)).timer, { timeout: 10_000 }).toMatch(/00:0\d$/);
    assertNoErrors(diagnostics);
  });

  test("@P1 a Retry whose renderer cannot be built names the failure and returns to the live menu (08 §2.3, §8.5; 11 §8.3)", async ({
    page,
  }) => {
    test.setTimeout(420_000);
    const diagnostics = collectErrors(page);
    await open(page);

    await standStillUntilResults(page);

    // From here the browser refuses every WebGL context, as a lost GPU would.
    await page.evaluate(() => {
      const real = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function getContext(
        this: HTMLCanvasElement,
        type: string,
        ...rest: unknown[]
      ) {
        if (type === "webgl2" || type === "webgl" || type === "experimental-webgl") return null;
        return (real as (...a: unknown[]) => unknown).call(this, type, ...rest);
      } as typeof HTMLCanvasElement.prototype.getContext;
    });
    await page.getByTestId("results-restart").click();

    // The shell names the failed build in its one-line notice strip: a dismissible line,
    // not a modal (`08` §2.3, §8.5; 11 §8.3).
    const failure = page.getByTestId("app-notice").filter({ hasText: /could not start/i });
    await expect(failure).toBeVisible();
    await expect(failure.getByRole("button", { name: "Dismiss" })).toBeVisible();
    // The player is back on Camp with its exits working while the line is still up.
    await expect(page.getByTestId("camp")).toBeVisible();
    await expect(page.getByTestId("begin-run")).toBeEnabled();
    // The dead run is gone: no results screen, HUD, canvas or game host is left behind.
    for (const id of ["results-screen", "hud", "run-ui"]) {
      await expect(page.getByTestId(id), id).toHaveCount(0);
    }
    await expect(page.locator("canvas")).toHaveCount(0);
    await expect(page.locator("[data-game-host]")).toHaveCount(0);
    // The failure is logged, not thrown into the click handler.
    expect(diagnostics.errors.filter((e) => e.startsWith("pageerror:"))).toEqual([]);
    expect(diagnostics.errors.some((e) => e.startsWith("console.error:"))).toBe(true);
    // Dismissing removes the line for good: `08` §7.5's class is a line the player clears,
    // not a banner that stays welded to the menu.
    await failure.getByRole("button", { name: "Dismiss" }).click();
    await expect(page.getByTestId("app-notice")).toHaveCount(0);
  });

  test("@P1 picks an offered upgrade: the offer clears, the run resumes, nothing else is applied", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const diagnostics = collectErrors(page);
    // The in-page steer loop reads the shared probe; the two WebGL wrappers chain, so
    // `__p1Probe` keeps seeing every upload and the seed pin stays `PINNED_SEED`.
    await page.addInitScript(installProbe, {
      seed: PINNED_SEED,
      matrixFloats: [16, ENEMY_BUFFER_FLOATS],
      positionFloats: [16, ENEMY_BUFFER_FLOATS],
    });
    await open(page);
    mkdirSync(ARTIFACTS, { recursive: true });

    // The player has to be played to the first offer. Standing still ends the run in seconds
    // (the opening burst reaches the player before any XP is earned, so no level-up ever
    // opens), and the round loop adds a round-end choice that opens at the round clear. So
    // the run is steered away from the demons (`./p15-bot`) until whichever offer comes
    // first; both are the same overlay (`08` §7.8) and the pick is the same.
    const overlay = page.getByTestId("level-up-overlay");
    const cards = page.locator("[data-testid^='level-up-card-']");
    const read = async () => {
      const r = await readings(page);
      return { player: r.player, enemies: r.enemyBuffers.flatMap((b) => b.points) };
    };
    const axes = await calibrateAxes(page, read);
    await fleeUntil(page, {
      axes,
      probe: { enemies: ENEMY_BUFFER_FLOATS },
      done: async () => (await overlay.count()) > 0,
      budgetMs: 200_000,
      what: "the first offer opening",
      halfExtentM: ARENA_HALF_EXTENT_M,
      skipOverlays: false,
      watchHp: true,
    });
    await expect(overlay).toBeVisible();

    // The level rises *before* the overlay opens, so the level to compare against is the one
    // shown now, with the offer open (not the level at the start of the run).
    const atOffer = await hud(page);
    const offered = await cards.count();
    expect(offered, "the offer lists candidates").toBeGreaterThan(0);

    // Control: while the offer is open the run is frozen. Without this, "the timer advances
    // after the pick" would also hold for a pick that did nothing.
    await page.waitForTimeout(1_500);
    expect((await hud(page)).timer, "the run is frozen while the offer is open").toBe(
      atOffer.timer,
    );
    expect(await overlay.isVisible(), "the offer does not close by itself").toBe(true);

    const overlayShot = resolve(ARTIFACTS, "P1-level-up.png");
    await page.screenshot({ path: overlayShot });
    await assertPng(overlayShot);

    // An Attribute card is the pick: a new-ability card can name an ability whose delivery kind
    // this build cannot fire yet, which stops the run rather than testing the pick.
    const attribute = page.locator('.hz-card[data-kind="Attribute"]');
    await expect(attribute.first(), "the offer holds an Attribute card").toBeVisible();
    await attribute.first().click();

    // Effect 1: the offer is cleared, and stays cleared (a stale offer would reopen).
    await expect(overlay).toHaveCount(0);
    // Effect 2: the run resumes: the timer moves past the frozen value.
    await expect
      .poll(async () => (await hud(page)).timer, { timeout: 10_000 })
      .not.toBe(atOffer.timer);
    await page.waitForTimeout(1_000);
    expect(await overlay.count(), "the same offer does not reopen").toBe(0);
    // Effect 3: the pick does not level the player again or reset it.
    const after = await hud(page);
    expect(Number(after.level)).toBeGreaterThanOrEqual(Number(atOffer.level));
    // The card's own effect (an attribute) has no surface in the P1 HUD, which shows health,
    // XP, level and time. That it reaches the sim is asserted headlessly by
    // `tests/unit/app/run-driver.test.ts`.
    assertNoErrors(diagnostics);
  });
});
