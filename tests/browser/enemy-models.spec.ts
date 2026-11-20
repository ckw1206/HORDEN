import { test, expect, type Page } from "@playwright/test";
import { mkdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { MESH_KIND } from "@/core/contracts";
import { ENEMY_MODEL_FILES } from "@/render/models";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";
import { beginRun } from "./p2-flow";

/**
 * `@EnemyModels` — the rigged horde models in the game (`23` §8.1, R-27.17 to R-27.19).
 *
 * Line-ups: the run renderer is driven with a synthetic snapshot of the player and one enemy,
 * turned to face the camera (front) and turned a third of the way round (three-quarter), once for
 * every horde lane, then a clip row for one lane (idle, a walking pose, the hit, the attack
 * wind-up at its end, the death ghost). Gameplay distance: a real run on the dev server, with the
 * dev admin overlay spawning each kind at 8 m. Screenshots go to `artifacts/rigged-enemies/`:
 *
 *     pnpm exec playwright test tests/browser/enemy-models.spec.ts --project=chromium --workers=1
 */

const ARTIFACTS = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../artifacts/rigged-enemies",
);
/** The part of the 1280 x 720 frame the line-up enemy stands in (it is turned to the right of the player). */
const LINEUP_CLIP = { x: 400, y: 190, width: 520, height: 300 };
const LANES = Object.keys(ENEMY_MODEL_FILES).map(Number);

interface Row {
  readonly lane: number;
  readonly x: number;
  readonly z: number;
  readonly rotY: number;
}

interface SceneModule {
  createRunRenderer(host: HTMLElement): {
    readonly canvas: HTMLCanvasElement;
    draw(snapshot: unknown, dtSeconds: number, input: unknown): void;
    flashHit?(handle: number, info: unknown): void;
    dispose(): void;
  };
}

async function blankPage(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.route("**/", (route) => {
    void route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><title>enemies</title><body style='margin:0;background:#0d0f17'>",
    });
  });
  await page.goto("/");
}

/** Mount the run renderer once and expose `show(rows, frames)` that draws a scene and waits. */
async function mount(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const url = "/src/render/scene/index.ts";
    const mod = (await import(/* @vite-ignore */ url)) as SceneModule;
    const host = document.createElement("div");
    host.id = "enemy-run";
    host.style.cssText = "position:fixed;left:0;top:0;width:1280px;height:720px;";
    document.body.appendChild(host);
    const renderer = mod.createRunRenderer(host);
    let salt = 0;
    const handle = (i: number): number => 2 ** 32 + salt * 64 + i + 1;
    let tick = 1;
    const snapshot = (rows: readonly Row[], attack: number) => {
      const entities = new Float32Array((rows.length + 1) * 7);
      entities.set([1, 0, 0, 0, 0, 4, 0], 0);
      const handles = new Float64Array(rows.length + 1);
      handles[0] = handle(0);
      rows.forEach((r, i) => {
        entities.set([2 + i, r.x, 0, r.z, r.rotY, r.lane, 0], (i + 1) * 7);
        handles[i + 1] = handle(i + 1);
      });
      return {
        tick,
        alpha: 1,
        entities,
        entityHandles: handles,
        orbValues: new Float32Array(rows.length + 1),
        player: { handle: handle(0), x: 0, y: 0, z: 0, rotY: 0, grounded: true },
        lockOnHandle: null,
        bosses: [],
        telegraphs: new Float32Array(5),
        telegraphCount: 0,
        bossIntro: { handle: 0, ticksLeft: 0, ticksTotal: 0 },
        attackRows:
          attack >= 0
            ? Float32Array.from([
                1,
                tick + 1 - 100 * attack,
                tick + 101 - 100 * attack,
                0,
                0,
                0,
                0,
                0,
              ])
            : undefined,
        attackKeys: attack >= 0 ? ["tlg_melee_arc"] : undefined,
        attackCount: attack >= 0 ? 1 : 0,
      };
    };
    (window as unknown as { __enemyRun: unknown }).__enemyRun = {
      renderer,
      draw(rows: readonly Row[], frames: number, dt: number, attack = -1): void {
        for (let i = 0; i < frames; i += 1) {
          tick += 1;
          renderer.draw(snapshot(rows, attack) as never, dt, null);
        }
      },
      /** A new set of entities: headings follow movement, so a row that is moved keeps its old turn. */
      fresh(): void {
        salt += 1;
      },
      handleOf: handle,
      hit(): void {
        renderer.flashHit?.(handle(1), { tier: "normal", amount: 1, crit: false } as never);
      },
    };
  });
}

const fresh = (page: Page) =>
  page.evaluate(() => (window as unknown as { __enemyRun: { fresh(): void } }).__enemyRun.fresh());

const draw = (page: Page, rows: readonly Row[], frames: number, dt = 0.016, attack = -1) =>
  page.evaluate(
    ({ rows, frames, dt, attack }) =>
      (
        window as unknown as {
          __enemyRun: { draw(r: readonly Row[], f: number, d: number, a: number): void };
        }
      ).__enemyRun.draw(rows, frames, dt, attack),
    { rows, frames, dt, attack },
  );

test.describe("@EnemyModels", () => {
  test.use({ deviceScaleFactor: 2 });

  test("line-up of every horde lane, front and three-quarter, in the game renderer", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const errors = collectErrors(page);
    mkdirSync(ARTIFACTS, { recursive: true });
    await blankPage(page);
    await mount(page);
    // Draw until every lane has loaded: the rows are hidden while a model loads, so the first
    // frames are empty and the last are not.
    const all = LANES.map((lane, i) => ({ lane, x: -9 + i * 2.4, z: 6, rotY: Math.PI }));
    let visible = 0;
    for (let wait = 0; wait < 120 && visible < 30_000; wait += 1) {
      await page.waitForTimeout(100);
      await draw(page, all, 4);
      visible = await page.evaluate(() => {
        const host = document.getElementById("enemy-run")!;
        const c = host.querySelector("canvas")!;
        const probe = document.createElement("canvas");
        probe.width = c.width;
        probe.height = c.height;
        const ctx = probe.getContext("2d", { willReadFrequently: true })!;
        ctx.drawImage(c, 0, 0);
        const d = ctx.getImageData(0, 0, probe.width, probe.height).data;
        let ink = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i]! + d[i + 1]! + d[i + 2]! < 40) ink += 1;
        return ink;
      });
    }
    expect(visible, "the outline hulls of the loaded models are drawn").toBeGreaterThan(30_000);

    for (const lane of LANES) {
      const id = ENEMY_MODEL_FILES[lane as keyof typeof ENEMY_MODEL_FILES]!.file;
      for (const [view, rotY] of [
        ["front", Math.PI],
        ["three-quarter", Math.PI - 0.9],
      ] as const) {
        await fresh(page);
        await draw(page, [{ lane, x: 1.3, z: 3.0, rotY }], 40);
        const path = resolve(ARTIFACTS, `lineup-${id}-${view}.png`);
        await page.screenshot({ path, clip: LINEUP_CLIP });
        expect(statSync(path).size).toBeGreaterThan(20_000);
      }
    }
    assertNoErrors(errors);
  });

  test("one lane through its clips: idle, walking, hit, the attack wind-up, death", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const errors = collectErrors(page);
    mkdirSync(ARTIFACTS, { recursive: true });
    await blankPage(page);
    await mount(page);
    const lane = MESH_KIND.ENEMY_BASIC;
    const at = (z: number): Row[] => [{ lane, x: 1.3, z, rotY: Math.PI - 0.5 }];
    for (let wait = 0; wait < 60; wait += 1) {
      await page.waitForTimeout(100);
      await draw(page, at(3), 4);
    }
    const shoot = async (name: string): Promise<void> => {
      await page.screenshot({ path: resolve(ARTIFACTS, `clips-${name}.png`), clip: LINEUP_CLIP });
    };
    // A fresh entity for each stage: a heading follows movement and a hit or wind-up is per entity.
    const stage = async (): Promise<void> => {
      await fresh(page);
      await draw(page, at(3), 40);
    };
    await stage();
    await shoot("idle");
    // Walking toward the camera along the row's own line: the walk phase advances with distance.
    await stage();
    for (let i = 0; i < 90; i += 1) await draw(page, at(7 - i * 0.04), 1);
    await shoot("walk-a");
    for (let i = 0; i < 8; i += 1) await draw(page, at(3.4 - i * 0.03), 1);
    await shoot("walk-b");
    await stage();
    await page.evaluate(() =>
      (window as unknown as { __enemyRun: { hit(): void } }).__enemyRun.hit(),
    );
    await draw(page, at(3), 4);
    await shoot("hit");
    await stage();
    await draw(page, at(3), 1, 0.016, 0.3);
    await shoot("attack-early");
    await draw(page, at(3), 1, 0.016, 0.6);
    await shoot("attack-mid");
    await draw(page, at(3), 1, 0.016, 0.95);
    await shoot("attack-late");
    // Death: the ghost of R-28.2 plays the death clip over its life.
    await stage();
    await page.evaluate(() => {
      const run = (
        window as unknown as {
          __enemyRun: { renderer: { impact?(i: unknown): void }; handleOf(i: number): number };
        }
      ).__enemyRun;
      run.renderer.impact?.({ cause: 0, handle: run.handleOf(1), self: false });
    });
    for (const [frames, name] of [
      [4, "death-1"],
      [6, "death-2"],
      [5, "death-3"],
    ] as const) {
      await draw(page, [], frames);
      await shoot(name);
    }
    assertNoErrors(errors);
  });

  test("gameplay distance in a real run: each kind spawned at 8 m, and a mixed crowd", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const errors = collectErrors(page);
    mkdirSync(ARTIFACTS, { recursive: true });
    await page.addInitScript(() => localStorage.clear());
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("/");
    await beginRun(page);
    await page.waitForFunction(
      () => (window as unknown as { __hordenAdmin?: unknown }).__hordenAdmin !== undefined,
    );
    const admin = (fn: string, ...args: unknown[]): Promise<void> =>
      page.evaluate(
        ({ fn, args }) => {
          const a = (
            window as unknown as {
              __hordenAdmin: { actions: Record<string, (...v: unknown[]) => void> };
            }
          ).__hordenAdmin.actions;
          a[fn]!(...args);
        },
        { fn, args },
      );
    await admin("setFlag", "godMode", true);
    await admin("setFlag", "pauseWhileOpen", false);
    await page.waitForTimeout(3000);
    const kinds = [
      "basic_crawler",
      "fast_skitter",
      "tank_bulwark",
      "ranged_spitter",
      "explosive_bloom",
      "treasure_imp",
      "elite_alpha",
      "elite_stormshell",
    ];
    for (const kind of kinds) {
      await admin("killAll");
      await admin("spawn", kind, 4, 8);
      await page.waitForTimeout(1500);
      await page.screenshot({ path: resolve(ARTIFACTS, `gameplay-${kind}.png`) });
    }
    await admin("killAll");
    for (const kind of kinds) await admin("spawn", kind, 5, 12);
    await page.waitForTimeout(2500);
    await page.screenshot({ path: resolve(ARTIFACTS, "gameplay-crowd.png") });
    assertNoErrors(errors);
  });

  test("draw calls and triangles at the horde cap: the models cost the recipes' draw calls, not one per enemy", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    // Count the GL draw calls and the triangles they submit, as the P3 capture does.
    await page.addInitScript(() => {
      const proto = WebGL2RenderingContext.prototype;
      const counts = { calls: 0, triangles: 0 };
      (window as unknown as { __gl: unknown }).__gl = counts;
      const wrap = (
        name: "drawElementsInstanced" | "drawElements" | "drawArraysInstanced" | "drawArrays",
      ): void => {
        const real = proto[name] as (...a: number[]) => void;
        (proto as unknown as Record<string, unknown>)[name] = function wrapped(
          this: WebGL2RenderingContext,
          ...a: number[]
        ): void {
          counts.calls += 1;
          // drawElementsInstanced(mode, count, type, offset, n), drawArraysInstanced(mode, first, count, n)
          const instanced = name.endsWith("Instanced");
          const vertices = name.startsWith("drawElements") ? a[1]! : a[2]!;
          const instances = instanced ? (name.startsWith("drawElements") ? a[4]! : a[3]!) : 1;
          if (a[0] === 4) counts.triangles += (vertices / 3) * instances;
          real.apply(this, a);
        };
      };
      wrap("drawElementsInstanced");
      wrap("drawElements");
      wrap("drawArraysInstanced");
      wrap("drawArrays");
    });
    const measure = async (withModels: boolean): Promise<{ calls: number; triangles: number }> => {
      const context = page.context();
      await context.unroute("**/assets/models/enemies/**");
      if (!withModels) await context.route("**/assets/models/enemies/**", (r) => r.abort());
      await blankPage(page);
      await mount(page);
      // 250 rows spread over every horde lane, in a ring the camera sees.
      const rows: Row[] = Array.from({ length: 250 }, (_, i) => ({
        lane: LANES[i % LANES.length]!,
        x: -12 + (i % 25) * 1,
        z: 4 + Math.floor(i / 25) * 1.4,
        rotY: Math.PI,
      }));
      for (let wait = 0; wait < 80; wait += 1) {
        await page.waitForTimeout(100);
        await draw(page, rows, 2);
      }
      const before = await page.evaluate(() => ({
        ...(window as unknown as { __gl: { calls: number; triangles: number } }).__gl,
      }));
      await draw(page, rows, 1);
      const after = await page.evaluate(() => ({
        ...(window as unknown as { __gl: { calls: number; triangles: number } }).__gl,
      }));
      return { calls: after.calls - before.calls, triangles: after.triangles - before.triangles };
    };
    const recipes = await measure(false);
    const models = await measure(true);
    console.log("HORDE-CAP recipes", JSON.stringify(recipes), "models", JSON.stringify(models));
    // One more draw per lane at most (the coarse body), never one per enemy; both inside 13 §7.1, §7.2.
    expect(models.calls).toBeLessThanOrEqual(recipes.calls + LANES.length * 2);
    expect(models.calls).toBeLessThan(150);
    expect(models.triangles).toBeLessThan(1_500_000);
    expect(models.triangles).toBeGreaterThan(recipes.triangles * 0.5);
  });
});
