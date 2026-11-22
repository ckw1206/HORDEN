import { test, expect, type Page } from "@playwright/test";
import { mkdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { collectErrors, assertNoErrors } from "./m0-canvas.assert";
import { beginRun } from "./p2-flow";

/**
 * `@BossModels` — the rigged boss models in the run renderer (`23` §8). The renderer is driven
 * with a synthetic snapshot holding the player and one boss on its lane (the entry point the app
 * calls each frame). The boss is first drawn as the lane's instanced placeholder; once the
 * `.glb` has loaded the model replaces it, so the frame changes. One screenshot per boss, and a
 * second per boss in a later clip, are written to `artifacts/boss-models/`.
 */

const ARTIFACTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/boss-models");

interface SceneModule {
  createRunRenderer(host: HTMLElement): {
    readonly canvas: HTMLCanvasElement;
    draw(snapshot: unknown, dtSeconds: number, input: unknown): void;
    dispose(): void;
  };
}

interface BossRun {
  renderer: ReturnType<SceneModule["createRunRenderer"]>;
  snapshot(tick: number, hp: number, telegraph: boolean): unknown;
  tick: number;
}

async function blankPage(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.route("**/", (route) => {
    void route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><title>boss</title><body style='margin:0;background:#0d0f17'>",
    });
  });
  await page.goto("/");
}

const BOSSES = [
  { id: "guardian_rootbeast", lane: 3 },
  { id: "finalboss_rootheart", lane: 13 },
] as const;

for (const boss of BOSSES) {
  test(`@BossModels ${boss.id} is drawn as its rigged model in a run`, async ({ page }) => {
    test.setTimeout(120_000);
    const diagnostics = collectErrors(page);
    await blankPage(page);
    const result = await page.evaluate(
      async ({ lane }) => {
        const url = "/src/render/scene/index.ts";
        const mod = (await import(/* @vite-ignore */ url)) as SceneModule;
        const host = document.createElement("div");
        host.id = "boss-run";
        host.style.cssText = "position:fixed;left:0;top:0;width:1280px;height:720px;";
        document.body.appendChild(host);
        const renderer = mod.createRunRenderer(host);
        const handle = (i: number): number => 2 ** 32 + i + 1;
        const snapshot = (tick: number, hp: number, telegraph: boolean) => ({
          tick,
          alpha: 1,
          entities: Float32Array.from([1, 0, 0, 0, 0, 4, 0, 2, 0, 0, 9, Math.PI, lane, 0]),
          entityHandles: Float64Array.from([handle(0), handle(1)]),
          orbValues: new Float32Array(2),
          player: { handle: handle(0), x: 0, y: 0, z: 0, rotY: 0, grounded: true },
          lockOnHandle: null,
          bosses: [{ handle: handle(1), hp, hpMax: 100, phase: 1 }],
          telegraphs: Float32Array.from(telegraph ? [0, 9, 5, 0, 1000] : [0, 0, 0, 0, 0]),
          telegraphCount: telegraph ? 1 : 0,
          bossIntro: { handle: 0, ticksLeft: 0, ticksTotal: 0 },
        });
        const probe = document.createElement("canvas");
        probe.width = renderer.canvas.width;
        probe.height = renderer.canvas.height;
        const ctx = probe.getContext("2d", { willReadFrequently: true })!;
        const read = (): Uint8ClampedArray => {
          ctx.drawImage(renderer.canvas, 0, 0);
          return ctx.getImageData(0, 0, probe.width, probe.height).data;
        };
        renderer.draw(snapshot(1, 100, false), 0, null);
        renderer.draw(snapshot(1, 100, false), 0.016, null);
        const placeholder = read();
        // Let the .glb load, then draw idle frames.
        let tick = 2;
        let changed = 0;
        for (let wait = 0; wait < 100 && changed < 2000; wait += 1) {
          await new Promise((r) => setTimeout(r, 100));
          for (let i = 0; i < 6; i += 1) renderer.draw(snapshot(tick++, 100, false), 0.016, null);
          const now = read();
          changed = 0;
          for (let i = 0; i < now.length; i += 4) {
            if (
              Math.abs(now[i]! - placeholder[i]!) + Math.abs(now[i + 1]! - placeholder[i + 1]!) >
              60
            )
              changed += 1;
          }
        }
        (window as unknown as { __bossRun: unknown }).__bossRun = { renderer, snapshot, tick };
        return { changed };
      },
      { lane: boss.lane },
    );
    expect(result.changed, "the model must replace the placeholder").toBeGreaterThan(2000);
    mkdirSync(ARTIFACTS, { recursive: true });
    const idle = resolve(ARTIFACTS, `${boss.id}-idle.png`);
    await page.locator("#boss-run").screenshot({ path: idle });
    expect(statSync(idle).size).toBeGreaterThan(0);

    // A telegraph near the boss: the windup clip (about half a second in).
    await page.evaluate(() => {
      const run = (window as unknown as { __bossRun: BossRun }).__bossRun;
      for (let i = 0; i < 36; i += 1)
        run.renderer.draw(run.snapshot(run.tick + i, 100, true), 0.016, null);
    });
    const windup = resolve(ARTIFACTS, `${boss.id}-windup.png`);
    await page.locator("#boss-run").screenshot({ path: windup });
    expect(statSync(windup).size).toBeGreaterThan(0);
    assertNoErrors(diagnostics);
  });
}

interface AdminHandle {
  actions: Record<string, (...a: unknown[]) => void>;
  state(): { readout: { enemies: number; render: { enemiesDrawn: number } } };
}

/**
 * Two bosses alive in one run, as when a Survival boss comes due while the last one still lives
 * (`R-1.12`). Each must be drawn as its own rigged model: an instanced placeholder boss counts in
 * `enemiesDrawn` (`09` §11.9), so with no other enemy left the two counts differ by exactly the
 * two boss rows. The screenshot is written to `tmp/second-boss.png`.
 */
test("@BossModels a second boss alive beside the first is drawn as its own rigged model", async ({
  page,
}) => {
  test.setTimeout(180_000);
  const diagnostics = collectErrors(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.addInitScript(() => localStorage.clear());
  await page.goto("/");
  await beginRun(page);
  await page.waitForFunction(
    () => (window as unknown as { __hordenAdmin?: unknown }).__hordenAdmin !== undefined,
  );
  await page.evaluate(() => {
    const act = (window as unknown as { __hordenAdmin: AdminHandle }).__hordenAdmin.actions;
    act["setFlag"]!("godMode", true);
    act["setFlag"]!("freezeEnemies", true);
    act["spawnBoss"]!("guardian_rootbeast", 24);
    act["spawnBoss"]!("finalboss_rootheart", 9);
  });
  const placeholders = (): Promise<number> =>
    page.evaluate(() => {
      const admin = (window as unknown as { __hordenAdmin: AdminHandle }).__hordenAdmin;
      admin.actions["killAll"]!();
      const { enemies, render } = admin.state().readout;
      // Two boss rows on the field, neither drawn as an instanced placeholder.
      return enemies === 2 ? render.enemiesDrawn : -1;
    });
  await expect.poll(placeholders, { timeout: 60_000, intervals: [250] }).toBe(0);
  // A lane whose model is still loading is also held at zero size: the count must stay at zero
  // once every model has had time to load.
  await page.waitForTimeout(4_000);
  await expect.poll(placeholders, { timeout: 20_000, intervals: [250] }).toBe(0);
  // Close any level-up overlay so the screenshot shows the field.
  const card = page.getByTestId("level-up-card-0");
  if (await card.isVisible()) await card.click();
  mkdirSync(resolve(ARTIFACTS, "../../tmp"), { recursive: true });
  const shot = resolve(ARTIFACTS, "../../tmp/second-boss.png");
  await page.screenshot({ path: shot });
  expect(statSync(shot).size).toBeGreaterThan(0);
  assertNoErrors(diagnostics);
});
