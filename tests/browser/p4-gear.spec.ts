import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { itemStatEntries } from "@/content/gear";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";
import { beginRunFromCamp, openCamp } from "./p2-flow";

/**
 * `@P4-gear` — the Armory and gear in a real browser (`08` §16.2, §16.4; R-23.1, R-23.6,
 * R-23.14, R-23.17; `15-roadmap.md` B4's proof bullet).
 *
 * The profile is seeded through the product's own save service: one Rare Mage robe, unequipped,
 * with gold and Ember Shards. The first run starts with the robe off and the HUD reads the
 * creature's maximum health; the run is left from the pause menu and the results screen shows its
 * Loot panel. In the Armory the robe is upgraded and equipped with the page's controls, the gold
 * chip follows each spend, and the second run's maximum health is higher by exactly the robe's
 * implicit line at its new level (R-23.4's `itemStatEntries`). The saved profile is then read
 * back from IndexedDB, written to `artifacts/browser/P4-saved-gear.json`, and survives a reload.
 * A second test seeds the same robe and batch salvages it, cancel first (D-707).
 * The bag opens on its Weapons tab; the robe sits under Apparel, and Materials counts the marks.
 * Captures: `artifacts/browser/P4-armory.png`, `artifacts/browser/P4-batch-salvage.png`,
 * `artifacts/browser/P4-bag-materials.png`.
 */

const ARTIFACTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/browser");

const SEED = { gold: 1000, shards: 50 } as const;
const ROBE = {
  uid: 1,
  baseId: "ashweave_robe",
  rarity: "rare",
  affixes: [
    { affixId: "elusive", q: 1 },
    { affixId: "warded", q: 1 },
  ],
} as const;

/** The parts of the profile document the seed edits. */
interface SeedDoc {
  currency: { goldBalance: number };
  inventory: {
    items: unknown[];
    nextItemUid: number;
    materials: { ember_shard: number; aether_core: number };
  };
}

/** Write the starting profile through `SaveService`, before the app's own service loads. */
async function seedProfile(page: Page): Promise<void> {
  await page.evaluate(
    async (seed) => {
      const url = "/src/services/save/index.ts";
      const mod = (await import(/* @vite-ignore */ url)) as {
        SaveService: new () => {
          load(): Promise<{ doc: SeedDoc }>;
          saveProfile(doc: unknown): Promise<void>;
        };
      };
      const service = new mod.SaveService();
      const { doc } = await service.load();
      doc.currency.goldBalance = seed.gold;
      doc.inventory.items = [
        {
          ...seed.robe,
          affixes: seed.robe.affixes.map((a) => ({ ...a })),
          upgradeLevel: 0,
          spent: { ember_shard: 0, aether_core: 0, gold: 0 },
          rerolls: 0,
          attempts: 0,
          broken: false,
        },
      ];
      doc.inventory.nextItemUid = seed.robe.uid + 1;
      doc.inventory.materials = { ember_shard: seed.shards, aether_core: 0 };
      await service.saveProfile(doc);
    },
    { ...SEED, robe: ROBE },
  );
}

/** The stored profile document's inventory and gold, read from IndexedDB (`horden-save`). */
async function storedGear(page: Page): Promise<{
  gold: number;
  items: { uid: number; upgradeLevel: number }[];
  equipped: Record<string, Record<string, number>>;
  materials: { ember_shard: number; aether_core: number };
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
                currency: { goldBalance: number };
                inventory: {
                  items: { uid: number; upgradeLevel: number }[];
                  equipped: Record<string, Record<string, number>>;
                  materials: { ember_shard: number; aether_core: number };
                };
              };
            };
            const { currency, inventory } = envelope.payload;
            settled({
              gold: currency.goldBalance,
              items: inventory.items.map((i) => ({ uid: i.uid, upgradeLevel: i.upgradeLevel })),
              equipped: inventory.equipped,
              materials: inventory.materials,
            });
          });
          get.addEventListener("error", () => failed(new Error("could not read the profile")));
        });
      }),
  ) as never;
}

/** The creature's maximum health as the HUD reads it ("hp / max"). */
async function hudMaxHealth(page: Page): Promise<number> {
  await expect(page.getByTestId("hud-health")).toBeVisible({ timeout: 60_000 });
  const text = (await page.getByTestId("hud-hp-text").textContent()) ?? "";
  const match = /\/\s*(\d+)/.exec(text);
  if (match === null) throw new Error(`no maximum health in "${text}"`);
  return Number(match[1]);
}

/** The gold chip's figure, grouping stripped. */
async function chipGold(page: Page): Promise<number> {
  const text = (await page.getByTestId("hub-gold").textContent()) ?? "";
  return Number(text.replace(/[^\d]/g, ""));
}

/** Pause the run as a hidden page does, leave it from the pause menu and return to Camp. */
async function leaveRunToCamp(
  page: Page,
  whilePaused: () => Promise<void> = async () => {},
): Promise<void> {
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
  await whilePaused();
  await page.getByTestId("pause-exit").click();
  await page.getByTestId("confirm-danger").click();
  await expect(page.getByTestId("results-screen")).toHaveAttribute("data-stage", "4", {
    timeout: 30_000,
  });
}

test.describe("@P4-gear Armory and gear", () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  test("equipping and upgrading in the Armory changes the next run's maximum health, and persists", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const errors = collectErrors(page);
    mkdirSync(ARTIFACTS, { recursive: true });
    await page.goto("/");
    await expect(page.getByTestId("start-play")).toBeVisible({ timeout: 60_000 });
    await seedProfile(page);

    // Camp: the gold chip reads the seeded balance (R-23.17).
    await openCamp(page);
    await expect(page.getByTestId("hub-gold")).toContainText("1,000");

    // Run 1: the robe is not equipped. The pause menu's Run so far carries the run gold
    // (R-23.14, `08` §6.2 H8g); the HUD does not.
    await beginRunFromCamp(page);
    const baseline = await hudMaxHealth(page);
    await expect(page.getByTestId("hud-gold")).toHaveCount(0);
    await leaveRunToCamp(page, async () => {
      await page.getByTestId("pause-tab-run").click();
      await expect(page.getByTestId("pause-stat-gold").locator("dd")).toHaveText("0");
    });
    // The results screen's Loot panel is there, with nothing collected yet on this short run.
    await expect(page.getByTestId("results-loot")).toBeVisible();
    await expect(page.getByTestId("results-loot-no-items")).toBeVisible();
    await page.getByTestId("results-main-menu").click();
    await expect(page.getByTestId("camp")).toBeVisible({ timeout: 30_000 });

    // Armory: the Mage's tab holds the robe in the inventory, unequipped.
    await page.getByTestId("tab-armory").click();
    await expect(page.getByTestId("armory")).toBeVisible();
    await expect(page.getByTestId("armory-class-mage")).toBeChecked();
    await expect(page.getByTestId("armory-slot-robe-empty")).toBeVisible();
    await expect(page.getByTestId("armory-count")).toHaveText(/^1 \/ \d+$/);
    // `08` §16.2: the bag opens on Weapons; the robe sits under Apparel.
    await expect(page.getByTestId("armory-tab-weapons")).toHaveAttribute("aria-selected", "true");
    await page.getByTestId("armory-tab-apparel").click();
    await page.getByTestId("armory-item-1").click();
    const card = page.getByTestId("armory-card");
    await expect(card).toContainText("Ashweave Robe");
    await expect(page.getByTestId("armory-rarity-word").first()).toHaveText("Rare");
    await expect(page.getByTestId("armory-lines")).toContainText("Max HP");

    // Upgrade spends gold and Ember Shards, and the chip follows (R-23.6, R-23.17).
    await page.getByTestId("armory-upgrade").click();
    await expect(page.getByTestId("armory-toast")).toContainText("+1");
    await expect.poll(() => chipGold(page)).toBeLessThan(SEED.gold);
    await expect(page.getByTestId("armory-shards")).not.toContainText(`${SEED.shards}`);
    await expect(page.getByTestId("armory-card")).toContainText("Lv +1");

    // Equip puts it on the doll (R-23.1).
    await page.getByTestId("armory-equip").click();
    await expect(page.getByTestId("armory-slot-robe-item")).toBeVisible();
    await expect(page.getByTestId("armory-equip")).toHaveText("Unequip");
    await expect(page.getByTestId("armory-count")).toHaveText(/^0 \/ \d+$/);
    await page.screenshot({ path: resolve(ARTIFACTS, "P4-armory.png") });
    expect(statSync(resolve(ARTIFACTS, "P4-armory.png")).size).toBeGreaterThan(0);

    // The profile in storage holds the equipped, upgraded robe and the spent balances.
    const saved = await storedGear(page);
    expect(saved.equipped["mage"]).toEqual({ robe: ROBE.uid });
    expect(saved.items).toEqual([{ uid: ROBE.uid, upgradeLevel: 1 }]);
    expect(saved.gold).toBeLessThan(SEED.gold);
    expect(saved.materials.ember_shard).toBeLessThan(SEED.shards);
    writeFileSync(
      resolve(ARTIFACTS, "P4-saved-gear.json"),
      `${JSON.stringify(saved, null, 2)}\n`,
      "utf8",
    );

    // Run 2: the maximum health is higher by the robe's implicit line at +1 (R-23.4).
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("camp")).toBeVisible();
    await beginRunFromCamp(page);
    const equipped = await hudMaxHealth(page);
    const implicit = itemStatEntries({ ...ROBE, upgradeLevel: 1, affixes: [...ROBE.affixes] })[0]!;
    expect(implicit.stat).toBe("maxHealthFlat");
    expect(equipped - baseline).toBeGreaterThanOrEqual(Math.floor(implicit.value));
    expect(equipped - baseline).toBeLessThanOrEqual(Math.ceil(implicit.value));
    expect(equipped).toBeGreaterThan(baseline);
    await leaveRunToCamp(page);
    await page.getByTestId("results-main-menu").click();
    await expect(page.getByTestId("camp")).toBeVisible({ timeout: 30_000 });

    // A reload keeps the gear: the Armory shows the robe on the doll and the chip the new gold.
    await page.reload();
    await expect(page.getByTestId("start-play")).toBeVisible({ timeout: 60_000 });
    await openCamp(page);
    expect(await chipGold(page)).toBe(saved.gold);
    await page.getByTestId("tab-armory").click();
    await expect(page.getByTestId("armory-slot-robe-item")).toBeVisible();
    assertNoErrors(errors);
  });

  test("batch salvage asks first, then salvages the shown items and banks their refund", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const errors = collectErrors(page);
    mkdirSync(ARTIFACTS, { recursive: true });
    await page.goto("/");
    await expect(page.getByTestId("start-play")).toBeVisible({ timeout: 60_000 });
    await seedProfile(page);
    await openCamp(page);
    await page.getByTestId("tab-armory").click();
    await expect(page.getByTestId("armory-count")).toHaveText(/^1 \/ \d+$/);

    // `08` §16.2: the Materials tab counts the loose marks against their cap.
    await page.getByTestId("armory-tab-materials").click();
    await expect(page.getByTestId("armory-mat-marks-amount")).toHaveText("0 / 40");
    await page.screenshot({ path: resolve(ARTIFACTS, "P4-bag-materials.png") });
    // The Weapons tab holds no weapon here, so it has nothing to salvage.
    await page.getByTestId("armory-tab-weapons").click();
    await expect(page.getByTestId("armory-batch-salvage")).toBeDisabled();
    await page.getByTestId("armory-tab-apparel").click();

    // `08` §16.2, D-707: the control names the count and asks before anything is salvaged.
    await expect(page.getByTestId("armory-batch-salvage-amount")).toContainText("1 item");
    await page.getByTestId("armory-batch-salvage").click();
    await expect(page.getByTestId("armory-batch-confirm")).toContainText("1 Rare");
    await page.screenshot({ path: resolve(ARTIFACTS, "P4-batch-salvage.png") });
    await page.getByTestId("confirm-safe").click();
    await expect(page.getByTestId("armory-count")).toHaveText(/^1 \/ \d+$/);

    await page.getByTestId("armory-batch-salvage").click();
    await page.getByTestId("confirm-danger").click();
    await expect(page.getByTestId("armory-toast")).toContainText("Salvaged 1 item");
    await expect(page.getByTestId("armory-count")).toHaveText(/^0 \/ \d+$/);
    await expect(page.getByTestId("armory-batch-salvage")).toBeDisabled();
    const saved = await storedGear(page);
    expect(saved.items).toEqual([]);
    expect(saved.materials.ember_shard).toBeGreaterThan(SEED.shards);
    assertNoErrors(errors);
  });
});
