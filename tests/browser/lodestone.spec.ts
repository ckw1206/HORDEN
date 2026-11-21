import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";
import { beginRun } from "./p2-flow";

/**
 * `@lodestone` — a Lodestone pulls everything on the ground (`R-23.29`, `R-23.30`,
 * `DECISIONS.md` D-578), in a DEV build (the `chromium` project, which carries the admin
 * overlay). With god mode on and the enemies frozen, the player's own attacks kill elites and
 * crawlers about 11 m away, so their XP orbs, gold and shards lie on the ground beyond the magnet.
 * With the panel open the sim holds ("Pause while open"), so the admin's "Give Lodestone" and a
 * few single steps freeze the flight: the sim's own state, read through the overlay's test hook,
 * shows every pickup marked vacuumed, and the frames before, mid-flight and after are saved.
 *
 * Screenshots go under `artifacts/lodestone/` (gitignored); the command that made them is
 * `pnpm exec playwright test tests/browser/lodestone.spec.ts --project=chromium --workers=1`.
 */

const SHOTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/lodestone");

interface Ground {
  orbs: number;
  loot: number;
  vacuumed: number;
  ledgerGold: number;
  ledgerSigils: number;
}

interface AdminHook {
  state(): { ground: Ground; readout: { tick: number } };
  actions: {
    setFlag(flag: string, on: boolean): void;
    setOpen(open: boolean): void;
    step(ticks: number): void;
    spawn(archetypeId: string, count: number, distanceM: number): void;
    giveLodestone(): void;
    giveSigil(): void;
  };
}

const ground = (page: Page): Promise<Ground> =>
  page.evaluate(
    () => (window as unknown as { __hordenAdmin: AdminHook }).__hordenAdmin.state().ground,
  );

/** Answer a level-up screen if one is open, so the sim keeps running (`R-9.8`). */
async function answerLevelUp(page: Page): Promise<void> {
  if (await page.getByTestId("level-up-overlay").isVisible()) await page.keyboard.press("Digit1");
}

test("@lodestone a granted Lodestone pulls the orbs and loot on the ground into the player", async ({
  page,
}) => {
  test.setTimeout(240_000);
  mkdirSync(SHOTS, { recursive: true });
  const errors = collectErrors(page);
  await page.addInitScript(() => localStorage.clear());
  await page.goto("/");
  await beginRun(page);
  await page.waitForFunction(
    () => (window as unknown as { __hordenAdmin?: unknown }).__hordenAdmin !== undefined,
  );

  await page.evaluate(() => {
    const admin = (window as unknown as { __hordenAdmin: AdminHook }).__hordenAdmin;
    admin.actions.setFlag("godMode", true);
    admin.actions.setFlag("freezeEnemies", true);
    admin.actions.spawn("elite_alpha", 3, 11);
    admin.actions.spawn("basic_crawler", 8, 11);
  });

  // The player's attacks kill them; their drops stay where they fell, beyond the magnet.
  await expect
    .poll(
      async () => {
        await answerLevelUp(page);
        const g = await ground(page);
        return g.loot >= 3 && g.orbs >= 6;
      },
      { timeout: 120_000, intervals: [500] },
    )
    .toBe(true);
  const before = await ground(page);
  expect(before.vacuumed).toBe(0);
  await page.screenshot({ path: resolve(SHOTS, "1-before.png") });

  // Hold the sim, drop the Lodestone at the feet and step two ticks: the first collects it and
  // marks everything then on the ground, so every drop counted before is marked.
  await page.evaluate(() => {
    const admin = (window as unknown as { __hordenAdmin: AdminHook }).__hordenAdmin;
    admin.actions.setOpen(true);
    admin.actions.giveLodestone();
    admin.actions.step(2);
  });
  await expect
    .poll(async () => (await ground(page)).vacuumed, { timeout: 10_000 })
    .toBeGreaterThan(0);
  const marked = await ground(page);
  expect(marked.vacuumed).toBeGreaterThanOrEqual(before.orbs + before.loot);
  expect(before.orbs + before.loot).toBeGreaterThanOrEqual(9);
  // Ten more ticks: 5 m of the flight at 30 m/s, held mid-air for the frame.
  await page.evaluate(() =>
    (window as unknown as { __hordenAdmin: AdminHook }).__hordenAdmin.actions.step(10),
  );
  await page.waitForTimeout(500);
  await page.screenshot({ path: resolve(SHOTS, "2-pulling.png") });
  await page.evaluate(() =>
    (window as unknown as { __hordenAdmin: AdminHook }).__hordenAdmin.actions.setOpen(false),
  );

  // At 30 m/s the 11 m flight takes under half a second of sim time.
  await expect
    .poll(
      async () => {
        await answerLevelUp(page);
        return (await ground(page)).vacuumed;
      },
      { timeout: 30_000, intervals: [250] },
    )
    .toBe(0);
  const after = await ground(page);
  expect(after.ledgerGold).toBeGreaterThan(before.ledgerGold);
  await page.screenshot({ path: resolve(SHOTS, "3-after.png") });

  // R-23.31: the sigil grant goes through the same pickup into the run ledger.
  await page.evaluate(() =>
    (window as unknown as { __hordenAdmin: AdminHook }).__hordenAdmin.actions.giveSigil(),
  );
  await expect
    .poll(async () => (await ground(page)).ledgerSigils, { timeout: 10_000 })
    .toBe(after.ledgerSigils + 1);
  assertNoErrors(errors);
});
