/**
 * `@ArrowAttribute` — the Archer's arrow attribute in a real run on the dev build (`01` R-21.14,
 * `22` §4, `08` §6.2). The Archer levels up through the dev admin hooks until an offer holds the
 * fire attribute card; picking it shows the HUD badge and the basic arrows glow red, read from the
 * renderer's stats (the glow colour the effect layout writes). A later offer's poison card names
 * the fire attribute it replaces; picking it turns the badge and the glow green. Screenshots go to
 * `tmp/arrow-attribute/`.
 *
 *   pnpm exec playwright test tests/browser/arrow-attribute.spec.ts --project=chromium --workers=1
 */

import { mkdirSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { ARROW_ATTRIBUTE_GLOW } from "@/render/effects";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";
import { beginRun } from "./p2-flow";

const SHOTS = resolve("tmp/arrow-attribute");

interface AdminWindow {
  __hordenAdmin: {
    actions: Record<string, (...args: unknown[]) => void>;
    state(): { readout: { render: { arrowGlowing: number; arrowGlow: number } } };
  };
}

async function admin(page: Page, call: string, ...args: unknown[]): Promise<void> {
  await page.evaluate(
    ([name, rest]) => {
      const act = (window as unknown as AdminWindow).__hordenAdmin.actions;
      act[name as string]!(...(rest as unknown[]));
    },
    [call, args] as const,
  );
}

const glow = (page: Page) =>
  page.evaluate(() => (window as unknown as AdminWindow).__hordenAdmin.state().readout.render);

/** Grant levels until an offer holds `upgradeId`'s card, skipping every other offer. */
async function openOfferWith(page: Page, upgradeId: string): Promise<void> {
  const overlay = page.getByTestId("level-up-overlay");
  const wanted = overlay.locator(`.hz-card[data-upgrade-id='${upgradeId}']`);
  for (let i = 0; i < 120; i += 1) {
    await admin(page, "grantLevels", 1);
    await expect(overlay).toBeVisible({ timeout: 15_000 });
    await expect(page.locator("[data-testid^='level-up-card-']").first()).toBeVisible();
    if ((await wanted.count()) > 0) return;
    await page.getByTestId("level-up-skip").click();
    await expect(overlay).toHaveCount(0, { timeout: 10_000 });
  }
  throw new Error(`no offer held ${upgradeId}`);
}

/**
 * Wait until the renderer has drawn glowing arrows of `hex`, then capture the frame. Kills can
 * open a level-up offer, which pauses the run; such an offer is skipped so the arrows fly again.
 */
async function expectGlow(page: Page, hex: number, shot: string): Promise<void> {
  await admin(page, "spawn", "basic_crawler", 6, 9);
  const skip = page.getByTestId("level-up-skip");
  await expect
    .poll(
      async () => {
        if (await skip.isVisible()) await skip.click().catch(() => {});
        const g = await glow(page);
        return g.arrowGlowing > 0 ? g.arrowGlow : -1;
      },
      { timeout: 60_000, intervals: [50] },
    )
    .toBe(hex);
  const path = resolve(SHOTS, shot);
  await page.screenshot({ path });
  expect(statSync(path).size, `${shot} is non-empty`).toBeGreaterThan(0);
}

test("@ArrowAttribute fire makes the Archer's arrows glow red, and poison replaces it with green", async ({
  page,
}) => {
  // Each skipped offer is a round trip; on a loaded host the two searches take minutes.
  test.setTimeout(1_500_000);
  mkdirSync(SHOTS, { recursive: true });
  const diagnostics = collectErrors(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await beginRun(page);
  await page.waitForFunction(
    () => (window as unknown as { __hordenAdmin?: unknown }).__hordenAdmin !== undefined,
  );
  await admin(page, "setNextRun", { creatureId: "aquafin" });
  await admin(page, "restart");
  await expect(page.getByTestId("hud-ability-slot-0")).toHaveAttribute(
    "data-ability-id",
    "swiftshot",
    { timeout: 30_000 },
  );
  await admin(page, "setFlag", "godMode", true);

  // No attribute yet: no badge, and the arrows do not glow.
  await expect(page.getByTestId("hud-arrow-attribute")).toHaveCount(0);
  await admin(page, "spawn", "basic_crawler", 6, 9);
  await page.waitForTimeout(1500);
  expect((await glow(page)).arrowGlowing).toBe(0);
  await page.screenshot({ path: resolve(SHOTS, "0-no-attribute.png") });

  // Fire: the card reads "Arrow attribute"; picking it lights the arrows red.
  await openOfferWith(page, "up_arrow_fire");
  const fire = page.locator(".hz-card[data-upgrade-id='up_arrow_fire']");
  await expect(fire).toContainText("Arrow attribute");
  await page.screenshot({ path: resolve(SHOTS, "1-fire-card.png") });
  await fire.click();
  await expect(page.getByTestId("level-up-overlay")).toHaveCount(0, { timeout: 10_000 });
  await expect(page.getByTestId("hud-arrow-attribute")).toHaveAttribute(
    "data-attribute-id",
    "fire",
  );
  await expectGlow(page, ARROW_ATTRIBUTE_GLOW.fire!, "2-fire-glow.png");

  // Poison: its card names the fire attribute it replaces; picking it turns the arrows green.
  await openOfferWith(page, "up_arrow_poison");
  const poison = page.locator(".hz-card[data-upgrade-id='up_arrow_poison']");
  await expect(poison).toContainText("Replaces Cinderfletch Arrow");
  await page.screenshot({ path: resolve(SHOTS, "3-poison-card.png") });
  await poison.click();
  await expect(page.getByTestId("level-up-overlay")).toHaveCount(0, { timeout: 10_000 });
  await expect(page.getByTestId("hud-arrow-attribute")).toHaveAttribute(
    "data-attribute-id",
    "poison",
  );
  await expectGlow(page, ARROW_ATTRIBUTE_GLOW.poison!, "4-poison-glow.png");

  assertNoErrors(diagnostics);
});
