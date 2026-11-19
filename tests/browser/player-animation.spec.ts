import { test, expect } from "@playwright/test";
import { mkdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { collectErrors, assertNoErrors } from "./m0-canvas.assert";

/**
 * `@PlayerAnimation` — each state of the player's animation machine shown in a real browser
 * (`R-27.9` to `R-27.14`, `23` §10): idle, run, strafe, backpedal, a cast while running, a jump
 * and a dash, for each of the three classes.
 *
 * The run renderer is driven with synthetic snapshots (the way `p4-vfx.spec.ts` does it): a
 * scripted player position per frame at 60 fps, `snapshot.player.grounded` for the jump, and
 * `skillCast` for the cast, the entry points the app's event sink calls. Each state's last
 * frame is saved to `artifacts/player-animation/<class>-<state>.png` (gitignored) and reduced
 * to a small signature; the spec asserts that no two states of a class look alike and that the
 * model loaded (the lane's instanced fallback never shows).
 *
 * Command: `pnpm exec playwright test tests/browser/player-animation.spec.ts --project=chromium`.
 */

const ARTIFACTS = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../artifacts/player-animation",
);

const CLASSES = [
  { name: "mage", meshKind: 4, skill: "cinder_bolt" },
  { name: "archer", meshKind: 14, skill: "swiftshot" },
  { name: "warrior", meshKind: 15, skill: "cleave" },
] as const;

const STATES = ["idle", "run", "strafe", "backpedal", "cast-run", "jump", "dash"] as const;

interface SceneModule {
  createRunRenderer(host: HTMLElement): {
    readonly canvas: HTMLCanvasElement;
    draw(snapshot: unknown, dtSeconds: number, input: unknown): void;
    skillCast(info: Record<string, unknown>): void;
    dispose(): void;
  };
}

/** What the page keeps between calls. */
interface Lab {
  play(
    cls: { meshKind: number; skill: string },
    state: string,
  ): { signature: number[]; frames: number };
}

declare global {
  interface Window {
    __playerAnimationLab?: Lab;
  }
}

const distance = (a: number[], b: number[]): number =>
  a.reduce((sum, v, i) => sum + Math.abs(v - b[i]!), 0);

test.describe("@PlayerAnimation", () => {
  test.use({ viewport: { width: 960, height: 640 } });

  test("every state of every class draws and looks different from the others", async ({ page }) => {
    test.setTimeout(600_000);
    const diagnostics = collectErrors(page);
    await page.route("**/", (route) => {
      void route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><title>player animation</title><body style='margin:0;background:#0d0f17'>",
      });
    });
    await page.goto("/");

    await page.evaluate(async () => {
      const url = "/src/render/scene/index.ts";
      const mod = (await import(/* @vite-ignore */ url)) as SceneModule;
      const host = document.createElement("div");
      host.id = "player-animation-host";
      host.style.cssText = "position:fixed;left:0;top:0;width:960px;height:640px;";
      document.body.appendChild(host);
      const renderer = mod.createRunRenderer(host);
      const handle = 2 ** 32 + 1;
      const entities = new Float32Array(7);
      const handles = new Float64Array([handle]);
      let tick = 1;
      let x = 0;
      let y = 0;
      let z = 0;
      let grounded = true;
      const frame = (kindOfLane: number): void => {
        entities.set([1, x, y, z, 0, kindOfLane, 0], 0);
        renderer.draw(
          {
            tick: tick++,
            alpha: 1,
            entities,
            entityHandles: handles,
            orbValues: new Float32Array(1),
            player: { handle, x, y, z, rotY: 0, grounded },
            lockOnHandle: null,
            bosses: [],
          },
          1 / 60,
          null,
        );
      };
      const probe = document.createElement("canvas");
      probe.width = 16;
      probe.height = 16;
      const ctx = probe.getContext("2d", { willReadFrequently: true })!;
      /** A 16 x 16 downsample of the middle of the canvas, where the model stands. */
      const signature = (): number[] => {
        const c = renderer.canvas;
        const w = c.width * 0.4;
        const h = c.height * 0.5;
        ctx.drawImage(c, (c.width - w) / 2, c.height * 0.3, w, h, 0, 0, 16, 16);
        return Array.from(ctx.getImageData(0, 0, 16, 16).data);
      };
      const lab: Lab = {
        play(cls, state) {
          x = y = z = 0;
          grounded = true;
          let frames = 0;
          const run = (n: number, vx: number, vz: number, each?: (i: number) => void): void => {
            for (let i = 0; i < n; i += 1) {
              x += vx / 60;
              z += vz / 60;
              each?.(i);
              frame(cls.meshKind);
              frames += 1;
            }
          };
          run(60, 0, 0); // settle: every state starts from a standing player
          if (state === "idle") run(60, 0, 0);
          else if (state === "run") run(90, 0, 6);
          else if (state === "strafe") run(90, -6, 0);
          else if (state === "backpedal") run(90, 0, -6);
          else if (state === "cast-run") {
            run(60, 0, 6);
            renderer.skillCast({ skillId: cls.skill, x, y, z, targetHandle: 0 });
            run(8, 0, 6);
          } else if (state === "jump") {
            // 8.9 m/s up under 22 m/s², stopped on the way up (R-3.6)
            const vy0 = 8.9;
            for (let i = 0; i < 20; i += 1) {
              const t = (i + 1) / 60;
              y = vy0 * t - 11 * t * t;
              grounded = false;
              frame(cls.meshKind);
              frames += 1;
            }
          } else if (state === "dash") {
            run(30, 0, 6);
            run(6, 0, 40); // R-3.8: 40 m/s
          }
          return { signature: signature(), frames };
        },
      };
      window.__playerAnimationLab = lab;
    });

    mkdirSync(ARTIFACTS, { recursive: true });
    for (const cls of CLASSES) {
      const signatures: Record<string, number[]> = {};
      // The model loads asynchronously; the first states are drawn only once it has.
      await page.waitForTimeout(2500);
      for (const state of STATES) {
        const out = await page.evaluate(({ c, s }) => window.__playerAnimationLab!.play(c, s), {
          c: { meshKind: cls.meshKind, skill: cls.skill },
          s: state,
        });
        signatures[state] = out.signature;
        const png = resolve(ARTIFACTS, `${cls.name}-${state}.png`);
        await page.locator("#player-animation-host").screenshot({ path: png });
        expect(statSync(png).size).toBeGreaterThan(0);
      }
      for (let i = 0; i < STATES.length; i += 1) {
        for (let j = i + 1; j < STATES.length; j += 1) {
          expect(
            distance(signatures[STATES[i]!]!, signatures[STATES[j]!]!),
            `${cls.name}: ${STATES[i]} vs ${STATES[j]}`,
          ).toBeGreaterThan(300);
        }
      }
    }
    assertNoErrors(diagnostics);
  });
});
