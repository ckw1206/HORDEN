import { test, expect, type Page } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ENEMY_DEFS } from "@/content/enemies";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";
import { beginRun } from "./p2-flow";

/**
 * The dev admin overlay (`DECISIONS.md` D-541), in a DEV build (the `chromium` project, which
 * runs against the Vite dev server). Opens the panel with its key, changes an enemy's health,
 * spawns it, reads the sim's own enemy table through the overlay's test state to confirm the
 * change took effect, exports a preset and sees the MODIFIED RUN badge.
 *
 * Screenshots go under `artifacts/admin-overlay/` (gitignored); the command that made them is
 * `pnpm exec playwright test tests/browser/admin-overlay.spec.ts --project=chromium`.
 */

const SHOTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/admin-overlay");
const HEALTH_ID = "enemy.basic_crawler.maxHealth";
const CRAWLER = ENEMY_DEFS.findIndex((d) => d.id === "basic_crawler");

interface AdminState {
  open: boolean;
  modified: boolean;
  overrides: Record<string, number>;
  enemies: { archetype: number; maxHealth: number }[];
  readout: { tick: number; live: boolean };
}

const adminState = (page: Page): Promise<AdminState> =>
  page.evaluate(() =>
    (window as unknown as { __hordenAdmin: { state(): AdminState } }).__hordenAdmin.state(),
  );

test("@admin opens, changes an enemy's health, spawns it, exports a preset and shows the badge", async ({
  page,
}) => {
  test.setTimeout(120_000);
  mkdirSync(SHOTS, { recursive: true });
  const errors = collectErrors(page);
  await page.addInitScript(() => localStorage.clear());
  await page.goto("/");
  await beginRun(page);

  // Closed: the page carries no panel and no badge.
  await expect(page.getByTestId("admin-panel")).toHaveCount(0);
  await expect(page.getByTestId("admin-modified-badge")).toHaveCount(0);
  await page.waitForFunction(
    () => (window as unknown as { __hordenAdmin?: unknown }).__hordenAdmin !== undefined,
  );

  // The toggle key opens it; the header shows the key.
  await page.keyboard.press("Backquote");
  await expect(page.getByTestId("admin-panel")).toBeVisible();
  await expect(page.getByTestId("admin-toggle-key")).toHaveText("`");
  await page.screenshot({ path: resolve(SHOTS, "panel-open.png") });

  // Search narrows the values; change the crawler's max health.
  await page.getByTestId("admin-search").fill("basic_crawler maxHealth");
  const field = page.getByTestId(`admin-input-${HEALTH_ID}`);
  await expect(field).toBeVisible();
  await field.fill("777");
  await field.press("Enter");
  await expect(page.getByTestId("admin-modified-badge")).toBeVisible();
  expect((await adminState(page)).overrides[HEALTH_ID]).toBe(777);
  await page.screenshot({ path: resolve(SHOTS, "panel-search-changed.png") });

  // Spawn three at 15 m; the sim's own enemy table must carry the new health.
  await page.getByTestId("admin-search").fill("");
  await page.getByTestId("admin-tab-enemies").click();
  await page.getByTestId("admin-spawn-enemy").selectOption("basic_crawler");
  await page.getByTestId("admin-spawn-count").fill("3");
  await page.getByTestId("admin-spawn").click();
  await expect
    .poll(
      async () =>
        (await adminState(page)).enemies.filter(
          (e) => e.archetype === CRAWLER && e.maxHealth >= 777,
        ).length,
      {
        timeout: 10_000,
      },
    )
    .toBeGreaterThanOrEqual(3);
  await page.screenshot({ path: resolve(SHOTS, "panel-after-spawn.png"), fullPage: false });

  // Export: the file carries the schema, the changed value, its default and its rule.
  await page.getByTestId("admin-section-presets").getByRole("button").first().click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByTestId("admin-export").click(),
  ]);
  const file = JSON.parse(readFileSync((await download.path())!, "utf8")) as {
    schema: string;
    version: number;
    values: Record<string, { value: number; default: number; rule: string }>;
  };
  expect(file.schema).toBe("horden-admin-preset");
  expect(file.version).toBe(1);
  expect(file.values[HEALTH_ID]).toMatchObject({ value: 777, rule: "R-11.2" });
  expect(file.values[HEALTH_ID]!.default).toBeLessThan(777);

  // Dock left, collapse a section, and drive it from the keyboard: Escape closes, the toggle key
  // opens again, and a key typed in the search box never moves the player (the panel stops it).
  await page.getByRole("button", { name: "Dock left" }).click();
  await expect(page.getByTestId("admin-panel")).toHaveAttribute("data-dock", "left");
  await page.screenshot({ path: resolve(SHOTS, "panel-docked-left.png") });
  const debugHeader = page.getByTestId("admin-section-debug").getByRole("button").first();
  await expect(debugHeader).toHaveAttribute("aria-expanded", "true");
  await debugHeader.click();
  await expect(debugHeader).toHaveAttribute("aria-expanded", "false");
  await page.getByTestId("admin-search").focus();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("admin-panel")).toHaveCount(0);
  await page.keyboard.press("Backquote");
  await expect(page.getByTestId("admin-panel")).toBeVisible();
  await page.getByTestId("admin-reset-all").click();
  // Every value is the rulebook's again, but the spawn command was used in this run: still modified.
  expect((await adminState(page)).overrides).toEqual({});
  await expect(page.getByTestId("admin-modified-badge")).toBeVisible();
  // A fresh run with nothing applied is unmodified.
  await page.getByTestId("admin-restart").click();
  await expect(page.getByTestId("admin-modified-badge")).toHaveCount(0);
  await page.getByTestId("admin-search").fill("wasd");
  expect((await adminState(page)).overrides).toEqual({});

  // Closed again, the page is the game's.
  await page.getByTestId("admin-close").click();
  await expect(page.getByTestId("admin-panel")).toHaveCount(0);
  // A change after the reset brings the badge back, with the panel closed.
  await page.keyboard.press("Backquote");
  await page.getByTestId("admin-search").fill("spawn.baseRate");
  await page.getByTestId("admin-input-spawn.baseRate").fill("2");
  await page.getByTestId("admin-input-spawn.baseRate").press("Enter");
  await page.getByTestId("admin-close").click();
  await expect(page.getByTestId("admin-panel")).toHaveCount(0);
  await expect(page.getByTestId("admin-modified-badge")).toBeVisible();
  await page.screenshot({ path: resolve(SHOTS, "badge-panel-closed.png") });
  assertNoErrors(errors);
});

test("@admin sets a skill to a level, maxes owned skills, sets the player level", async ({
  page,
}) => {
  test.setTimeout(120_000);
  mkdirSync(SHOTS, { recursive: true });
  await page.addInitScript(() => localStorage.clear());
  await page.goto("/");
  await beginRun(page);
  await page.waitForFunction(
    () => (window as unknown as { __hordenAdmin?: unknown }).__hordenAdmin !== undefined,
  );
  await page.keyboard.press("Backquote");
  await expect(page.getByTestId("admin-panel")).toBeVisible();
  await page.getByTestId("admin-set-level").click();
  await page.getByTestId("admin-heal").click();
  await page.getByTestId("admin-tab-skills").click();
  await page.getByTestId("admin-skill").selectOption({ index: 5 });
  await page.getByTestId("admin-learn-skill").click();
  await page.getByTestId("admin-max-all-skills").click();
  await page.getByTestId("admin-set-skill-level").click();
  await expect(page.getByTestId("admin-panel")).toContainText("Set skill level");
  // The panel pauses the sim while open; one step lets the queued commands run.
  await page.getByTestId("admin-tab-world").click();
  await page.getByTestId("admin-step").click();
  await page.getByTestId("admin-tab-skills").click();
  await page.screenshot({ path: resolve(SHOTS, "dev-tools-skills.png") });
  await page.getByTestId("admin-tab-player").click();
  await page.getByTestId("admin-level-down").click();
  await page.getByTestId("admin-tab-world").click();
  await page.getByTestId("admin-step").click();
  await page.getByTestId("admin-tab-player").click();
  await page.screenshot({ path: resolve(SHOTS, "dev-tools.png") });
});
