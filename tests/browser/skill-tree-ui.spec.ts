import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { SKILL_TREE_DEFS, nodeCost } from "@/content/skill-trees";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";
import { openCamp } from "./p2-flow";

/**
 * `@P22-tree-ui` — the redesigned Skill Tree in a real browser (`08` §16.3, `21` §8;
 * R-22.13, R-22.4, R-22.10, R-22.11). For each class, at 1280×720 and a phone viewport: the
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
  skillTrees: {
    byClass: Record<string, { allocated: Record<string, number>; essenceSpent: number }>;
  };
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
            if (!order.includes(next) && byId.get(next)?.kind !== "keystone") order.push(next);
          }
        }
        // One rank of each of the first nodes in breadth-first order: connected, every direction touched.
        const allocated: Record<string, number> = {};
        let spent = 0;
        if (allocate) {
          order.slice(1, 1 + (count as number)).forEach((id, held) => {
            allocated[id] = 1;
            spent += trees.nodeCost((byId.get(id) as { kind: string }).kind, held);
          });
        }
        doc.skillTrees.byClass[tree.classId] = {
          allocated: Object.fromEntries(
            Object.keys(allocated)
              .sort()
              .map((id) => [id, 1]),
          ),
          essenceSpent: spent,
        };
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

interface R {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
interface Geometry {
  view: R;
  nodes: (R & { id: string; selected: boolean })[];
  controls: Record<string, R>;
}

/** Every node's box (body ring plus rank counter), the viewport and the controls, in page px. */
async function geometry(page: Page): Promise<Geometry> {
  return page.evaluate(() => {
    const rect = (el: Element): R => {
      const b = el.getBoundingClientRect();
      return { x0: b.left, y0: b.top, x1: b.right, y1: b.bottom };
    };
    const scale = Number(
      document.querySelector('[data-testid="tree-camera"]')?.getAttribute("data-scale") ?? "1",
    );
    const ring = 6 * scale;
    const nodes = [...document.querySelectorAll('[data-testid^="tree-node-"]')].map((g) => {
      const parts = [g.querySelector(".tn-body"), g.querySelector(".tn-rank")].filter(
        (e): e is Element => e !== null,
      );
      const rs = parts.map(rect);
      return {
        id: g.getAttribute("data-node-id") ?? "",
        selected: g.getAttribute("data-selected") === "true",
        x0: Math.min(...rs.map((r) => r.x0)) - ring,
        y0: Math.min(...rs.map((r) => r.y0)) - ring,
        x1: Math.max(...rs.map((r) => r.x1)) + ring,
        y1: Math.max(...rs.map((r) => r.y1)) + ring,
      };
    });
    const controls: Record<string, R> = {};
    for (const id of ["tree-zoom", "tree-hint"]) {
      const el = document.querySelector(`[data-testid="${id}"]`);
      if (el !== null && getComputedStyle(el).display !== "none") controls[id] = rect(el);
    }
    const viewEl = document.querySelector('[data-testid="tree-viewport"]') as Element;
    return { view: rect(viewEl), nodes, controls };
  });
}

const hits = (a: R, b: R): boolean => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
const inside = (a: R, v: R): boolean =>
  a.x0 >= v.x0 - 1 && a.y0 >= v.y0 - 1 && a.x1 <= v.x1 + 1 && a.y1 <= v.y1 + 1;
/** Nodes partly but not wholly inside the viewport: boxes cut by its edge. */
const cutNodes = (g: Geometry): string[] =>
  g.nodes.filter((n) => hits(n, g.view) && !inside(n, g.view)).map((n) => n.id);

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
        const bloom = page.locator('[data-testid^="tree-node-"][data-kind="skill"]').first();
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
          .locator('[data-testid^="tree-node-"][data-kind="keystone"]')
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

  test("allocate, reload, reset round-trip through the save (R-22.13, R-22.4)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("/");
    await expect(page.getByTestId("start-play")).toBeVisible({ timeout: 60_000 });
    await seed(page, false);
    await openCamp(page);
    await page.getByTestId("tab-tree").click();
    await page.getByTestId("tree-class-warrior").click();
    await expect(page.getByTestId("tree-points")).toContainText("0 / 50");
    await page.getByTestId("tree-node-warrior_mossguard_t1").click();
    await page.getByTestId("tree-allocate").click();
    await expect(page.getByTestId("tree-node-warrior_mossguard_t1")).toHaveAttribute(
      "data-state",
      "allocated",
    );
    await expect(page.getByTestId("tree-points")).toContainText("1 / 50");
    await page.reload();
    await expect(page.getByTestId("start-play")).toBeVisible({ timeout: 60_000 });
    await openCamp(page);
    await page.getByTestId("tab-tree").click();
    await page.getByTestId("tree-class-warrior").click();
    await expect(page.getByTestId("tree-node-warrior_mossguard_t1")).toHaveAttribute(
      "data-state",
      "allocated",
    );
    await page.getByTestId("tree-respec").click();
    await page.getByTestId("confirm-danger").click();
    await expect(page.getByTestId("tree-points")).toContainText("0 / 50");
    await expect(page.getByTestId("tree-node-warrior_mossguard_t1")).toHaveAttribute(
      "data-state",
      "allocatable",
    );
  });

  test("rank 3 waits for 8 points in its direction, then is bought at its price (R-22.21)", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("/");
    await expect(page.getByTestId("start-play")).toBeVisible({ timeout: 60_000 });
    await seed(page, false);
    await openCamp(page);
    await page.getByTestId("tab-tree").click();
    await page.getByTestId("tree-class-warrior").click();
    const buy = async (id: string, points: number): Promise<void> => {
      await page.getByTestId(`tree-node-${id}`).click();
      await page.getByTestId("tree-allocate").click();
      await expect(page.getByTestId("tree-points")).toContainText(`${points} / 50`);
    };
    const T1 = "warrior_mossguard_t1";
    const seven = [T1, T1, "warrior_mossguard_t2", "warrior_mossguard_t2"];
    seven.push("warrior_mossguard_sig", "warrior_mossguard_a1", "warrior_mossguard_a1");
    for (let i = 0; i < seven.length; i++) await buy(seven[i] as string, i + 1);
    await page.getByTestId(`tree-node-${T1}`).click();
    await expect(page.getByTestId("tree-card-rank")).toContainText("2/4");
    await expect(page.getByTestId("tree-allocate")).toBeDisabled();
    await expect(page.getByTestId("tree-allocate")).toHaveText("Needs 8 points in this direction");
    await buy("warrior_mossguard_b1", 8);
    await page.getByTestId(`tree-node-${T1}`).click();
    // R-22.14, R-22.21: rank 3 of T1 with 8 points held, from the same cost function the UI reads.
    const t1Kind = SKILL_TREE_DEFS.flatMap((t) => t.nodes).find((n) => n.id === T1)!.kind;
    const rank3Price = nodeCost(t1Kind, 8, 3);
    await expect(page.getByTestId("tree-card-price")).toContainText(String(rank3Price));
    await expect(page.getByTestId("tree-allocate")).toBeEnabled();
    await page.getByTestId("tree-allocate").click();
    await expect(page.getByTestId("tree-points")).toContainText("9 / 50");
    await expect(page.getByTestId("tree-card-rank")).toContainText("3/4");
    await expect(page.getByTestId(`tree-rank-${T1}`)).toHaveText("3/4");
    await page.screenshot({ path: resolve(OUT, "tree-rank3.png") });
  });

  test("a lane header is drawn whole or not at all, on a phone too", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openTree(page);
    const view = (await page.getByTestId("tree-viewport").boundingBox()) as {
      x: number;
      y: number;
      width: number;
      height: number;
    };
    for (let step = 0; step < 4; step++) {
      for (let lane = 0; lane < 3; lane++) {
        const header = page.getByTestId(`tree-lane-${lane}`);
        // A phone shows one direction at a time: only the picked lane has a header.
        expect(await header.count()).toBe(lane === 0 ? 1 : 0);
        if (lane !== 0) continue;
        const hidden = await header.evaluate((el) => getComputedStyle(el).visibility === "hidden");
        if (hidden) continue;
        const box = (await header.boundingBox()) as {
          x: number;
          y: number;
          width: number;
          height: number;
        };
        expect(box.x).toBeGreaterThanOrEqual(view.x - 1);
        expect(box.y).toBeGreaterThanOrEqual(view.y - 1);
        expect(box.x + box.width).toBeLessThanOrEqual(view.x + view.width + 1);
        expect(box.y + box.height).toBeLessThanOrEqual(view.y + view.height + 1);
      }
      // Pan sideways and check again: whatever is shown stays whole.
      await page.mouse.move(view.x + 100, view.y + 100);
      await page.mouse.down();
      await page.mouse.move(view.x + 40 - step * 10, view.y + 100, { steps: 4 });
      await page.mouse.up();
    }
  });

  test("a phone shows one direction at a time and the tabs switch it", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openTree(page);
    await expect(page.getByTestId("tree-lane-chip-0")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("tree-lane-0")).toHaveCount(1);
    await page.getByTestId("tree-lane-chip-1").click();
    await expect(page.getByTestId("tree-lane-chip-1")).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByTestId("tree-lane-1")).toHaveCount(1);
    await expect(page.getByTestId("tree-lane-0")).toHaveCount(0);
  });

  test("desktop default: controls clear of every node, no node cut, fit shows all", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 1280, height: 720 });
    await openTree(page);
    for (const cls of CLASSES) {
      await page.getByTestId(`tree-class-${cls}`).click();
      await expect(page.getByTestId(`tree-class-${cls}`)).toHaveAttribute("aria-pressed", "true");
      await page.waitForTimeout(200);
      const g = await geometry(page);
      expect(Object.keys(g.controls).sort()).toEqual(["tree-hint", "tree-zoom"]);
      for (const [name, c] of Object.entries(g.controls)) {
        expect(g.nodes.filter((n) => hits(n, c)).map((n) => `${cls}:${name}:${n.id}`)).toEqual([]);
        expect(hits(c, g.view) ? `${cls}:${name} over the field` : "").toBe("");
      }
      expect(cutNodes(g).map((id) => `${cls}:${id}`)).toEqual([]);
      await page.getByTestId("tree-zoom-fit").click();
      await page.waitForTimeout(200);
      const all = await geometry(page);
      expect(all.nodes.filter((n) => !inside(n, all.view)).map((n) => `${cls}:${n.id}`)).toEqual(
        [],
      );
    }
  });

  test("phone default: the lane's start and the selected node are wholly in view, also after a switch", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 390, height: 844 });
    await openTree(page);
    for (const cls of CLASSES) {
      await page.getByTestId(`tree-class-${cls}`).click();
      await expect(page.getByTestId(`tree-class-${cls}`)).toHaveAttribute("aria-pressed", "true");
      for (const lane of [0, 1, 2]) {
        await page.getByTestId(`tree-lane-chip-${lane}`).click();
        await expect(page.getByTestId(`tree-lane-${lane}`)).toHaveCount(1);
        await page.waitForTimeout(200);
        const g = await geometry(page);
        const root = g.nodes.find((n) => n.selected);
        expect(root, `${cls} lane ${lane} selection`).toBeDefined();
        expect(inside(root as R, g.view), `${cls} lane ${lane} selected node`).toBe(true);
        const startBox = g.nodes.find((n) => n.id.endsWith("_start"));
        expect(startBox, `${cls} start`).toBeDefined();
        expect(inside(startBox as R, g.view), `${cls} lane ${lane} start`).toBe(true);
        const hd = await page.getByTestId(`tree-lane-${lane}`).boundingBox();
        const v = await page.getByTestId("tree-viewport").boundingBox();
        expect(hd && v && hd.y >= v.y - 1 && hd.y + hd.height <= v.y + v.height + 1).toBe(true);
      }
      // Selecting a node pans so that node is wholly inside.
      await page.getByTestId("tree-zoom-in").click();
      await page.getByTestId("tree-zoom-in").click();
      const next = page.locator('[data-testid^="tree-node-"][data-kind="keystone"]').first();
      if ((await next.count()) > 0) {
        await next.evaluate((el) => el.dispatchEvent(new MouseEvent("click", { bubbles: true })));
        await page.waitForTimeout(200);
        const g = await geometry(page);
        const sel = g.nodes.find((n) => n.selected);
        expect(sel && inside(sel, g.view)).toBe(true);
      }
    }
  });
});
