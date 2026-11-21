/**
 * `@SkillReplace` — replacing a learned skill when the active slots are full (R-10.9, R-5.1,
 * `08` §7.1, §7.4; `DECISIONS.md` D-568), in a real run on the dev build. The dev admin hooks
 * fill the three free slots and grant levels until an offer holds a new ability; its card reads
 * "Replaces a skill", picking it opens the replace step (Skip shows no keycap there), `Esc` goes
 * Back, `Enter` on a Tab-focused Back goes Back, and `→` `Enter` replace slot 2. The HUD's slot 2
 * then holds the new ability at Lv 1. On a later offer, `Enter` on a Tab-focused Skip skips and
 * replaces nothing. Screenshots of both steps go to
 * `artifacts/skill-replace/`.
 *
 *   pnpm exec playwright test tests/browser/skill-replace.spec.ts --project=chromium --workers=1
 */

import { mkdirSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { UPGRADE_DEFS } from "@/content/upgrades";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";
import { beginRun } from "./p2-flow";

const ARTIFACTS = resolve("artifacts/skill-replace");

interface AdminWindow {
  __hordenAdmin: { actions: Record<string, (...args: unknown[]) => void> };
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

async function shot(page: Page, name: string): Promise<void> {
  const path = resolve(ARTIFACTS, name);
  await page.screenshot({ path });
  expect(statSync(path).size, `${name} is non-empty`).toBeGreaterThan(0);
}

/** The ability a `NewAbility` upgrade grants. */
function grantedAbility(upgradeId: string): string {
  const def = UPGRADE_DEFS.find((d) => d.id === upgradeId);
  const effect = def?.effects.find((e) => "abilityId" in e) as { abilityId: string } | undefined;
  return effect?.abilityId ?? "";
}

/** Grant levels until an offer holds a new ability, skipping every other offer. */
async function openNewAbilityOffer(page: Page): Promise<void> {
  const overlay = page.getByTestId("level-up-overlay");
  const newCard = overlay.locator(".hz-card[data-kind='NewAbility']").first();
  let found = false;
  for (let i = 0; i < 30 && !found; i += 1) {
    await admin(page, "grantLevels", 1);
    await expect(overlay).toBeVisible({ timeout: 15_000 });
    await expect(page.locator("[data-testid^='level-up-card-']")).toHaveCount(3);
    found = (await newCard.count()) > 0;
    if (!found) {
      await page.getByTestId("level-up-skip").click();
      await expect(overlay).toHaveCount(0, { timeout: 10_000 });
    }
  }
  expect(found, "a full-slot offer held a new ability (R-10.9)").toBe(true);
}

test("@SkillReplace a full-slot new ability replaces the chosen skill, which starts at Lv 1", async ({
  page,
}) => {
  test.setTimeout(240_000);
  mkdirSync(ARTIFACTS, { recursive: true });
  const diagnostics = collectErrors(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/");
  await beginRun(page); // the Emberling, a Mage
  await page.waitForFunction(
    () => (window as unknown as { __hordenAdmin?: unknown }).__hordenAdmin !== undefined,
  );
  await admin(page, "setFlag", "godMode", true);

  // Fill slots 1..3 with Mage skills (R-5.1: slot 0 holds the basic attack).
  for (const id of ["flame_nova", "frost_shard", "voltaic_arc"])
    await admin(page, "grantSkill", id);
  for (const slot of [1, 2, 3]) {
    await expect(page.getByTestId(`hud-ability-slot-${slot}`)).toHaveAttribute(
      "data-state",
      "filled",
    );
  }

  // Grant levels until an offer holds a new ability; skip the others.
  const overlay = page.getByTestId("level-up-overlay");
  const newCard = overlay.locator(".hz-card[data-kind='NewAbility']").first();
  await openNewAbilityOffer(page);
  const upgradeId = (await newCard.getAttribute("data-upgrade-id")) ?? "";
  const abilityId = grantedAbility(upgradeId);
  expect(abilityId).not.toBe("");
  await expect(newCard.locator(".hz-card-compare")).toHaveText("Replaces a skill");
  await expect(overlay).toHaveAttribute("data-step", "cards");
  await page.waitForTimeout(400); // let the deal-in settle
  await shot(page, "step-1-cards.png");

  // Step 2: the replace row. Slot 0 is locked with its reason.
  await newCard.click();
  await expect(overlay).toHaveAttribute("data-step", "replace");
  const replace = page.getByTestId("level-up-replace");
  await expect(replace).toContainText("Choose a skill to replace");
  await expect(replace).toContainText("New skill starts at Lv 1");
  await expect(page.getByTestId("level-up-slot-0")).toBeDisabled();
  await expect(page.getByTestId("level-up-slot-line-0")).toHaveText(
    "Basic attack cannot be replaced",
  );
  for (const slot of [1, 2, 3]) {
    await expect(page.getByTestId(`level-up-slot-line-${slot}`)).toHaveText("Lv 1 — lost");
  }
  await expect(page.getByTestId("level-up-skip")).toBeVisible();
  await expect(page.getByTestId("level-up-skip")).toBeEnabled();
  await shot(page, "step-2-replace.png");

  // Esc goes Back to the cards (not Skip): the offer is still open.
  await page.keyboard.press("Escape");
  await expect(overlay).toHaveAttribute("data-step", "cards");
  await expect(overlay).toBeVisible();

  // The Skip button shows no keycap here: its keys go Back in this step.
  await newCard.click();
  await expect(overlay).toHaveAttribute("data-step", "replace");
  await expect(page.getByTestId("level-up-skip").locator("[data-prompt]")).toHaveCount(0);

  // Enter on a Tab-focused Back is Back's own activation: no skill is replaced.
  await page.mouse.move(4, 4);
  await page.getByTestId("level-up-slot-3").focus();
  await page.keyboard.press("Tab");
  await expect(page.getByTestId("level-up-back")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(overlay).toHaveAttribute("data-step", "cards");
  await expect(overlay).toBeVisible();

  // Pick the card again; with the pointer moved off the slots (hover moves focus too, `08`
  // §7.4), ← clamps to slot 1, → moves to slot 2 and Enter replaces it.
  await newCard.click();
  await expect(overlay).toHaveAttribute("data-step", "replace");
  await page.mouse.move(4, 4);
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByTestId("level-up-slot-1")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByTestId("level-up-slot-2")).toBeFocused();
  const replaced = await page.getByTestId("hud-ability-slot-2").getAttribute("data-ability-id");
  await page.keyboard.press("Enter");
  await expect(overlay).toHaveCount(0, { timeout: 10_000 });

  const slot2 = page.getByTestId("hud-ability-slot-2");
  await expect(slot2).toHaveAttribute("data-ability-id", abilityId);
  await expect(slot2).toHaveAttribute("data-level", "1");
  expect(replaced).not.toBe(abilityId);
  for (const slot of [0, 1, 3]) {
    await expect(page.getByTestId(`hud-ability-slot-${slot}`)).not.toHaveAttribute(
      "data-ability-id",
      replaced ?? "",
    );
  }
  await shot(page, "after-replace-hud.png");

  // Enter on a Tab-focused Skip skips the offer and replaces nothing.
  const before: (string | null)[] = [];
  for (const slot of [1, 2, 3])
    before.push(await page.getByTestId(`hud-ability-slot-${slot}`).getAttribute("data-ability-id"));
  await openNewAbilityOffer(page);
  await newCard.click();
  await expect(overlay).toHaveAttribute("data-step", "replace");
  await page.mouse.move(4, 4);
  await page.getByTestId("level-up-back").focus();
  await page.keyboard.press("Tab");
  await expect(page.getByTestId("level-up-skip")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(overlay).toHaveCount(0, { timeout: 10_000 });
  for (const [i, slot] of [1, 2, 3].entries()) {
    await expect(page.getByTestId(`hud-ability-slot-${slot}`)).toHaveAttribute(
      "data-ability-id",
      before[i] ?? "",
    );
  }

  assertNoErrors(diagnostics);
});
