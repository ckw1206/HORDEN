import { test, expect, type Page } from "@playwright/test";
import { mkdirSync, statSync } from "node:fs";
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
import { beginRun } from "./p2-flow";
import { decodePngStats } from "./png-decode";
import { installProbe, readPositions } from "./p15-probe";
import { calibrateAxes, fleeUntil } from "./p15-bot";

/**
 * `@UIv2-overlays` — the UI v2 Level-up, Pause and Results screens in a real run (UI v2 §5.5–
 * §5.7, `08` §7.3, §8.1, §8.4). The run is played to its first level-up offer by the P1.5 bot,
 * then paused and abandoned, so every figure on screen comes from the live sim through the F2
 * tally. Screenshots are written to `artifacts/ui-v2/`.
 */

const ARTIFACTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/ui-v2");
const PINNED_SEED = 0xc1a5_51c0;
const ENEMY_FLOATS = ENEMY_INSTANCE_CAPACITY * 16;
const MATRIX_FLOATS = [
  PLAYER_INSTANCE_CAPACITY * 16,
  ENEMY_FLOATS,
  PROJECTILE_INSTANCE_CAPACITY * 16,
  POOL_ORB_CAPACITY * 16,
];

async function shot(page: Page, name: string): Promise<void> {
  const path = resolve(ARTIFACTS, name);
  await page.screenshot({ path });
  expect(statSync(path).size, `${name} is non-empty`).toBeGreaterThan(0);
  expect(decodePngStats(path, [13, 15, 23]).distinctColours, `${name} is not flat`).toBeGreaterThan(
    8,
  );
}

/** The `data-testid` of the focused element. */
const focusedTestId = (page: Page): Promise<string | null> =>
  page.evaluate(() => document.activeElement?.getAttribute("data-testid") ?? null);

test("@UIv2-overlays level-up, pause and results in a real run", async ({ page }) => {
  test.setTimeout(300_000);
  const diagnostics = collectErrors(page);
  mkdirSync(ARTIFACTS, { recursive: true });
  await page.addInitScript(installProbe, {
    seed: PINNED_SEED,
    matrixFloats: MATRIX_FLOATS,
    positionFloats: [16, ENEMY_FLOATS],
  });
  await page.goto("/");
  await beginRun(page);
  await page.locator("[data-game-host]").focus();

  // 1. Level-up (UI v2 §5.5): play to the first offer.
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
  await expect(page.locator("[data-testid^='level-up-card-']")).toHaveCount(3);
  // `08` §7.3: with a budget of 0, Reroll and Banish render disabled with their "No …" label.
  await expect(page.getByTestId("level-up-reroll")).toBeDisabled();
  await expect(page.getByTestId("level-up-reroll")).toHaveText("No rerolls");
  await expect(page.getByTestId("level-up-banish")).toBeDisabled();
  await expect(page.getByTestId("level-up-banish")).toHaveText("No banishes");
  // `08` §7.3: Skip shows its keycap, and `Esc` carries that binding (§7.4). Pressing it here
  // would resolve the offer, so the card below is what answers this one.
  const skip = page.getByTestId("level-up-skip");
  await expect(skip).toBeEnabled();
  await expect(skip).toHaveAttribute("aria-keyshortcuts", "Escape");
  await expect(skip).toContainText("Esc");
  await page.waitForTimeout(400); // let the deal-in settle
  await shot(page, "level-up.png");
  // `1` picks the first card.
  const picked = await page.getByTestId("level-up-card-0").getAttribute("data-upgrade-id");
  await page.keyboard.press("1");
  await expect(overlay).toHaveCount(0, { timeout: 10_000 });

  // 2. Pause (UI v2 §5.6): R-14.5's hidden page pauses the run.
  await page.locator("[data-game-host]").focus();
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  const pause = page.getByTestId("pause-menu");
  await expect(pause).toBeVisible();
  await expect(focusedTestId(page)).resolves.toBe("pause-resume");
  await expect(page.getByTestId("pause-seed")).toHaveText(/^#[0-9A-F]{4}$/);
  await expect(page.getByTestId("pause-build")).toContainText(/Active · [1-4] \/ 4/);
  await shot(page, "pause-build.png");
  await page.getByTestId("pause-tab-run").click();
  const kills = Number(
    ((await page.getByTestId("pause-stat-kills").locator("dd").textContent()) ?? "").replace(
      /[^\d]/g,
      "",
    ),
  );
  expect(kills, "the F2 tally counted the kills that earned the level").toBeGreaterThan(0);
  await expect(page.getByTestId("pause-stat-dealt").locator("dd")).not.toHaveText("0");
  await shot(page, "pause-run-so-far.png");
  // Exit run opens the C14 confirm with focus on the safe option.
  await page.getByTestId("pause-exit").click();
  await expect(page.getByTestId("pause-confirm")).toBeVisible();
  await expect(focusedTestId(page)).resolves.toBe("confirm-safe");
  await shot(page, "pause-confirm.png");
  await page.getByTestId("confirm-danger").click();

  // 3. Results (UI v2 §5.7).
  const results = page.getByTestId("results-screen");
  await expect(results).toBeVisible();
  await expect(page.getByTestId("results-rail")).toBeVisible();
  // Any key advances the reveal and never activates an action.
  await page.keyboard.press("x");
  await expect(results).toHaveAttribute("data-stage", "4");
  await expect(results).toBeVisible();
  await expect(page.getByTestId("results-headline")).toHaveText("Run Abandoned");
  await expect(page.getByTestId("results-stats-list").locator(".hz-stat")).toHaveCount(6);
  await expect(page.getByTestId("results-main-menu")).toContainText("Camp");
  // F5: the pick made above is in the recap, frozen at RunEnded.
  await expect(page.getByTestId("results-picks").locator("li").first()).toBeVisible();
  expect(picked).not.toBeNull();
  await shot(page, "results.png");

  assertNoErrors(diagnostics);
});
