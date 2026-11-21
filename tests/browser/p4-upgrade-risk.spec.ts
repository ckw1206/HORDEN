import { expect, test, type Page } from "@playwright/test";
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { upgradeOutcomeOf, upgradeRoll } from "@/services/save/inventory";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";
import { openCamp } from "./p2-flow";

/**
 * `@P4-gear` — upgrade risk in the Armory, in a real browser (`08` §16.2; R-23.24 odds, R-23.25
 * upgrade luck, R-23.26 broken, R-23.27 repair).
 *
 * The profile is seeded through the product's own save service: one Ultimate pair of gloves at
 * +5 whose next attempt count R-23.25 rolls a break, one Mending Sigil, and the gold and
 * materials for one attempt. In the Armory the card shows the +5 odds; the attempt breaks the
 * item, the card labels it broken and disables Upgrade; Repair spends the sigil and clears it.
 * The saved item is read back from IndexedDB. Captures: `artifacts/browser/P4-upgrade-broken.png`
 * and `artifacts/browser/P4-upgrade-repaired.png`; `artifacts/browser/P4-upgrade-risk.json`.
 */

const ARTIFACTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/browser");
const UID = 1;
const LEVEL = 5;

/** The first attempt count whose attempt from +5 breaks the item (R-23.25), found in Node. */
function breakingAttempts(): number {
  for (let attempts = 0; ; attempts += 1) {
    if (upgradeOutcomeOf(LEVEL, upgradeRoll(UID, attempts)) === "break") return attempts;
  }
}

interface SeedDoc {
  currency: { goldBalance: number };
  inventory: {
    items: unknown[];
    nextItemUid: number;
    materials: { ember_shard: number; aether_core: number };
    mendingSigils: number;
  };
}

async function seedProfile(page: Page, attempts: number): Promise<void> {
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
      doc.currency.goldBalance = 5000;
      doc.inventory.items = [
        {
          uid: seed.uid,
          baseId: "wildgrip_gloves",
          rarity: "ultimate",
          upgradeLevel: seed.level,
          affixes: [
            { affixId: "honed", q: 0.9 },
            { affixId: "fierce", q: 1 },
            { affixId: "sweeping", q: 0.85 },
          ],
          spent: { ember_shard: 0, aether_core: 0, gold: 0 },
          rerolls: 0,
          attempts: seed.attempts,
          broken: false,
        },
      ];
      doc.inventory.nextItemUid = seed.uid + 1;
      doc.inventory.materials = { ember_shard: 100, aether_core: 10 };
      doc.inventory.mendingSigils = 1;
      await service.saveProfile(doc);
    },
    { uid: UID, level: LEVEL, attempts },
  );
}

/** The stored item and sigil count, read from IndexedDB (`horden-save`). */
async function storedItem(page: Page): Promise<{
  item: { upgradeLevel: number; attempts: number; broken: boolean };
  mendingSigils: number;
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
                inventory: {
                  items: { upgradeLevel: number; attempts: number; broken: boolean }[];
                  mendingSigils: number;
                };
              };
            };
            const { items, mendingSigils } = envelope.payload.inventory;
            const first = items[0]!;
            settled({
              item: {
                upgradeLevel: first.upgradeLevel,
                attempts: first.attempts,
                broken: first.broken,
              },
              mendingSigils,
            });
          });
          get.addEventListener("error", () => failed(new Error("could not read the profile")));
        });
      }),
  ) as never;
}

test.describe("@P4-gear upgrade risk", () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  test("an attempt from +5 can break an item, the card says so, and a Mending Sigil repairs it", async ({
    page,
  }) => {
    test.setTimeout(180_000);
    const errors = collectErrors(page);
    mkdirSync(ARTIFACTS, { recursive: true });
    const attempts = breakingAttempts();
    await page.goto("/");
    await expect(page.getByTestId("start-play")).toBeVisible({ timeout: 60_000 });
    await seedProfile(page, attempts);
    await openCamp(page);
    await page.getByTestId("tab-armory").click();
    await expect(page.getByTestId("armory")).toBeVisible();
    await expect(page.getByTestId("armory-sigils")).toContainText("1");
    await page.getByTestId(`armory-item-${UID}`).click();

    // R-23.24: the next attempt's odds from +5.
    await expect(page.getByTestId("armory-odds")).toHaveText(
      "Next attempt: Success 75% · No change 22% · Back to +0 2% · Break 1%",
    );
    await expect(page.getByTestId("armory-card-broken")).toHaveCount(0);
    await expect(page.getByTestId("armory-repair")).toHaveCount(0);

    // R-23.25, R-23.26: this attempt count breaks the item; it stays +5, labelled and locked.
    await page.getByTestId("armory-upgrade").click();
    await expect(page.getByTestId("armory-toast")).toHaveText(/^✕ .*broke at \+5/);
    await expect(page.getByTestId("armory-card-broken")).toHaveText("Broken");
    await expect(page.getByTestId("armory-broken-text")).toBeVisible();
    await expect(page.getByTestId("armory-upgrade")).toBeDisabled();
    await expect(page.getByTestId("armory-upgrade-reason")).toHaveText(
      "Repair it before upgrading",
    );
    await expect(page.getByTestId("armory-repair-amount")).toHaveText("1 Mending Sigil · 1 held");
    await page.screenshot({ path: resolve(ARTIFACTS, "P4-upgrade-broken.png") });
    const broken = await storedItem(page);
    expect(broken).toEqual({
      item: { upgradeLevel: LEVEL, attempts: attempts + 1, broken: true },
      mendingSigils: 1,
    });

    // R-23.27: Repair spends the sigil and clears the state.
    await page.getByTestId("armory-repair").click();
    await expect(page.getByTestId("armory-toast")).toHaveText(/^✓ .*Repaired/);
    await expect(page.getByTestId("armory-card-broken")).toHaveCount(0);
    await expect(page.getByTestId("armory-repair")).toHaveCount(0);
    await expect(page.getByTestId("armory-sigils")).toContainText("0");
    await page.screenshot({ path: resolve(ARTIFACTS, "P4-upgrade-repaired.png") });
    expect(statSync(resolve(ARTIFACTS, "P4-upgrade-repaired.png")).size).toBeGreaterThan(0);
    const repaired = await storedItem(page);
    expect(repaired).toEqual({
      item: { upgradeLevel: LEVEL, attempts: attempts + 1, broken: false },
      mendingSigils: 0,
    });
    writeFileSync(
      resolve(ARTIFACTS, "P4-upgrade-risk.json"),
      `${JSON.stringify({ attempts, broken, repaired }, null, 2)}\n`,
      "utf8",
    );
    assertNoErrors(errors);
  });
});
