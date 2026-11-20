import { test, expect, type Page, type Route } from "@playwright/test";
import {
  ARENA_HALF_EXTENT_M,
  ENEMY_INSTANCE_CAPACITY,
  PLAYER_INSTANCE_CAPACITY,
  POOL_ORB_CAPACITY,
  PROJECTILE_INSTANCE_CAPACITY,
} from "@/render/scene";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";
import {
  calibrateAxes,
  captureCrossCheck,
  fleeUntil,
  frameCapture,
  type FrameCapture,
  type KeyAxes,
} from "./p15-bot";
import { installProbe, readPositions } from "./p15-probe";
import { beginRun } from "./p2-flow";

/**
 * `@CaptureCrossCheck` — the bot's page-side capture (`15` §11.5) against the renderer's own
 * count. The P1.5 gate frames its pictures by the demons the bot reads from the probe's buffers
 * ({@link captureCrossCheck}); the renderer counts the demons it drew at their own size
 * (`stats.enemiesDrawn`, `23` §8, `09` §11.9) and the dev admin publishes it. The admin is
 * dev-only (`D-11`), so this check runs on the dev server, not in the production gate. Demons
 * come from the admin's spawn command, so no long drive is needed. One lane's model is held
 * unloaded while the first capture is taken: that lane's rows are drawn at zero size, and the
 * bot must leave them out of its count exactly as the renderer does.
 */

const ENEMY_FLOATS = ENEMY_INSTANCE_CAPACITY * 16;
const MATRIX_FLOATS = [
  PLAYER_INSTANCE_CAPACITY * 16,
  ENEMY_FLOATS,
  PROJECTILE_INSTANCE_CAPACITY * 16,
  POOL_ORB_CAPACITY * 16,
];

/** The lane whose model is held unloaded for the first capture, by its model file. */
const HELD_MODEL = "basic_crawler";

/** Demons the capture waits to frame; the spawn puts more than this in view. */
const CAPTURE_AT_FRAMED = 3;

/** Wall ms a capture drive may take; the spawned demons stand around the player at once. */
const CAPTURE_WAIT_MS = 60_000;

type Admin = {
  actions: { spawn(archetypeId: string, count: number, distanceM: number): void };
};

async function spawn(page: Page, archetypeId: string, count: number): Promise<void> {
  await page.evaluate(
    ([id, n]) =>
      (window as unknown as { __hordenAdmin: Admin }).__hordenAdmin.actions.spawn(id, n, 8),
    [archetypeId, count] as const,
  );
}

/** Drive until the page-side capture fires, and return it. */
async function capture(page: Page, axes: KeyAxes, what: string): Promise<FrameCapture> {
  await fleeUntil(page, {
    axes,
    probe: { enemies: ENEMY_FLOATS },
    done: async () => (await frameCapture(page, false))?.framed != null,
    budgetMs: CAPTURE_WAIT_MS,
    what,
    halfExtentM: ARENA_HALF_EXTENT_M,
    skipOverlays: "any",
    captureAtFramed: CAPTURE_AT_FRAMED,
  });
  const held = await frameCapture(page, false);
  if (held === null) throw new Error(`${what}: the drive ended without a capture`);
  return held;
}

/** Live demon rows drawn at zero size in the newest demon buffers the probe holds. */
function zeroSizeRows(page: Page): Promise<number> {
  return page.evaluate((floats) => {
    const s = (
      window as unknown as {
        __p15Probe: { buffers: Array<{ floats: number; data: Float32Array | null; raf: number }> };
      }
    ).__p15Probe;
    let newest = -1;
    for (const b of s.buffers) if (b.data !== null && b.raf > newest) newest = b.raf;
    let zero = 0;
    for (const b of s.buffers) {
      const d = b.data;
      if (d === null || b.floats !== floats || b.raf !== newest) continue;
      for (let i = 0; i + 16 <= d.length; i += 16) {
        if (d[i + 15] === 1 && d[i] === 0 && d[i + 1] === 0 && d[i + 2] === 0) zero += 1;
      }
    }
    return zero;
  }, ENEMY_FLOATS);
}

test("@CaptureCrossCheck the bot's drawn count is the renderer's, with a model loading and with every model loaded", async ({
  page,
}) => {
  test.setTimeout(240_000);
  const diagnostics = collectErrors(page);
  const held: Route[] = [];
  await page.route(`**/assets/models/enemies/${HELD_MODEL}.glb`, (route) => {
    held.push(route);
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.addInitScript(installProbe, {
    seed: 0xc1a5_51c0,
    matrixFloats: MATRIX_FLOATS,
    positionFloats: [16, ENEMY_FLOATS],
  });
  await page.goto("/");
  await beginRun(page);
  await page.waitForFunction(
    () => (window as unknown as { __hordenAdmin?: unknown }).__hordenAdmin !== undefined,
  );
  await page.locator("[data-game-host]").focus();
  const axes = await calibrateAxes(page, () => readPositions(page, ENEMY_FLOATS));

  // A lane still loading: its demons stand among the others at zero size.
  await spawn(page, HELD_MODEL, 12);
  await spawn(page, "fast_skitter", 12);
  const loading = await capture(page, axes, "a capture with a model loading");
  expect(held.length, `the ${HELD_MODEL} model was requested and held`).toBeGreaterThan(0);
  expect(await zeroSizeRows(page), "the held lane's demons are drawn at zero size").toBeGreaterThan(
    0,
  );
  console.log(
    `loading: framed ${loading.framed}, bot drawn ${loading.drawn}, renderer drawn ${loading.rendererDrawn}`,
  );
  expect(captureCrossCheck(loading), "the capture with a model loading").toBeNull();

  // Every model loaded: release the held one and capture again.
  for (const route of held) await route.continue();
  await expect.poll(() => zeroSizeRows(page), { timeout: 30_000 }).toBe(0);
  await spawn(page, HELD_MODEL, 12);
  const loaded = await capture(page, axes, "a capture with every model loaded");
  console.log(
    `loaded: framed ${loaded.framed}, bot drawn ${loaded.drawn}, renderer drawn ${loaded.rendererDrawn}`,
  );
  expect(captureCrossCheck(loaded), "the capture with every model loaded").toBeNull();
  assertNoErrors(diagnostics);
});
