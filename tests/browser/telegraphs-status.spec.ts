import { test, expect } from "@playwright/test";
import { mkdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { collectErrors, assertNoErrors } from "./m0-canvas.assert";

/**
 * `@P29-telegraphs` — attack telegraphs and status looks in the real run renderer (`01` §30).
 *
 * Like `grounding-impact.spec.ts`, this drives `createRunRenderer` alone with synthetic snapshots
 * (the attack rows and status events the sim and the event sink would give it), so the code under
 * test is the renderer the game mounts. Pixels are read in the page right after a draw:
 *
 * - R-30.2: a telegraph's warning-coloured area grows with the wind-up (25%, 50%, 100%) for each
 *   of the four shapes, and the eruption burst follows a landed attack and then clears.
 * - R-30.4: the three severities draw in three distinct colours.
 * - R-30.7: each status changes the enemy's drawn colour, a frozen enemy reads blue and a burning
 *   one reads red, and the status sprites draw.
 *
 * Artifacts (gitignored `artifacts/telegraphs-status/`): `telegraph-shapes.png` (every shape at
 * 25, 50 and 100%), `telegraph-severity-burst.png`, `status-looks.png` and `crowd-burning.png`.
 */

const ARTIFACTS = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../artifacts/telegraphs-status",
);

interface Renderer {
  readonly canvas: HTMLCanvasElement;
  draw(snapshot: unknown, dtSeconds: number, input: unknown): void;
  statusChanged(info: { handle: number; statusKind: string; applied: boolean }): void;
  dispose(): void;
}
interface SceneModule {
  createRunRenderer(host: HTMLElement): Renderer;
}

/** What the page-side helper returns for one capture. */
interface Capture {
  /** Pixels with a strong warning hue (red well above blue and green). */
  warm: number;
  /** Pixels in the unavoidable colour's hue. */
  pink: number;
  /** Mean green and blue of those pixels. */
  warmG: number;
  warmB: number;
  /** Mean red-minus-blue of the pixels that differ from the reference capture, and how many. */
  changed: number;
  changedRB: number;
  changedB: number;
  changedRG: number;
  changedDB: number;
  changedG: number;
}

test.describe("[P29] telegraphs and status looks", () => {
  test("@P29-telegraphs every shape fills with the wind-up, severities differ, a landed attack bursts, each status shows", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const diagnostics = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    // The decal pixel counts below are measured against the lane's recipe body: the rigged horde
    // models (R-27.17) are served empty (a failed load keeps the recipe) so their size and outline do
    // not move a count of a few hundred pixels. The model path has its own spec:
    // `telegraphs-status-model.spec.ts`.
    await page.route("**/assets/models/enemies/**", (route) =>
      route.fulfill({ status: 200, body: "" }),
    );
    await page.route("**/", (route) => {
      void route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><title>telegraphs</title><body style='margin:0;background:#0d0f17'>",
      });
    });
    await page.goto("/");

    const results = await page.evaluate(async () => {
      const moduleUrl = "/src/render/scene/index.ts";
      const mod = (await import(/* @vite-ignore */ moduleUrl)) as SceneModule;
      const host = document.createElement("div");
      host.id = "p29-host";
      host.style.cssText = "position:fixed;left:0;top:0;width:1280px;height:720px;";
      document.body.appendChild(host);
      const renderer = mod.createRunRenderer(host);
      (window as unknown as Record<string, unknown>).p29 = { renderer };

      const LANES = 7;
      const handleOf = (id: number): number => 2 ** 32 + id + 1;
      interface Enemy {
        id: number;
        x: number;
        z: number;
      }
      interface Attack {
        key: string;
        enemy: number;
        progress: number;
        reach?: number;
        shape?: number;
      }
      const SPAN = 40;
      const TICK = 100;
      const snapshot = (tick: number, enemies: readonly Enemy[], attacks: readonly Attack[]) => {
        const entities = new Float32Array((enemies.length + 1) * LANES);
        const handles = new Float64Array(enemies.length + 1);
        entities.set([1, 0, 0, 0, 0, 4, 0], 0);
        handles[0] = handleOf(0);
        enemies.forEach((e, i) => {
          entities.set([e.id + 2, e.x, 0, e.z, Math.PI, 1, 0], (i + 1) * LANES);
          handles[i + 1] = handleOf(e.id + 1);
        });
        const rows = new Float32Array(Math.max(1, attacks.length) * 8);
        const keys: string[] = [];
        attacks.forEach((a, i) => {
          const e = enemies[a.enemy]!;
          const start = tick - a.progress * SPAN;
          rows.set(
            [a.enemy + 1, start, start + SPAN, e.x, e.z, Math.PI, a.reach ?? 0, a.shape ?? 0],
            i * 8,
          );
          keys.push(a.key);
        });
        return {
          tick,
          alpha: 0,
          entities,
          entityHandles: handles,
          player: { handle: handleOf(0), x: 0, y: 0, z: 0, rotY: 0, grounded: true },
          lockOnHandle: null,
          bosses: [],
          attackRows: rows,
          attackKeys: keys,
          attackCount: attacks.length,
        };
      };

      /** Draw `snap` and read the canvas in the same task, before it is composited. */
      const scratch = document.createElement("canvas");
      scratch.width = 1280;
      scratch.height = 720;
      const ctx = scratch.getContext("2d", { willReadFrequently: true })!;
      let reference: Uint8ClampedArray | null = null;
      const capture = (snap: unknown, advance = 1): Capture => {
        for (let i = 0; i < advance; i += 1) renderer.draw(snap, 1 / 60, null);
        ctx.drawImage(renderer.canvas, 0, 0, 1280, 720);
        const px = ctx.getImageData(0, 0, 1280, 720).data;
        let warm = 0;
        let pink = 0;
        let g = 0;
        let b = 0;
        let changed = 0;
        let rb = 0;
        let cg = 0;
        let cb = 0;
        let crg = 0;
        let cdb = 0;
        for (let i = 0; i < px.length; i += 4) {
          const r = px[i]!;
          if (r > 210 && px[i + 1]! < 130 && px[i + 2]! > 60 && px[i + 2]! < 190) pink += 1;
          if (r > 170 && r - px[i + 1]! > 60 && r - px[i + 2]! > 40) {
            warm += 1;
            g += px[i + 1]!;
            b += px[i + 2]!;
          }
          if (reference !== null) {
            const d =
              Math.abs(px[i]! - reference[i]!) +
              Math.abs(px[i + 1]! - reference[i + 1]!) +
              Math.abs(px[i + 2]! - reference[i + 2]!);
            if (d > 60) {
              changed += 1;
              rb += px[i]! - px[i + 2]!;
              cg += px[i + 1]!;
              cb += px[i + 2]!;
              crg += px[i]! - px[i + 1]! - (reference[i]! - reference[i + 1]!);
              cdb += px[i + 2]! - reference[i + 2]!;
            }
          }
        }
        return {
          pink,
          warm,
          warmG: warm > 0 ? g / warm : 0,
          warmB: warm > 0 ? b / warm : 0,
          changed,
          changedRB: changed > 0 ? rb / changed : 0,
          changedB: changed > 0 ? cb / changed : 0,
          changedRG: changed > 0 ? crg / changed : 0,
          changedDB: changed > 0 ? cdb / changed : 0,
          changedG: changed > 0 ? cg / changed : 0,
        };
      };
      const setReference = (snap: unknown): void => {
        // Long enough for a new enemy's spawn pop to finish.
        for (let i = 0; i < 20; i += 1) renderer.draw(snap, 1 / 60, null);
        ctx.drawImage(renderer.canvas, 0, 0, 1280, 720);
        reference = new Uint8ClampedArray(ctx.getImageData(0, 0, 1280, 720).data);
      };
      // The status sprites come from an atlas image the browser loads on its own.
      await new Promise((done) => setTimeout(done, 3000));
      // Warm the renderer (effects atlas, first-frame pop) with an empty frame.
      for (let i = 0; i < 30; i += 1) renderer.draw(snapshot(TICK, [], []), 0.05, null);

      const SHAPES: readonly [string, string, number, number][] = [
        ["circle", "tlg_melee_slam", 3, 0],
        ["cone", "rb_swipe", 5, 0.5],
        ["line", "rh_lash", 8, 1.4],
        ["ring", "rb_seedpack", 4, 0],
      ];
      const one: Enemy[] = [{ id: 1, x: 0, z: 9 }];
      const sweep: Record<string, number[]> = {};
      setReference(snapshot(TICK, one, []));
      for (const [name, key, reach, shape] of SHAPES) {
        // Measured against the same attack at 0%, so only what the wind-up adds counts.
        setReference(snapshot(TICK, one, [{ key, enemy: 0, progress: 0, reach, shape }]));
        sweep[name] = [0.25, 0.5, 1].map(
          (progress) =>
            capture(snapshot(TICK, one, [{ key, enemy: 0, progress, reach, shape }]), 2).changed,
        );
      }

      // The gallery: every shape at 25, 50 and 100% in one frame.
      const grid: Enemy[] = [];
      const attacks: Attack[] = [];
      SHAPES.forEach(([, key, reach, shape], row) => {
        [0.25, 0.5, 1].forEach((progress, col) => {
          const enemy = grid.length;
          grid.push({ id: enemy + 10, x: (col - 1) * 6.5, z: 6 + row * 4.2 });
          attacks.push({ key, enemy, progress, reach: Math.min(reach, 2.6), shape });
        });
      });
      capture(snapshot(TICK, grid, attacks), 3);

      // Severities, one at a time at full fill: ordinary, heavy, unavoidable.
      // Severities at full fill, each measured against the one before: what differs is the decal's colour.
      const sev = (key: string) =>
        snapshot(TICK, one, [{ key, enemy: 0, progress: 0.9, reach: 3 }]);
      setReference(sev("tlg_melee_slam"));
      const heavyVsOrdinary = capture(sev("rb_rootquake"), 2);
      setReference(sev("rb_rootquake"));
      const unavoidableVsHeavy = capture(sev("tlg_detonate_bloom"), 2);
      setReference(snapshot(TICK, one, []));
      // The burst: the attack lands (the row is gone at its end tick), then clears.
      const landed = [{ key: "tlg_detonate_bloom", enemy: 0, progress: 1, reach: 3 }];
      capture(snapshot(TICK - 1, one, landed), 2);
      const burstFrames: number[] = [];
      for (const dt of [0, 4, 8, 12, 18, 30]) {
        burstFrames.push(capture(snapshot(TICK + dt, one, []), 1).pink);
      }
      const bare = capture(snapshot(TICK + 60, one, []), 1).pink;
      // A cut-short attack fades with no burst.
      capture(
        snapshot(TICK + 100, one, [
          { key: "tlg_detonate_bloom", enemy: 0, progress: 0.4, reach: 3 },
        ]),
        2,
      );
      const cutFirst = capture(snapshot(TICK + 101, one, []), 1).pink;
      const cutLater = capture(snapshot(TICK + 110, one, []), 1).pink;

      // Statuses: one enemy, with and without each.
      const target: Enemy[] = [{ id: 1, x: 0, z: 6 }];
      setReference(snapshot(TICK, target, []));
      const kinds = ["Burn", "Slow", "Shock", "Poison", "Freeze", "Vulnerability"];
      const status: Record<string, { changed: number; rb: number }> = {};
      for (const kind of kinds) {
        // A target not in the frame drawn last plays no landing burst (R-30.9), so only the
        // standing look is measured.
        renderer.draw(snapshot(TICK, [], []), 1 / 60, null);
        renderer.statusChanged({ handle: handleOf(2), statusKind: kind, applied: true });
        const c = capture(snapshot(TICK, target, []), 4);
        status[kind] = { changed: c.changed, rb: c.changedRB };
        renderer.statusChanged({ handle: handleOf(2), statusKind: kind, applied: false });
      }
      // A cleared Freeze shatters and a cleared Poison puffs for their moment (R-30.11); run past both
      // lengths before comparing, so what is left is a layer that failed to leave.
      for (let i = 0; i < 40; i++) renderer.draw(snapshot(TICK, target, []), 1 / 60, null);
      const cleared = capture(snapshot(TICK, target, []), 4).changed;

      // The status gallery: six enemies, one status each, and the player burning.
      const row: Enemy[] = kinds.map((_, i) => ({ id: i + 20, x: (i - 2.5) * 3.2, z: 7 }));
      kinds.forEach((kind, i) => {
        renderer.statusChanged({ handle: handleOf(i + 21), statusKind: kind, applied: true });
      });
      renderer.statusChanged({ handle: handleOf(0), statusKind: "Shock", applied: true });
      capture(snapshot(TICK, row, []), 8);

      return {
        sweep,
        heavyVsOrdinary,
        unavoidableVsHeavy,
        burstFrames,
        bare,
        cutFirst,
        cutLater,
        status,
        cleared,
      };
    });

    mkdirSync(ARTIFACTS, { recursive: true });
    const host = page.locator("#p29-host");

    // The status gallery was drawn last; shoot it, then re-stage the others for their pictures.
    const statusPng = resolve(ARTIFACTS, "status-looks.png");
    await host.screenshot({ path: statusPng });
    expect(statSync(statusPng).size).toBeGreaterThan(0);

    await page.evaluate(() => {
      const { renderer } = (window as unknown as { p29: { renderer: Renderer } }).p29;
      const LANES = 7;
      const handleOf = (id: number): number => 2 ** 32 + id + 1;
      // Clear every status of the gallery.
      for (let i = 0; i < 6; i += 1) {
        for (const k of ["Burn", "Slow", "Shock", "Poison", "Freeze", "Vulnerability"]) {
          renderer.statusChanged({ handle: handleOf(i + 21), statusKind: k, applied: false });
        }
      }
      renderer.statusChanged({ handle: handleOf(0), statusKind: "Shock", applied: false });
      const rows: { key: string; reach: number; shape: number }[] = [
        { key: "tlg_melee_slam", reach: 2.6, shape: 0 },
        { key: "rb_swipe", reach: 2.6, shape: 0.5 },
        { key: "rh_lash", reach: 2.6, shape: 1.4 },
        { key: "rb_seedpack", reach: 2.6, shape: 0 },
      ];
      const enemies: { id: number; x: number; z: number }[] = [];
      const entities = new Float32Array(13 * LANES);
      const handles = new Float64Array(13);
      entities.set([1, 0, 0, 0, 0, 4, 0], 0);
      handles[0] = handleOf(0);
      const attackRows = new Float32Array(12 * 8);
      const keys: string[] = [];
      rows.forEach((r, row) => {
        [0.25, 0.5, 1].forEach((p, col) => {
          const n = row * 3 + col;
          const x = (col - 1) * 6.5;
          const z = 6 + row * 4.2;
          enemies.push({ id: n + 10, x, z });
          entities.set([n + 12, x, 0, z, Math.PI, 1, 0], (n + 1) * LANES);
          handles[n + 1] = handleOf(n + 11);
          attackRows.set(
            [n + 1, 100 - p * 40, 140 - p * 40, x, z, Math.PI, r.reach, r.shape],
            n * 8,
          );
          keys.push(r.key);
        });
      });
      const snap = {
        tick: 100,
        alpha: 0,
        entities,
        entityHandles: handles,
        player: { handle: handleOf(0), x: 0, y: 0, z: 0, rotY: 0, grounded: true },
        lockOnHandle: null,
        bosses: [],
        attackRows,
        attackKeys: keys,
        attackCount: 12,
      };
      for (let i = 0; i < 4; i += 1) renderer.draw(snap, 1 / 60, null);
    });
    const shapesPng = resolve(ARTIFACTS, "telegraph-shapes.png");
    await host.screenshot({ path: shapesPng });
    expect(statSync(shapesPng).size).toBeGreaterThan(0);

    // A crowd: 250 enemies, every one burning, 24 of them winding up.
    await page.evaluate(() => {
      const { renderer } = (window as unknown as { p29: { renderer: Renderer } }).p29;
      const LANES = 7;
      const handleOf = (id: number): number => 2 ** 32 + id + 1;
      const n = 250;
      const entities = new Float32Array((n + 1) * LANES);
      const handles = new Float64Array(n + 1);
      entities.set([1, 0, 0, 0, 0, 4, 0], 0);
      handles[0] = handleOf(0);
      for (let i = 0; i < n; i += 1) {
        const x = ((i % 25) - 12) * 1.7;
        const z = 4 + Math.floor(i / 25) * 1.9;
        entities.set([i + 100, x, 0, z, Math.PI, 1, 0], (i + 1) * LANES);
        handles[i + 1] = handleOf(i + 99);
        renderer.statusChanged({ handle: handleOf(i + 99), statusKind: "Burn", applied: true });
      }
      const attackRows = new Float32Array(24 * 8);
      const keys: string[] = [];
      for (let i = 0; i < 24; i += 1) {
        const row = i * 10 + 1;
        attackRows.set(
          [
            row,
            80 + i,
            130 + i,
            entities[row * LANES + 1]!,
            entities[row * LANES + 3]!,
            Math.PI,
            1.8,
            0,
          ],
          i * 8,
        );
        keys.push("tlg_melee_arc");
      }
      const snap = {
        tick: 100,
        alpha: 0,
        entities,
        entityHandles: handles,
        player: { handle: handleOf(0), x: 0, y: 0, z: 0, rotY: 0, grounded: true },
        lockOnHandle: null,
        bosses: [],
        attackRows,
        attackKeys: keys,
        attackCount: 24,
      };
      for (let i = 0; i < 6; i += 1) renderer.draw(snap, 1 / 60, null);
    });
    const crowdPng = resolve(ARTIFACTS, "crowd-burning.png");
    await host.screenshot({ path: crowdPng });
    expect(statSync(crowdPng).size).toBeGreaterThan(0);

    // The severity and burst picture: three severities side by side, one detonation landing.
    await page.evaluate(() => {
      const { renderer } = (window as unknown as { p29: { renderer: Renderer } }).p29;
      const LANES = 7;
      const handleOf = (id: number): number => 2 ** 32 + id + 1;
      const xs = [-7, -3.5, 0, 3.5];
      const entities = new Float32Array(5 * LANES);
      const handles = new Float64Array(5);
      entities.set([1, 0, 0, 0, 0, 4, 0], 0);
      handles[0] = handleOf(0);
      xs.forEach((x, i) => {
        entities.set([i + 50, x, 0, 8, Math.PI, 1, 0], (i + 1) * LANES);
        handles[i + 1] = handleOf(i + 49);
      });
      const keys = ["tlg_melee_slam", "rb_rootquake", "tlg_detonate_bloom"];
      const rows = new Float32Array(3 * 8);
      keys.forEach((_, i) => rows.set([i + 1, 82, 122, xs[i]!, 8, Math.PI, 1.5, 0], i * 8));
      const make = (tick: number, attackCount: number) => ({
        tick,
        alpha: 0,
        entities,
        entityHandles: handles,
        player: { handle: handleOf(0), x: 0, y: 0, z: 0, rotY: 0, grounded: true },
        lockOnHandle: null,
        bosses: [],
        attackRows: rows,
        attackKeys: keys,
        attackCount,
      });
      renderer.draw(make(110, 3), 1 / 60, null);
      renderer.draw(make(121, 3), 1 / 60, null);
      // The fourth enemy's detonation lands one tick later: its row ends and the burst plays.
      const bloom = new Float32Array(8);
      bloom.set([4, 80, 123, xs[3]!, 8, Math.PI, 1.5, 0]);
      const withBloom = { ...make(122, 1), attackRows: bloom, attackKeys: ["tlg_detonate_bloom"] };
      renderer.draw(withBloom, 1 / 60, null);
      renderer.draw({ ...withBloom, tick: 123, attackCount: 0 }, 1 / 60, null);
    });
    const burstPng = resolve(ARTIFACTS, "telegraph-severity-burst.png");
    await host.screenshot({ path: burstPng });
    expect(statSync(burstPng).size).toBeGreaterThan(0);

    // R-30.2: more warning-coloured area as the wind-up fills, for every shape.
    for (const [shape, counts] of Object.entries(results.sweep)) {
      expect(counts[0], `${shape}: a telegraph is drawn at 25%`).toBeGreaterThan(200);
      expect(counts[1], `${shape}: 50% fills more than 25%`).toBeGreaterThan(counts[0]! * 1.05);
      expect(counts[2], `${shape}: 100% fills more than 50%`).toBeGreaterThan(counts[1]! * 1.05);
    }
    // R-30.4: heavy is redder (less green) than ordinary, unavoidable is pinker (more blue) than heavy.
    expect(results.heavyVsOrdinary.changed, "the severities differ").toBeGreaterThan(200);
    expect(results.heavyVsOrdinary.changedRG, "heavy is redder than ordinary").toBeGreaterThan(2);
    expect(results.unavoidableVsHeavy.changed, "the severities differ").toBeGreaterThan(200);
    expect(
      results.unavoidableVsHeavy.changedDB,
      "unavoidable is pinker than heavy",
    ).toBeGreaterThan(10);
    // R-30.2: the burst follows the landing and then clears; a cut-short attack fades with none.
    const [b0, b4, , , , b30] = results.burstFrames;
    expect(
      b0,
      `the burst draws on the landing ${JSON.stringify(results.burstFrames)} bare ${results.bare}`,
    ).toBeGreaterThan(results.bare + 200);
    expect(b4, "the burst is still drawing").toBeGreaterThan(results.bare);
    expect(b30, "the burst is gone after its length").toBeLessThanOrEqual(results.bare + 50);
    expect(results.cutLater, "a cut-short telegraph fades away").toBeLessThan(results.cutFirst + 1);
    // R-30.7: each status changes the drawn enemy; freeze reads blue, burn reads red; clearing restores it.
    for (const kind of ["Burn", "Slow", "Shock", "Poison", "Freeze", "Vulnerability"]) {
      expect(results.status[kind]!.changed, `${kind} changes the picture`).toBeGreaterThan(40);
    }
    expect(results.status["Freeze"]!.rb, "a frozen enemy reads blue").toBeLessThan(0);
    expect(results.status["Burn"]!.rb, "a burning enemy reads red").toBeGreaterThan(0);
    const smallest = Math.min(...Object.values(results.status).map((v) => v.changed));
    expect(
      results.cleared,
      `the picture returns when the statuses expire ${JSON.stringify(results.status)}`,
    ).toBeLessThan(smallest);
    assertNoErrors(diagnostics);
  });
});
