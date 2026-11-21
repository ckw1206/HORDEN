import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";
import { beginRunFromCamp, openCamp } from "./p2-flow";

/**
 * `@P4-tree` — the Skill Tree in a real browser (`08` §16.3; R-22.13, R-22.14, R-22.4, R-22.8;
 * `15-roadmap.md` B5's proof bullet).
 *
 * The profile is seeded through the product's own save service with an Essence balance. Run 1
 * reads the Mage's maximum health from the HUD. In the Tree tab the Ward branch's first node
 * (Max HP %) is selected and allocated with the page's controls, the Essence chip falls by the
 * node's price, and the saved profile read back from IndexedDB holds the node. Run 2 starts
 * with a higher maximum health, and a reload keeps the node allocated. Captures:
 * `artifacts/browser/P4-tree.png` and `artifacts/browser/P4-saved-tree.json`.
 */

const ARTIFACTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/browser");
const ESSENCE = 500;
const NODE = "mage_ward_t1";
const PRICE = 30;

/** Write the starting profile through `SaveService`, before the app's own service loads. */
async function seedProfile(page: Page): Promise<void> {
  await page.evaluate(async (essence) => {
    const url = "/src/services/save/index.ts";
    const mod = (await import(/* @vite-ignore */ url)) as {
      SaveService: new () => {
        load(): Promise<{ doc: { currency: { essenceBalance: number } } }>;
        saveProfile(doc: unknown): Promise<void>;
      };
    };
    const service = new mod.SaveService();
    const { doc } = await service.load();
    doc.currency.essenceBalance = essence;
    await service.saveProfile(doc);
  }, ESSENCE);
}

/** The stored profile's Essence and skill trees, read from IndexedDB (`horden-save`). */
async function storedTree(page: Page): Promise<{
  essence: number;
  mage: { allocated: Record<string, number>; essenceSpent: number };
}> {
  return page.evaluate(
    () =>
      new Promise((settled, failed) => {
        const request = indexedDB.open("horden-save", 1);
        request.addEventListener("error", () => failed(new Error("could not open horden-save")));
        request.addEventListener("success", () => {
          const db = request.result;
          const get = db.transaction("profile", "readonly").objectStore("profile").get("local");
          get.addEventListener("success", () => {
            db.close();
            const raw = get.result as unknown;
            const envelope = (typeof raw === "string" ? JSON.parse(raw) : raw) as {
              payload: {
                currency: { essenceBalance: number };
                skillTrees: {
                  byClass: { mage: { allocated: Record<string, number>; essenceSpent: number } };
                };
              };
            };
            settled({
              essence: envelope.payload.currency.essenceBalance,
              mage: envelope.payload.skillTrees.byClass.mage,
            });
          });
          get.addEventListener("error", () => failed(new Error("could not read the profile")));
        });
      }),
  ) as never;
}

/** The Essence chip's figure, grouping stripped. */
async function chipEssence(page: Page): Promise<number> {
  const text = (await page.getByTestId("hub-essence").textContent()) ?? "";
  return Number(text.replace(/[^\d]/g, ""));
}

/** The creature's maximum health as the HUD reads it ("hp / max"). */
async function hudMaxHealth(page: Page): Promise<number> {
  await expect(page.getByTestId("hud-health")).toBeVisible({ timeout: 60_000 });
  const text = (await page.getByTestId("hud-hp-text").textContent()) ?? "";
  const match = /\/\s*(\d+)/.exec(text);
  if (match === null) throw new Error(`no maximum health in "${text}"`);
  return Number(match[1]);
}

/** Pause the run as a hidden page does, leave it from the pause menu and return to Camp. */
async function leaveRunToCamp(page: Page): Promise<void> {
  await expect
    .poll(
      async () => {
        await page.evaluate(() => {
          Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
          document.dispatchEvent(new Event("visibilitychange"));
        });
        const paused = (await page.getByTestId("pause-menu").count()) > 0;
        if (!paused) {
          await page.evaluate(() => {
            Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
            document.dispatchEvent(new Event("visibilitychange"));
          });
        }
        return paused;
      },
      { timeout: 20_000, message: "the hidden page pauses" },
    )
    .toBe(true);
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await page.getByTestId("pause-exit").click();
  await page.getByTestId("confirm-danger").click();
  await expect(page.getByTestId("results-screen")).toHaveAttribute("data-stage", "4", {
    timeout: 30_000,
  });
}

test.describe("@P4-tree Skill Tree", () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  test("a node bought in the Tree tab is saved and raises the next run's maximum health", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const errors = collectErrors(page);
    mkdirSync(ARTIFACTS, { recursive: true });
    await page.goto("/");
    await expect(page.getByTestId("start-play")).toBeVisible({ timeout: 60_000 });
    await seedProfile(page);
    await openCamp(page);
    expect(await chipEssence(page)).toBe(ESSENCE);

    // Run 1: no tree. The HUD reads the Mage's maximum health.
    await beginRunFromCamp(page);
    const baseline = await hudMaxHealth(page);
    await leaveRunToCamp(page);
    await page.getByTestId("results-main-menu").click();
    await expect(page.getByTestId("camp")).toBeVisible({ timeout: 30_000 });

    // Tree tab: the Mage's tree opens; a locked node is visibly disabled, a linked one is not.
    await page.getByTestId("tab-tree").click();
    await expect(page.getByTestId("skill-tree")).toBeVisible();
    await expect(page.getByTestId("tree-class-mage")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("tree-points")).toContainText("0 / 50");
    await expect(page.getByTestId(`tree-node-mage_ward_t2`)).toHaveAttribute(
      "data-state",
      "locked",
    );
    await page.getByTestId("tree-node-mage_ward_t2").click();
    await expect(page.getByTestId("tree-allocate")).toBeDisabled();
    await expect(page.getByTestId("tree-allocate")).toHaveText("Not connected");

    // Allocate the first Ward node: R-22.14's first price, the chip follows.
    await page.getByTestId(`tree-node-${NODE}`).click();
    await expect(page.getByTestId("tree-card-name")).toHaveText("Inner Hearth");
    await expect(page.getByTestId("tree-card-price")).toContainText(`${PRICE}`);
    await page.getByTestId("tree-allocate").click();
    await expect(page.getByTestId("tree-toast")).toBeVisible();
    await expect(page.getByTestId(`tree-node-${NODE}`)).toHaveAttribute("data-state", "allocated");
    await expect(page.getByTestId("tree-points")).toContainText("1 / 50");
    await expect.poll(() => chipEssence(page)).toBe(ESSENCE - PRICE);
    await page.screenshot({ path: resolve(ARTIFACTS, "P4-tree.png") });
    expect(statSync(resolve(ARTIFACTS, "P4-tree.png")).size).toBeGreaterThan(0);

    // The saved profile holds the node and the spent Essence.
    const saved = await storedTree(page);
    expect(saved.mage).toEqual({ allocated: { [NODE]: 1 }, essenceSpent: PRICE });
    expect(saved.essence).toBe(ESSENCE - PRICE);
    writeFileSync(
      resolve(ARTIFACTS, "P4-saved-tree.json"),
      `${JSON.stringify(saved, null, 2)}\n`,
      "utf8",
    );

    // Run 2: the node's Max HP % line raises the maximum health (R-22.8).
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("camp")).toBeVisible();
    await beginRunFromCamp(page);
    const withTree = await hudMaxHealth(page);
    expect(withTree).toBeGreaterThan(baseline);
    await leaveRunToCamp(page);
    await page.getByTestId("results-main-menu").click();
    await expect(page.getByTestId("camp")).toBeVisible({ timeout: 30_000 });

    // A reload keeps the node; Reset refunds it (R-22.4).
    await page.reload();
    await expect(page.getByTestId("start-play")).toBeVisible({ timeout: 60_000 });
    await openCamp(page);
    expect(await chipEssence(page)).toBe(ESSENCE - PRICE);
    await page.getByTestId("tab-tree").click();
    await expect(page.getByTestId(`tree-node-${NODE}`)).toHaveAttribute("data-state", "allocated");
    await page.getByTestId("tree-respec").click();
    await page.getByTestId("confirm-danger").click();
    await expect.poll(() => chipEssence(page)).toBe(ESSENCE);
    await expect(page.getByTestId(`tree-node-${NODE}`)).toHaveAttribute(
      "data-state",
      "allocatable",
    );
    assertNoErrors(errors);
  });
});
