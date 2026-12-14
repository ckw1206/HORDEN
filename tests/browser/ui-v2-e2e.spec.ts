import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ARENA_HALF_EXTENT_M,
  ENEMY_INSTANCE_CAPACITY,
  PLAYER_INSTANCE_CAPACITY,
  POOL_ORB_CAPACITY,
  PROJECTILE_INSTANCE_CAPACITY,
} from "@/render/scene";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";
import { calibrateAxes, fleeUntil } from "./p15-bot";
import { installProbe, readPositions } from "./p15-probe";

/**
 * `@UIv2-e2e` — the whole UI v2 path by keyboard alone (UI v2 §5.0–§5.7, §6): Start → Camp →
 * every hub tab (`E`) → Camp (`Esc`) → Begin run (`Enter`) → HUD → Level-up (`1`) → Pause → Exit
 * run and its confirm (`Tab`, `Enter`) → Results (any key, then `Esc`) → Camp. Moving the
 * creature to earn the level is the P1.5 bot's key presses. Pause is the one step that is not a key:
 * in play Esc pauses by releasing the pointer lock, which headless Chromium cannot do from a key
 * press, so the page-hidden pause stands in. One capture per step goes to
 * `artifacts/ui-v2/e2e/`.
 */

const ARTIFACTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/ui-v2/e2e");
const PINNED_SEED = 0xc1a5_51c0;
const ENEMY_FLOATS = ENEMY_INSTANCE_CAPACITY * 16;
const MATRIX_FLOATS = [
  PLAYER_INSTANCE_CAPACITY * 16,
  ENEMY_FLOATS,
  PROJECTILE_INSTANCE_CAPACITY * 16,
  POOL_ORB_CAPACITY * 16,
];

let step = 0;
async function shot(page: Page, name: string): Promise<void> {
  // A window opens with a short rise (UI v2 §7); capture the settled frame, not its first step.
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (a) =>
          a.playState !== "running" ||
          a.effect === null ||
          !Number.isFinite(a.effect.getTiming().iterations ?? 1),
      ),
  );
  step += 1;
  await page.screenshot({
    path: resolve(ARTIFACTS, `${String(step).padStart(2, "0")}-${name}.png`),
  });
}

const focusedTestId = (page: Page): Promise<string | null> =>
  page.evaluate(() => document.activeElement?.getAttribute("data-testid") ?? null);

/** Press Tab until the control with `testId` holds focus. */
async function tabTo(page: Page, testId: string): Promise<void> {
  for (let i = 0; i < 30; i++) {
    if ((await focusedTestId(page)) === testId) return;
    await page.keyboard.press("Tab");
  }
  throw new Error(`Tab never reached ${testId}`);
}

test("@UIv2-e2e Start to Results and back to Camp by keyboard alone", async ({ page }) => {
  test.setTimeout(300_000);
  step = 0;
  mkdirSync(ARTIFACTS, { recursive: true });
  await page.setViewportSize({ width: 1280, height: 720 });
  const diagnostics = collectErrors(page);
  await page.addInitScript(installProbe, {
    seed: PINNED_SEED,
    matrixFloats: MATRIX_FLOATS,
    positionFloats: [16, ENEMY_FLOATS],
  });
  await page.goto("/");

  // Start → Camp.
  await expect(page.getByTestId("start-play")).toBeFocused();
  await shot(page, "start");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("camp")).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("begin-run")).toBeFocused();
  await shot(page, "camp");

  // Every tab with E, then Esc back to Camp.
  for (const [tab, root] of [
    ["collection", "creature-collection"],
    ["armory", "armory"],
    ["tree", "skill-tree"],
    ["statistics", "statistics-screen"],
    ["history", "history-screen"],
    ["settings", "settings-screen"],
  ] as const) {
    await page.keyboard.press("e");
    await expect(page.getByTestId(`tab-${tab}`)).toHaveAttribute("aria-current", "page");
    await expect(page.getByTestId(root)).toBeVisible();
    await shot(page, tab);
  }
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("camp")).toBeVisible();
  await expect(page.getByTestId("begin-run")).toBeFocused();

  // Begin run → HUD.
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("hud")).toBeVisible({ timeout: 60_000 });
  await page.locator("[data-game-host]").focus();
  await page.waitForTimeout(1_000);
  await shot(page, "hud");

  // Level-up: the bot's movement keys earn the first offer; 1 picks the first card.
  const overlay = page.getByTestId("level-up-overlay");
  const read = (): ReturnType<typeof readPositions> => readPositions(page, ENEMY_FLOATS);
  const axes = await calibrateAxes(page, read);
  await fleeUntil(page, {
    axes,
    probe: { enemies: ENEMY_FLOATS },
    done: async () => (await overlay.count()) > 0,
    budgetMs: 220_000,
    what: "the first offer opening",
    halfExtentM: ARENA_HALF_EXTENT_M,
    skipOverlays: false,
  });
  await expect(overlay).toBeVisible();
  await page.waitForTimeout(400);
  await shot(page, "level-up");
  await page.keyboard.press("1");
  await expect(overlay).toHaveCount(0, { timeout: 10_000 });

  // Pause, then Exit run and its confirm by Tab and Enter.
  await page.locator("[data-game-host]").focus();
  await page.waitForTimeout(500);
  // In play, Esc pauses through the pointer-lock release (`08` §10.3, §10.5.1), which a headless
  // key press cannot produce; the page-hidden pause (`R-14.5`) stands in for it, as in the P1 gate.
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const pause = page.getByTestId("pause-menu");
  await expect(pause).toBeVisible();
  await expect(focusedTestId(page)).resolves.toBe("pause-resume");
  await shot(page, "pause");
  await tabTo(page, "pause-exit");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("pause-confirm")).toBeVisible();
  await expect(focusedTestId(page)).resolves.toBe("confirm-safe");
  await shot(page, "pause-confirm");
  await tabTo(page, "confirm-danger");
  await page.keyboard.press("Enter");

  // Results: any key advances the reveal; Esc returns to Camp.
  const results = page.getByTestId("results-screen");
  await expect(results).toBeVisible();
  await page.keyboard.press("x");
  await expect(results).toHaveAttribute("data-stage", "4");
  await shot(page, "results");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("camp")).toBeVisible({ timeout: 30_000 });
  await shot(page, "camp-after-run");

  assertNoErrors(diagnostics);
});
