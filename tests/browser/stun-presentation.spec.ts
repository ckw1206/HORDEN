import { test, expect } from "@playwright/test";
import { mkdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { FlashSlotView } from "@/ui/hud";
import { RUN_UI_CSS } from "@/ui/root/run-ui-css";
import { collectErrors, assertNoErrors } from "./m0-canvas.assert";

/**
 * `@StunPresentation` — the stun look of `R-30.8` in the real run renderer: the player's body is
 * multiplied toward the stun tint, an icon hangs above the head, the tint pulses over 20 ticks,
 * and under reduce motion it is steady.
 *
 * The run renderer is driven with synthetic snapshots (the way `player-animation.spec.ts` does
 * it). Draws use a zero frame time, so the pose is frozen and only the stun look can change a
 * pixel between two frames. Pixels are read in the page right after a draw.
 *
 * Artifacts (gitignored `artifacts/stun-presentation/`): `normal-clear.png`, `normal-stunned.png`,
 * `reduce-motion-stunned.png`, `reduce-motion-clear.png`.
 *
 * Command: `pnpm exec playwright test tests/browser/stun-presentation.spec.ts --project=chromium`.
 */

const ARTIFACTS = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../artifacts/stun-presentation",
);

interface SceneModule {
  createRunRenderer(host: HTMLElement): {
    readonly canvas: HTMLCanvasElement;
    draw(snapshot: unknown, dtSeconds: number, input: unknown): void;
    setReducedMotion(on: boolean): void;
    dispose(): void;
  };
}

/** What one capture reads of the player's region. */
interface Look {
  /** Mean red, green and blue of the model's pixels (those that differ from the empty scene). */
  r: number;
  g: number;
  b: number;
  /** Pixels above the model's head that are bright and blue-white: the icon. */
  icon: number;
}

interface Lab {
  /** Draw the scene with `stunned` at `tick`, `reduced` motion on or off, and read the look. */
  look(stunned: boolean, tick: number, reduced: boolean, fresh: boolean): Look;
}

declare global {
  interface Window {
    __stunLab?: Lab;
  }
}

test.describe("@StunPresentation", () => {
  test.use({ viewport: { width: 960, height: 640 } });

  test("R-30.8: the tint and icon show while stunned and clear after; steady under reduce motion", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const diagnostics = collectErrors(page);
    await page.route("**/", (route) => {
      void route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><title>stun</title><body style='margin:0;background:#0d0f17'>",
      });
    });
    await page.goto("/");

    await page.evaluate(async () => {
      const url = "/src/render/scene/index.ts";
      const mod = (await import(/* @vite-ignore */ url)) as SceneModule;
      const host = document.createElement("div");
      host.id = "stun-host";
      host.style.cssText = "position:fixed;left:0;top:0;width:960px;height:640px;";
      document.body.appendChild(host);
      const renderer = mod.createRunRenderer(host);
      const handle = 2 ** 32 + 1;
      const entities = new Float32Array(7);
      const handles = new Float64Array([handle]);
      const MAGE_LANE = 4;
      const draw = (stunned: boolean, tick: number, dt: number): void => {
        entities.set([1, 0, 0, 0, 0, MAGE_LANE, 0], 0);
        renderer.draw(
          {
            tick,
            alpha: 1,
            entities,
            entityHandles: handles,
            orbValues: new Float32Array(1),
            player: { handle, x: 0, y: 0, z: 0, rotY: 0, grounded: true, stunned },
            lockOnHandle: null,
            bosses: [],
          },
          dt,
          null,
        );
      };
      const probe = document.createElement("canvas");
      probe.width = 960;
      probe.height = 640;
      const ctx = probe.getContext("2d", { willReadFrequently: true })!;
      const read = (): Look => {
        const c = renderer.canvas;
        ctx.drawImage(c, 0, 0, 960, 640);
        const data = ctx.getImageData(0, 0, 960, 640).data;
        let n = 0;
        let r = 0;
        let g = 0;
        let b = 0;
        let icon = 0;
        // The model stands in the middle of the frame; the icon hangs just above its head.
        for (let y = 255; y < 435; y += 1) {
          for (let x = 440; x < 525; x += 1) {
            const i = (y * 960 + x) * 4;
            const pr = data[i]!;
            const pg = data[i + 1]!;
            const pb = data[i + 2]!;
            if (y < 308 && pr > 185 && pg > 195 && pb > 215) icon += 1;
            if (y >= 312 && x >= 455 && x < 512) {
              r += pr;
              g += pg;
              b += pb;
              n += 1;
            }
          }
        }
        return { r: r / n, g: g / n, b: b / n, icon };
      };
      // The model loads asynchronously; draw (running) frames until it has had time to.
      const settle = (): void => {
        for (let i = 0; i < 90; i += 1) draw(false, i, 1 / 60);
      };
      window.__stunLab = {
        look(stunned, tick, reduced, fresh) {
          renderer.setReducedMotion(reduced);
          if (fresh) settle();
          draw(stunned, tick, 0);
          return read();
        },
      };
    });

    // Let the class model load before the first read.
    await page.waitForTimeout(3000);
    mkdirSync(ARTIFACTS, { recursive: true });
    const shot = async (name: string): Promise<void> => {
      const png = resolve(ARTIFACTS, `${name}.png`);
      await page.locator("#stun-host").screenshot({ path: png });
      expect(statSync(png).size).toBeGreaterThan(0);
    };
    // `fresh` replays the settling frames first; a read without it shares its pose with the one before.
    const look = (stunned: boolean, tick: number, reduced: boolean, fresh = true): Promise<Look> =>
      page.evaluate((a) => window.__stunLab!.look(a.s, a.t, a.r, a.f), {
        s: stunned,
        t: tick,
        r: reduced,
        f: fresh,
      });

    // Pulse period is 20 ticks: tick 0 is the full tint, tick 10 the weakest.
    const clear = await look(false, 1000, false);
    await shot("normal-clear");
    const full = await look(true, 1000, false);
    await shot("normal-stunned");
    const weak = await look(true, 1010, false, false);
    const steadyA = await look(true, 1000, true);
    await shot("reduce-motion-stunned");
    const steadyB = await look(true, 1010, true, false);
    await look(false, 1000, true);
    await shot("reduce-motion-clear");

    console.log(`STUN_LOOK ${JSON.stringify({ clear, full, weak, steadyA, steadyB })}`);
    const blueShare = (l: Look): number => l.b / (l.r + l.g + l.b);
    // The tint shifts the body toward blue and dims red and green.
    expect(blueShare(full), "stunned body is bluer").toBeGreaterThan(blueShare(clear) + 0.01);
    expect(full.r, "stunned body has less red").toBeLessThan(clear.r);
    // The icon shows only while stunned.
    expect(full.icon, "icon drawn while stunned").toBeGreaterThan(clear.icon + 20);
    // The pulse eases the tint over the period, and reduce motion holds it steady.
    expect(Math.abs(blueShare(full) - blueShare(weak)), "pulse moves the tint").toBeGreaterThan(
      0.004,
    );
    expect(
      Math.abs(blueShare(steadyA) - blueShare(steadyB)),
      "reduce motion holds the tint",
    ).toBeLessThan(0.0005);
    expect(blueShare(steadyA), "reduce motion keeps the full tint").toBeCloseTo(blueShare(full), 2);
    assertNoErrors(diagnostics);
  });

  test("R-30.8: the HUD's Flash slot drains a bar over the stun and shows none when clear", async ({
    page,
  }) => {
    const dash = { charges: 2, chargesMax: 3, rechargeLeft: 1, rechargeMax: 2 };
    const row = (stun: { left: number; max: number } | null): string =>
      `<div class="hz-root"><div style="position:absolute;left:40px;top:${stun === null ? 150 : 40}px;padding:16px">${renderToString(
        createElement(FlashSlotView, { dash, stun }),
      )}</div></div>`;
    await page.setContent(
      `<!doctype html><style>body{margin:0;background:#8aa}${RUN_UI_CSS}</style>${row({ left: 0.6, max: 0.6 })}${row(null)}`,
    );
    await page.setViewportSize({ width: 320, height: 240 });
    mkdirSync(ARTIFACTS, { recursive: true });
    const bars = page.getByTestId("hud-stun-bar");
    await expect(bars).toHaveCount(1);
    const fill = page.getByTestId("hud-stun-fill");
    const widths = async (): Promise<[number, number]> => [
      (await bars.boundingBox())!.width,
      (await fill.boundingBox())!.width,
    ];
    const [full, drained] = await widths();
    expect(drained / full, "a full stun fills the bar").toBeGreaterThan(0.95);
    await page.screenshot({ path: resolve(ARTIFACTS, "hud-stun-bar.png") });
    // Half the stun left: the same markup the sim's projection would give at 0.3 of 0.6 s.
    await page.setContent(
      `<!doctype html><style>body{margin:0;background:#8aa}${RUN_UI_CSS}</style>${row({ left: 0.3, max: 0.6 })}`,
    );
    const [barW, fillW] = await widths();
    expect(fillW / barW, "half the stun drains half the bar").toBeCloseTo(0.5, 1);
    await page.screenshot({ path: resolve(ARTIFACTS, "hud-stun-bar-half.png") });
  });
});
