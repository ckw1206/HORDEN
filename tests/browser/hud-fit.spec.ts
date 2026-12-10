import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";
import { openCamp, beginRunFromCamp } from "./p2-flow";

/**
 * `@HudFit` — the run HUD holds together at every UI scale (`08` §6.5, §13; R-28.13's narrow
 * layout): at a short window, at the `08` §13 floor and at 1280×720, in English and in zh-Hant.
 * No label of two or more CJK characters stacks one character per line, and the health, level,
 * XP, timer and wave readouts each sit on one line. The top-left and top-right corners never
 * overlap each other or the bottom row, no HUD element leaves the viewport, and with a phased boss
 * on the field (and an Enraged tag in its head row) every part of the boss window, its phase pips
 * included, lies inside it and meets neither corner nor the bottom row (`08` §6.5, §6.6). A
 * window too short for the chosen UI scale applies the largest step that fits; each case checks
 * the applied scale against a literal table and measures at it (`08` §11.1). The run's Essence
 * and gold are not on the HUD: at seven digits they read whole in the pause menu's Run so far
 * (`08` §6.2 H8, H8g).
 *
 * In the pause test, Essence reaches seven digits through the dev admin's `giveEssence`. The
 * boss comes from the admin's `spawnBoss`; enrage has no admin command, so an Enraged tag is put in the boss head row
 * in the page, with the locale's word, while the boss is measured.
 *
 *     pnpm exec playwright test tests/browser/hud-fit.spec.ts --project=chromium
 *
 * Screenshots go to `artifacts/hud-fit/` (gitignored).
 */

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/hud-fit");
const VIEWPORTS = [
  { width: 1000, height: 470 },
  { width: 960, height: 540 },
  { width: 1280, height: 720 },
] as const;
const LOCALES = ["en-US", "zh-Hant-TW"] as const;
const SCALES = ["0.8", "1", "1.25", "1.5"] as const;
/**
 * The scale each viewport applies for each chosen scale (`08` §11.1): a 470px window caps at ×1,
 * a 540px window at ×1.25, a 720px window applies every step.
 */
const APPLIED: Record<string, Record<(typeof SCALES)[number], string>> = {
  "1000x470": { "0.8": "0.8", "1": "1", "1.25": "1", "1.5": "1" },
  "960x540": { "0.8": "0.8", "1": "1", "1.25": "1.25", "1.5": "1.25" },
  "1280x720": { "0.8": "0.8", "1": "1", "1.25": "1.25", "1.5": "1.5" },
};
const BIG = 9_999_999;
const BOSS = "finalboss_rootheart";
const ENRAGED: Record<(typeof LOCALES)[number], string> = {
  "en-US": "Enraged",
  "zh-Hant-TW": "狂暴",
};

/**
 * The HUD's own text: a label of two or more CJK characters is at least 1.8 of its characters
 * wide (so never one character per line), and each numeric readout lies on one line box.
 */
function measureText(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const hud = document.querySelector('[data-testid="hud"]');
    if (hud === null) return ["hud: missing"];
    // Visible text only: a visually hidden label is a 1px box, 1.5px at the largest UI scale.
    const shown = (t: Node): boolean => {
      const r = t.parentElement?.getBoundingClientRect();
      return (t.textContent ?? "").trim() !== "" && r !== undefined && r.width > 4 && r.height > 4;
    };
    const textNodes = (el: Element): Node[] => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const nodes: Node[] = [];
      for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
        if (shown(n)) nodes.push(n);
      }
      return nodes;
    };
    const cjk = /[㐀-鿿豈-﫿]/g;
    for (const n of textNodes(hud)) {
      const raw = n.textContent ?? "";
      if ((raw.match(cjk) ?? []).length < 2) continue;
      const first = raw.search(cjk);
      const one = document.createRange();
      one.setStart(n, first);
      one.setEnd(n, first + 1);
      const em = one.getBoundingClientRect().width;
      const all = document.createRange();
      all.selectNodeContents(n);
      const w = all.getBoundingClientRect().width;
      if (w < 1.8 * em) {
        out.push(`"${raw.trim()}" is ${w.toFixed(1)}px wide at ${em.toFixed(1)}px a character`);
      }
    }
    const readouts: [string, string][] = [
      ["health", '[data-testid="hud-hp-text"]'],
      ["level", '[data-testid="hud-level"]'],
      ["xp", '[data-testid="hud-xp-text"]'],
      ["timer", '[data-testid="hud-timer"]'],
      ["wave", ".hz-wave-count"],
    ];
    for (const [name, sel] of readouts) {
      const el = hud.querySelector(sel);
      if (el === null) {
        out.push(`${name}: missing`);
        continue;
      }
      const tops = new Set<number>();
      for (const n of textNodes(el)) {
        const range = document.createRange();
        range.selectNodeContents(n);
        for (const q of range.getClientRects()) if (q.width > 0) tops.add(Math.round(q.top));
      }
      if (tops.size !== 1) {
        out.push(`${name} "${(el.textContent ?? "").trim()}" on ${tops.size} lines`);
      }
    }
    return out;
  });
}

/**
 * The HUD's layout as a whole: the two top windows apart, every HUD element inside the viewport,
 * and every part of the boss window inside it, an Enraged tag included. The HUD sits in a fixed
 * root under an `overflow:hidden` page, so it can never make the page scroll; an element past the
 * viewport is what a sideways overflow looks like here.
 */
function measureLayout(page: Page, enraged: string): Promise<string[]> {
  return page.evaluate((enragedText) => {
    const out: string[] = [];
    const hit = (a: DOMRect, b: DOMRect): boolean =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
    const tl = document.querySelector(".hz-hud-top-left")?.getBoundingClientRect();
    const tr = document.querySelector(".hz-hud-top-right")?.getBoundingClientRect();
    if (tl === undefined || tr === undefined) out.push("top windows: missing");
    else if (hit(tl, tr)) {
      out.push(
        `top windows overlap: left ends ${tl.right.toFixed(1)}, right starts ${tr.left.toFixed(1)}`,
      );
    }
    const dock = document.querySelector('[data-testid="hud-dock"]')?.getBoundingClientRect();
    for (const [name, r] of [
      ["top-left", tl],
      ["top-right", tr],
    ] as const) {
      if (r !== undefined && dock !== undefined && hit(r, dock)) {
        out.push(
          `${name} window overlaps the dock: ends ${r.bottom.toFixed(1)}, dock starts ${dock.top.toFixed(1)}`,
        );
      }
    }
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    for (const el of document.querySelectorAll('[data-testid="hud"] *')) {
      const box = el.getBoundingClientRect();
      if (box.width === 0 && box.height === 0) continue;
      // What shows is the box cut by every clipping ancestor: the minimap's walls are larger
      // than its round face, which clips them.
      let left = box.left;
      let right = box.right;
      let top = box.top;
      let bottom = box.bottom;
      for (let a = el.parentElement; a !== null; a = a.parentElement) {
        const o = getComputedStyle(a);
        if (o.overflowX === "visible" && o.overflowY === "visible") continue;
        const c = a.getBoundingClientRect();
        left = Math.max(left, c.left);
        right = Math.min(right, c.right);
        top = Math.max(top, c.top);
        bottom = Math.min(bottom, c.bottom);
      }
      if (right <= left || bottom <= top) continue;
      const over = Math.max(-left, right - vw, -top, bottom - vh);
      if (over > 0.5)
        out.push(
          `${el.getAttribute("class") ?? el.tagName} leaves the viewport by ${over.toFixed(1)}px`,
        );
    }
    const boss = document.querySelector('[data-testid="hud-boss"]');
    if (boss === null) return [...out, "boss: missing"];
    let tag: Element | null = null;
    if (boss.querySelector('[data-testid="hud-boss-enraged"]') === null) {
      tag = document.createElement("span");
      tag.className = "hz-tag hz-boss-enraged";
      tag.textContent = enragedText;
      boss.querySelector('[data-testid="hud-boss-phase"]')?.before(tag);
    }
    const box = boss.getBoundingClientRect();
    for (const [name, r] of [
      ["top-left window", tl],
      ["top-right window", tr],
      ["dock", dock],
    ] as const) {
      if (r !== undefined && hit(box, r)) {
        const w = Math.min(box.right, r.right) - Math.max(box.left, r.left);
        const h = Math.min(box.bottom, r.bottom) - Math.max(box.top, r.top);
        out.push(`boss window overlaps the ${name} by ${w.toFixed(1)}x${h.toFixed(1)}px`);
      }
    }
    for (const el of boss.querySelectorAll("*")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      const over = Math.max(
        box.left - r.left,
        r.right - box.right,
        box.top - r.top,
        r.bottom - box.bottom,
      );
      if (over > 0.5) {
        const name = el.getAttribute("data-testid") ?? el.getAttribute("class") ?? el.tagName;
        out.push(`boss ${name} leaves the boss window by ${over.toFixed(1)}px`);
      }
    }
    if (boss.scrollWidth > boss.clientWidth + 1)
      out.push(`boss ${boss.scrollWidth}>${boss.clientWidth}`);
    tag?.remove();
    return out;
  }, enraged);
}

async function setHidden(page: Page, hidden: boolean): Promise<void> {
  await page.evaluate((value) => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => value });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
}

async function pause(page: Page): Promise<void> {
  // The run pauses the way a hidden page does (`R-14.5`), as the p2 gate pauses it.
  await expect
    .poll(
      async () => {
        // A level-up holds the run in its own overlay; take the first card so Pause can open.
        const card = page.getByTestId("level-up-card-0");
        if (await card.isVisible()) await card.click();
        await setHidden(page, true);
        const paused = await page.getByTestId("pause-menu").count();
        await setHidden(page, false);
        return paused;
      },
      { timeout: 20_000, message: "the hidden page pauses" },
    )
    .toBe(1);
}

async function setUiScale(page: Page, scale: string): Promise<void> {
  await pause(page);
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
}

for (const locale of LOCALES) {
  test(`@HudFit the HUD holds together at every UI scale in ${locale}`, async ({ page }) => {
    test.setTimeout(240_000);
    mkdirSync(OUT, { recursive: true });
    const diagnostics = collectErrors(page);
    // The run starts at the minimum supported viewport: a guarded start below the `R-1.22`
    // floor is refused, while a live run is never stopped by a resize, so each case's size is
    // set after the run is up.
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("/");
    await openCamp(page);
    await page.getByTestId("hub-locale-button").click();
    await page.getByTestId(`hub-locale-${locale}`).click();
    await beginRunFromCamp(page);
    await expect(page.getByTestId("hud")).toBeVisible({ timeout: 60_000 });
    await page.waitForFunction(
      () => (window as unknown as { __hordenAdmin?: unknown }).__hordenAdmin !== undefined,
    );
    await page.evaluate(() => {
      const act = (
        window as unknown as {
          __hordenAdmin: { actions: Record<string, (...a: unknown[]) => void> };
        }
      ).__hordenAdmin.actions;
      act["setFlag"]!("godMode", true);
      act["setFlag"]!("freezeEnemies", true);
    });
    await page.evaluate((boss) => {
      const act = (
        window as unknown as {
          __hordenAdmin: { actions: Record<string, (...a: unknown[]) => void> };
        }
      ).__hordenAdmin.actions;
      act["spawnBoss"]!(boss, 12);
    }, BOSS);
    await expect(page.getByTestId("hud-boss-pips")).toBeVisible({ timeout: 20_000 });

    const failures: string[] = [];
    for (const scale of SCALES) {
      await setUiScale(page, scale);
      for (const viewport of VIEWPORTS) {
        await page.setViewportSize(viewport);
        await page.evaluate(
          () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
        );
        // A window too short for the chosen scale applies the largest step that fits (`08` §11.1).
        const applied = APPLIED[`${viewport.width}x${viewport.height}`]![scale];
        await expect(page.getByTestId("run-ui")).toHaveAttribute(
          "style",
          new RegExp(`--hz-ui-scale:\\s*${applied.replace(".", "\\.")}(;|$)`),
        );
        const where = `${locale} ${viewport.width}x${viewport.height} scale ${scale} (applied ${applied})`;
        const text = await measureText(page);
        const layout = await measureLayout(page, ENRAGED[locale]);
        for (const line of [...text, ...layout]) {
          failures.push(`${where}: ${line}`);
        }
        // A level-up overlay would hide the HUD in the screenshot: keep taking the first card
        // until no level-up is left on screen, as `pause` does.
        const card = page.getByTestId("level-up-card-0");
        await expect
          .poll(
            async () => {
              if (await card.isVisible()) await card.click();
              return card.count();
            },
            { timeout: 20_000, message: "the level-up overlay closes" },
          )
          .toBe(0);
        await page.screenshot({
          path: resolve(OUT, `hud-${locale}-${viewport.width}x${viewport.height}-x${scale}.png`),
        });
      }
    }
    expect(failures, "every HUD readout is whole and every piece on screen").toEqual([]);
    assertNoErrors(diagnostics);
  });
}

test("@HudFit seven-digit Essence and gold read whole in the pause menu's Run so far, not on the HUD", async ({
  page,
}) => {
  test.setTimeout(120_000);
  mkdirSync(OUT, { recursive: true });
  const diagnostics = collectErrors(page);
  await page.setViewportSize({ width: 960, height: 540 });
  await page.goto("/");
  await openCamp(page);
  await page.getByTestId("hub-locale-button").click();
  await page.getByTestId("hub-locale-zh-Hant-TW").click();
  await beginRunFromCamp(page);
  await expect(page.getByTestId("hud")).toBeVisible({ timeout: 60_000 });
  await page.waitForFunction(
    () => (window as unknown as { __hordenAdmin?: unknown }).__hordenAdmin !== undefined,
  );
  await page.evaluate((amount) => {
    const act = (
      window as unknown as {
        __hordenAdmin: { actions: Record<string, (...a: unknown[]) => void> };
      }
    ).__hordenAdmin.actions;
    act["setFlag"]!("godMode", true);
    act["setFlag"]!("freezeEnemies", true);
    act["giveEssence"]!(amount);
  }, BIG);
  await expect(page.getByTestId("hud-essence")).toHaveCount(0);
  await expect(page.getByTestId("hud-gold")).toHaveCount(0);
  await pause(page);
  await page.getByTestId("pause-tab-run").click();
  const essence = page.getByTestId("pause-stat-essence");
  await expect
    .poll(async () => ((await essence.locator("dd").textContent()) ?? "").replace(/\D/g, ""))
    .toMatch(/^\d{7,}$/);
  await expect(page.getByTestId("pause-stat-gold").locator("dd")).toHaveText(/^\d+$/);
  const cut = await page.evaluate(() => {
    const out: string[] = [];
    for (const id of ["pause-stat-essence", "pause-stat-gold"]) {
      const row = document.querySelector(`[data-testid="${id}"]`);
      const dd = row?.querySelector("dd");
      if (row === null || row === undefined || dd === null || dd === undefined) {
        out.push(`${id}: missing`);
        continue;
      }
      const range = document.createRange();
      range.selectNodeContents(dd);
      const lines = new Set([...range.getClientRects()].map((q) => Math.round(q.top))).size;
      if (lines > 1) out.push(`${id}: number on ${lines} lines`);
      const r = row.getBoundingClientRect();
      if (range.getBoundingClientRect().right > r.right + 0.5) out.push(`${id}: spills`);
    }
    return out;
  });
  expect(cut).toEqual([]);
  await page.screenshot({ path: resolve(OUT, "pause-run-so-far-zh-Hant-960x540.png") });
  assertNoErrors(diagnostics);
});
