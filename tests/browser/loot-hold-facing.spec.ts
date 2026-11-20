import { test, expect, type Page } from "@playwright/test";
import { mkdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { collectErrors, assertNoErrors } from "./m0-canvas.assert";

/**
 * `@LootHold` and `@PlayerFacing` — two presentation rules in a real browser, driving
 * `createRunRenderer` alone with synthetic snapshots (the way `b4-loot.spec.ts` does it).
 *
 * - `@LootHold` (`R-28.8`, `R-24.7`): a critical kill holds the picture; across the held frames
 *   the bobbing, pulsing loot pickups are drawn exactly where the last frame drew them.
 * - `@PlayerFacing` (`R-27.20`): the Mage runs `+Z` and faces its heading; a cast at an enemy to
 *   its side turns it to the enemy; once the hold is over it faces its heading again.
 *
 * Frames are saved to `artifacts/loot-hold-facing/` (gitignored).
 * Command: `pnpm exec playwright test tests/browser/loot-hold-facing.spec.ts --project=chromium`.
 */

const ARTIFACTS = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../artifacts/loot-hold-facing",
);

interface Renderer {
  readonly canvas: HTMLCanvasElement;
  readonly stats?: { readonly heldFrames: number };
  draw(snapshot: unknown, dtSeconds: number, input: unknown): void;
  skillCast(info: Record<string, unknown>): void;
  flashHit(handle: number, info: Record<string, unknown>): void;
  impact(info: Record<string, unknown>): void;
  setLook(look: Record<string, unknown>): void;
  dispose(): void;
}

interface Lab {
  /** Draw one frame of `rows` (`[slot, x, z, kind]`) with the player at `(px, pz)`. */
  frame(rows: number[][], px: number, pz: number, dt?: number): void;
  /** A downsampled copy of the canvas (or, with `around`, of the player's area), RGBA. */
  grab(size: number, around?: boolean): number[];
  kind(name: string): number;
  readonly renderer: Renderer;
}

declare global {
  interface Window {
    __lab?: Lab;
  }
}

const HANDLE_GEN = 2 ** 32;

async function mountLab(page: Page): Promise<void> {
  await page.route("**/", (route) => {
    void route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><title>loot hold and facing</title><body style='margin:0;background:#0d0f17'>",
    });
  });
  await page.goto("/");
  await page.evaluate(async (gen) => {
    const url = "/src/render/scene/index.ts";
    const mod = (await import(/* @vite-ignore */ url)) as {
      MESH_KIND: Record<string, number>;
      createRunRenderer(host: HTMLElement): Renderer;
    };
    const host = document.createElement("div");
    host.id = "lab-host";
    host.style.cssText = "position:fixed;left:0;top:0;width:960px;height:640px;";
    document.body.appendChild(host);
    const renderer = mod.createRunRenderer(host);
    renderer.setLook({ shakeIntensity: 0, bloom: true, damageNumbers: false, cameraDistance: 1 });
    const probe = document.createElement("canvas");
    const ctx = probe.getContext("2d", { willReadFrequently: true })!;
    let tick = 1;
    window.__lab = {
      renderer,
      kind(name) {
        const v = mod.MESH_KIND[name];
        if (v === undefined) throw new Error(`no mesh kind ${name}`);
        return v;
      },
      frame(rows, px, pz, dt = 1 / 60) {
        const all = [[1, px, pz, mod.MESH_KIND.PLAYER!], ...rows];
        const entities = new Float32Array(all.length * 7);
        const handles = new Float64Array(all.length);
        all.forEach(([slot, x, z, kind], i) => {
          entities.set([slot!, x!, 0, z!, 0, kind!, 0], i * 7);
          handles[i] = gen + slot!;
        });
        renderer.draw(
          {
            tick: tick++,
            alpha: 1,
            entities,
            entityHandles: handles,
            orbValues: new Float32Array(all.length),
            player: { handle: gen + 1, x: px, y: 0, z: pz, rotY: 0, grounded: true },
            lockOnHandle: null,
            bosses: [],
          },
          dt,
          null,
        );
      },
      grab(size, around = false) {
        probe.width = probe.height = size;
        const c = renderer.canvas;
        if (around) {
          ctx.drawImage(
            c,
            c.width * 0.35,
            c.height * 0.4,
            c.width * 0.3,
            c.height * 0.45,
            0,
            0,
            size,
            size,
          );
        } else ctx.drawImage(c, 0, 0, size, size);
        return Array.from(ctx.getImageData(0, 0, size, size).data);
      },
    };
  }, HANDLE_GEN);
}

const shot = async (page: Page, name: string): Promise<void> => {
  const png = resolve(ARTIFACTS, `${name}.png`);
  await page.locator("#lab-host").screenshot({ path: png });
  expect(statSync(png).size).toBeGreaterThan(0);
};

const distance = (a: number[], b: number[]): number =>
  a.reduce((sum, v, i) => sum + Math.abs(v - b[i]!), 0);

test.describe("loot hold and player facing", () => {
  test.use({ viewport: { width: 960, height: 640 } });

  test("@LootHold a held frame draws every loot pickup where the last frame drew it", async ({
    page,
  }) => {
    const diagnostics = collectErrors(page);
    mkdirSync(ARTIFACTS, { recursive: true });
    await mountLab(page);
    const out = await page.evaluate((gen) => {
      const lab = window.__lab!;
      const lanes = [
        "LOOT_GEAR_COMMON",
        "LOOT_GEAR_RARE",
        "LOOT_GEAR_EPIC",
        "LOOT_GEAR_ULTIMATE",
        "GOLD_HEAP",
      ];
      const LOOT_BASE = (1 << 20) + 2048;
      const loot = lanes.map((name, i) => [LOOT_BASE + i, (i - 2) * 1.4, 5, lab.kind(name)]);
      const enemy = [9, 0, 9, lab.kind("ENEMY_BASIC")];
      const changedPixels = (a: number[], b: number[]): number => {
        let changed = 0;
        for (let p = 0; p < a.length; p += 4) {
          const d =
            Math.abs(a[p]! - b[p]!) +
            Math.abs(a[p + 1]! - b[p + 1]!) +
            Math.abs(a[p + 2]! - b[p + 2]!);
          if (d > 24) changed += 1;
        }
        return changed;
      };
      // Settle the camera and the spawn pop with the bob running.
      for (let i = 0; i < 90; i += 1) lab.frame([...loot, enemy], 0, 0);
      const settled = lab.grab(240);
      // The control: frames that are not held move the pickups visibly at this size.
      for (let i = 0; i < 6; i += 1) lab.frame([...loot, enemy], 0, 0);
      const moving = changedPixels(settled, lab.grab(240));
      lab.renderer.flashHit(gen + 9, { amount: 9, wasCrit: true, self: false, evaded: false });
      lab.renderer.impact({ cause: 0, handle: gen + 9, self: false }); // IMPACT_KIND.DIED
      // The first held frame adds the kill's puff; every later held frame must equal it.
      lab.frame(loot, 0, 0);
      const first = lab.grab(240);
      const held: number[] = [];
      const heldFrames: number[] = [lab.renderer.stats?.heldFrames ?? -1];
      for (let i = 0; i < 3; i += 1) {
        lab.frame(loot, 0, 0);
        heldFrames.push(lab.renderer.stats?.heldFrames ?? -1);
        held.push(changedPixels(first, lab.grab(240)));
      }
      return { held, heldFrames, moving };
    }, HANDLE_GEN);
    await shot(page, "loot-held-frame");
    // Every frame after the kill was a held frame, and none moved a pickup.
    expect(out.moving).toBeGreaterThan(20);
    expect(out.heldFrames).toEqual([1, 2, 3, 4]);
    expect(out.held).toEqual([0, 0, 0]);
    assertNoErrors(diagnostics);
  });

  test("@PlayerFacing the model faces its heading, turns to the target it casts at, then back", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const diagnostics = collectErrors(page);
    mkdirSync(ARTIFACTS, { recursive: true });
    await mountLab(page);
    // The class model loads asynchronously.
    await page.evaluate(() => window.__lab!.frame([], 0, 0));
    await page.waitForTimeout(2500);
    let z = 0;
    /**
     * Move `+Z` at `speed` m/s for `frames`, the enemy level with the player at `x = 6`; the last
     * frame, grabbed.
     */
    const run = async (frames: number, speed: number): Promise<number[]> => {
      const out = await page.evaluate(
        ({ n, start, v }) => {
          const lab = window.__lab!;
          let pz = start;
          for (let i = 0; i < n; i += 1) {
            pz += v / 60;
            lab.frame([[9, 6, pz, lab.kind("ENEMY_BASIC")]], 0, pz);
          }
          // Read in the same task as the draw: the drawing buffer is not preserved.
          return { pz, pixels: lab.grab(64, true) };
        },
        { n: frames, start: z, v: speed },
      );
      z = out.pz;
      return out.pixels;
    };
    const cast = (): Promise<void> =>
      page.evaluate(
        ({ gen, pz }) =>
          window.__lab!.renderer.skillCast({
            skillId: "cinder_bolt",
            x: 0,
            y: 1,
            z: pz,
            targetHandle: gen + 9,
          }),
        { gen: HANDLE_GEN, pz: z },
      );

    await run(90, 6);
    await shot(page, "facing-1-running-faces-heading");
    // Stop: the model keeps facing +Z (it does not snap to anything) while the camera settles.
    await run(90, 0);
    const standing = await run(30, 0);
    const control = await run(30, 0);
    await cast();
    await run(20, 0);
    await shot(page, "facing-2-cast-turns-to-side-enemy");
    // 0.95 s after the cue: the clip (fitted into 0.7 s) is over and the hold still runs
    // (R-27.14, R-27.20), so only the turn separates this frame from the standing one.
    const casting = await run(37, 0);
    await run(90, 6);
    await shot(page, "facing-3-running-again-faces-heading");

    // Same spot, same camera: only the model's turn separates these two frames.
    const turned = distance(standing, casting);
    const idle = distance(standing, control);
    console.log(`facing: turned ${turned}, idle ${idle}`);
    expect(turned).toBeGreaterThan(3 * idle + 2000);
    assertNoErrors(diagnostics);
  });
});
