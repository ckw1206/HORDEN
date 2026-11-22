/**
 * `@SkillReplace` — replacing a learned skill when the active slots are full (R-10.9, R-5.1,
 * `08` §7.1, §7.4; `DECISIONS.md` D-568), in a real run on the dev build. The dev admin hooks
 * fill the three free slots and grant levels until an offer holds a new ability; its card reads
 * "Replaces a skill", picking it opens the replace step (Skip shows no keycap there), `Esc` goes
 * Back, `Enter` on a Tab-focused Back goes Back, and `→` `Enter` replace slot 2. The HUD's slot 2
 * then holds the new ability at Lv 1. On a later offer, `Enter` on a Tab-focused Skip skips and
 * replaces nothing. Every slot in the replace step shows a level badge matching the HUD's level,
 * on one line, in both locales at the narrowest window (960 px wide) and UI scale 1.5.
 * Screenshots go to `artifacts/skill-replace/`.
 *
 *   pnpm exec playwright test tests/browser/skill-replace.spec.ts --project=chromium --workers=1
 */

import { mkdirSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { ABILITY_DEFS } from "@/content/abilities";
import { UPGRADE_DEFS } from "@/content/upgrades";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";
import { beginRun, beginRunFromCamp, openCamp } from "./p2-flow";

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

/**
 * `R-10.9`: every slot of the replace step, slot 0 too, shows a level badge that matches the
 * HUD's level for the ability in that slot, on one line.
 */
async function expectLevelBadges(page: Page): Promise<void> {
  for (const slot of [0, 1, 2, 3]) {
    const hud = page.getByTestId(`hud-ability-slot-${slot}`);
    const abilityId = (await hud.getAttribute("data-ability-id")) ?? "";
    const level = (await hud.getAttribute("data-level")) ?? "";
    const max = ABILITY_DEFS.find((d) => d.id === abilityId)?.levelMax;
    expect(max, `slot ${slot} holds a known ability`).toBeDefined();
    const badge = page.getByTestId(`level-up-slot-level-${slot}`);
    await expect(badge).toBeVisible();
    await expect(badge).toHaveText(`Lv ${level} / ${max}`);
    await expect(badge).toHaveAttribute("data-level", level);
    const fit = await badge.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const tops = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
      return { lines: tops.size, fits: el.scrollWidth <= el.clientWidth };
    });
    expect(fit, `slot ${slot}'s level badge sits on one line`).toEqual({ lines: 1, fits: true });
  }
}

async function setHidden(page: Page, hidden: boolean): Promise<void> {
  await page.evaluate((value) => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => value });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
}

/** Set the UI scale from the pause menu's display settings (the run pauses as a hidden page). */
async function setUiScale(page: Page, scale: string): Promise<void> {
  await expect
    .poll(
      async () => {
        await setHidden(page, true);
        const paused = await page.getByTestId("pause-menu").count();
        await setHidden(page, false);
        return paused;
      },
      { timeout: 20_000, message: "the hidden page pauses" },
    )
    .toBe(1);
  await page.getByTestId("pause-settings").click();
  await page.getByTestId("settings-section-display").click();
  await page.getByTestId(`setting-ui-scale-${scale}`).click();
  await expect(page.getByTestId(`setting-ui-scale-${scale}`)).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await page.getByTestId("settings-back").click();
  await page.getByTestId("pause-resume").click();
  await expect(page.getByTestId("pause-menu")).toHaveCount(0);
  await expect(page.getByTestId("run-ui")).toHaveAttribute(
    "style",
    new RegExp(`--hz-ui-scale:\\s*${scale.replace(".", "\\.")}(;|$)`),
  );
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
    await expect(page.getByTestId(`level-up-slot-line-${slot}`)).toHaveText("Lost if replaced");
  }
  await expectLevelBadges(page);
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

for (const locale of ["en-US", "zh-Hant-TW"] as const) {
  test(`@SkillReplace each replace slot shows its real level on one line at 960 px and UI scale 1.5 in ${locale}`, async ({
    page,
  }) => {
    test.setTimeout(240_000);
    mkdirSync(ARTIFACTS, { recursive: true });
    const diagnostics = collectErrors(page);
    await page.setViewportSize({ width: 960, height: 720 });
    await page.goto("/");
    await openCamp(page);
    await page.getByTestId("hub-locale-button").click();
    await page.getByTestId(`hub-locale-${locale}`).click();
    await beginRunFromCamp(page);
    await expect(page.getByTestId("hud")).toBeVisible({ timeout: 60_000 });
    await page.waitForFunction(
      () => (window as unknown as { __hordenAdmin?: unknown }).__hordenAdmin !== undefined,
    );
    await admin(page, "setFlag", "godMode", true);
    await setUiScale(page, "1.5");

    // Distinct levels, so a badge that showed another slot's level would fail.
    for (const id of ["flame_nova", "frost_shard", "voltaic_arc"])
      await admin(page, "grantSkill", id);
    for (const id of ["frost_shard", "frost_shard", "voltaic_arc"])
      await admin(page, "upgradeSkill", id);
    await expect(page.getByTestId("hud-ability-slot-1")).toHaveAttribute("data-level", "1");
    await expect(page.getByTestId("hud-ability-slot-2")).toHaveAttribute("data-level", "3");
    await expect(page.getByTestId("hud-ability-slot-3")).toHaveAttribute("data-level", "2");

    await openNewAbilityOffer(page);
    const overlay = page.getByTestId("level-up-overlay");
    await overlay.locator(".hz-card[data-kind='NewAbility']").first().click();
    await expect(overlay).toHaveAttribute("data-step", "replace");
    await page.mouse.move(4, 4);
    await expectLevelBadges(page);
    await shot(page, `replace-levels-${locale}-960x720-x1.5.png`);
    assertNoErrors(diagnostics);
  });
}
