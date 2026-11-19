import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";
import { openCamp } from "./p2-flow";

/**
 * `@P22-tree-ui` — the redesigned Skill Tree in a real browser (`08` §16.3, `21` §8;
 * R-22.2, R-22.4, R-22.10, R-22.11). For each class, at 1280×720 and a phone viewport: the
 * default view, the view zoomed in with the detail panel open, and the zoomed-out view, saved
 * under `artifacts/skill-tree-ui/`. Then: wheel zoom about the cursor, drag pan, the zoom limits, the keyboard, and
 * allocate → reload → reset through the page's own controls.
 */

const TAG = "AFTER";
const OUT = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/skill-tree-ui");
const CLASSES = ["archer", "mage", "warrior"] as const;
const VIEWPORTS = [
  { name: "desktop", width: 1280, height: 720 },
  { name: "phone", width: 390, height: 844 },
] as const;
const ESSENCE = 5000;
/** Connected nodes seeded per class: the first of a breadth-first walk, so every lane is touched. */
const SEEDED = 10;

/** The slice of the profile document this spec writes. */
interface ProfileDoc {
  currency: { essenceBalance: number };
  skillTrees: { byClass: Record<string, { allocated: string[]; essenceSpent: number }> };
}

/** Seed Essence and a connected allocation for every class through the product's save service. */
async function seed(page: Page, allocate: boolean): Promise<void> {
  await page.evaluate(
    async ([essence, count, allocate]) => {
      const save = "/src/services/save/index.ts";
      const content = "/src/content/skill-trees/index.ts";
      const mod = (await import(/* @vite-ignore */ save)) as {
        SaveService: new () => {
          load(): Promise<{ doc: ProfileDoc }>;
          saveProfile(doc: unknown): Promise<void>;
        };
      };
      const trees = (await import(/* @vite-ignore */ content)) as {
        SKILL_TREE_DEFS: {
          classId: string;
          startNodeId: string;
          nodes: { id: string; kind: string; links: string[] }[];
        }[];
        nodeCost(kind: string, held: number): number;
      };
      const service = new mod.SaveService();
      const { doc } = await service.load();
      doc.currency.essenceBalance = essence;
      for (const tree of trees.SKILL_TREE_DEFS) {
        const byId = new Map(tree.nodes.map((n) => [n.id, n]));
        const order: string[] = [tree.startNodeId];
        for (let i = 0; i < order.length; i++) {
          for (const next of byId.get(order[i] as string)?.links ?? []) {
            if (!order.includes(next)) order.push(next);
          }
        }
        const allocated = allocate ? order.slice(1, 1 + (count as number)) : [];
        let spent = 0;
        allocated.forEach((id, held) => {
          spent += trees.nodeCost((byId.get(id) as { kind: string }).kind, held);
        });
        doc.skillTrees.byClass[tree.classId] = { allocated, essenceSpent: spent };
      }
      await service.saveProfile(doc);
    },
    [ESSENCE, SEEDED, allocate] as const,
  );
}

async function openTree(page: Page, locale?: "zh-Hant-TW"): Promise<void> {
  await page.goto("/");
  await expect(page.getByTestId("start-play")).toBeVisible({ timeout: 60_000 });
  await seed(page, true);
  await openCamp(page);
  if (locale !== undefined) {
    await page.getByTestId("hub-locale-button").click();
    await page.getByTestId(`hub-locale-${locale}`).click();
  }
  // The phone's tab strip scrolls sideways, so click the tab in the DOM.
  await page.getByTestId("tab-tree").evaluate((el) => (el as HTMLElement).click());
  await expect(page.getByTestId("skill-tree")).toBeVisible();
  await expect(page.getByTestId("tree-camera")).toHaveAttribute("data-scale", /\d/);
}

/** Wheel in small steps, as a real wheel does; a fast burst would be coalesced by the browser. */
async function wheel(page: Page, steps: number, deltaY: number): Promise<void> {
  for (let i = 0; i < steps; i++) {
    await page.mouse.wheel(0, deltaY);
    await page.waitForTimeout(250);
  }
}

const scaleOf = async (page: Page): Promise<number> =>
  Number(await page.getByTestId("tree-camera").getAttribute("data-scale"));
const offsetOf = async (page: Page): Promise<[number, number]> => [
  Number(await page.getByTestId("tree-camera").getAttribute("data-x")),
  Number(await page.getByTestId("tree-camera").getAttribute("data-y")),
];

test.describe("@P22-tree-ui Skill Tree screen", () => {
  test("captures every class: default, zoomed in with the detail panel, zoomed out", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const errors = collectErrors(page);
    mkdirSync(OUT, { recursive: true });
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await openTree(page);
      for (const cls of CLASSES) {
        await page.getByTestId(`tree-class-${cls}`).click();
        await expect(page.getByTestId(`tree-class-${cls}`)).toHaveAttribute("aria-pressed", "true");
        await page.screenshot({ path: resolve(OUT, `${TAG}-${cls}-${vp.name}-default.png`) });
        // Zoomed in about the first skill node, with its detail panel open.
        await page.getByTestId("tree-zoom-fit").click();
        const fitScale = await scaleOf(page);
        const bloom = page.locator('[data-testid^="tree-node-"][data-kind="bloom"]').first();
        await bloom.click();
        const body = (await bloom.locator(".tn-body").boundingBox()) as {
          x: number;
          y: number;
          width: number;
          height: number;
        };
        await page.mouse.move(body.x + body.width / 2, body.y + body.height / 2);
        await wheel(page, 3, -300);
        expect(await scaleOf(page)).toBeGreaterThan(fitScale * 2);
        await page.screenshot({ path: resolve(OUT, `${TAG}-${cls}-${vp.name}-zoomed-in.png`) });
        await page.getByTestId("tree-zoom-fit").click();
        await page
          .locator('[data-testid^="tree-node-"][data-kind="heartwood"]')
          .first()
          .locator(".tn-body")
          .click();
        await page.screenshot({ path: resolve(OUT, `${TAG}-${cls}-${vp.name}-zoomed-out.png`) });
      }
    }
    assertNoErrors(errors);
  });

  test("zh-Hant screen has no English branch or node names", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await openTree(page, "zh-Hant-TW");
    await page.getByTestId("tree-class-warrior").click();
    await page.getByTestId("tree-zoom-fit").click();
    await page.screenshot({ path: resolve(OUT, `${TAG}-warrior-desktop-zh.png`) });
    const text = (await page.getByTestId("skill-tree").innerText()).replace(
      /[0-9/%+.\-− ·◆✓○\n]/g,
      "",
    );
    expect(text).not.toMatch(/Wildfury|Mossguard|Quakeroot|Quickdraw|Pyreheart|Ward|Damage|Max HP/);
  });

  test("wheel zooms about the cursor, drag pans, limits hold, keys work (R-22.11)", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1280, height: 720 });
    await openTree(page);
    const box = (await page.getByTestId("tree-viewport").boundingBox()) as {
      x: number;
      y: number;
      width: number;
      height: number;
    };
    const cx = box.x + box.width * 0.3;
    const cy = box.y + box.height * 0.4;
    const before = await scaleOf(page);
    // The world point under the cursor stays under it.
    const world = async () => {
      const [ox, oy] = await offsetOf(page);
      const s = await scaleOf(page);
      return [(cx - box.x - ox) / s, (cy - box.y - oy) / s];
    };
    const w0 = await world();
    await page.mouse.move(cx, cy);
    await page.mouse.wheel(0, -300);
    await expect.poll(() => scaleOf(page)).toBeGreaterThan(before);
    const w1 = await world();
    expect(Math.abs((w1[0] as number) - (w0[0] as number))).toBeLessThan(2);
    expect(Math.abs((w1[1] as number) - (w0[1] as number))).toBeLessThan(2);
    // Drag pans.
    const [x0, y0] = await offsetOf(page);
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + 60, cy + 40, { steps: 6 });
    await page.mouse.up();
    const [x1, y1] = await offsetOf(page);
    expect(Math.hypot(x1 - x0, y1 - y0)).toBeGreaterThan(20);
    // The limits hold however far the player zooms.
    await page.mouse.move(cx, cy);
    await wheel(page, 6, -400);
    expect(await scaleOf(page)).toBeGreaterThan(2.4);
    expect(await scaleOf(page)).toBeLessThanOrEqual(2.5);
    await page.getByTestId("tree-zoom-in").click();
    expect(await scaleOf(page)).toBeLessThanOrEqual(2.5);
    await page.mouse.move(cx, cy);
    await wheel(page, 10, 400);
    expect(await scaleOf(page)).toBeLessThan(0.3);
    expect(await scaleOf(page)).toBeGreaterThanOrEqual(0.25);
    await page.getByTestId("tree-zoom-out").click();
    expect(await scaleOf(page)).toBeGreaterThanOrEqual(0.25);
    // Keys: + zooms in, 0 fits.
    await page.locator('[data-node-id][tabindex="0"]').focus();
    const small = await scaleOf(page);
    await page.keyboard.press("+");
    expect(await scaleOf(page)).toBeGreaterThan(small);
    await page.keyboard.press("0");
    expect(await scaleOf(page)).toBeLessThan(1);
  });

  test("allocate, reload, reset round-trip through the save (R-22.2, R-22.4)", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("/");
    await expect(page.getByTestId("start-play")).toBeVisible({ timeout: 60_000 });
    await seed(page, false);
    await openCamp(page);
    await page.getByTestId("tab-tree").click();
    await page.getByTestId("tree-class-warrior").click();
    await expect(page.getByTestId("tree-points")).toContainText("0 / 24");
    await page.getByTestId("tree-node-warrior_mossguard_b1").click();
    await page.getByTestId("tree-allocate").click();
    await expect(page.getByTestId("tree-node-warrior_mossguard_b1")).toHaveAttribute(
      "data-state",
      "allocated",
    );
    await expect(page.getByTestId("tree-points")).toContainText("1 / 24");
    await page.reload();
    await expect(page.getByTestId("start-play")).toBeVisible({ timeout: 60_000 });
    await openCamp(page);
    await page.getByTestId("tab-tree").click();
    await page.getByTestId("tree-class-warrior").click();
    await expect(page.getByTestId("tree-node-warrior_mossguard_b1")).toHaveAttribute(
      "data-state",
      "allocated",
    );
    await page.getByTestId("tree-respec").click();
    await page.getByTestId("confirm-danger").click();
    await expect(page.getByTestId("tree-points")).toContainText("0 / 24");
    await expect(page.getByTestId("tree-node-warrior_mossguard_b1")).toHaveAttribute(
      "data-state",
      "allocatable",
    );
  });
});
