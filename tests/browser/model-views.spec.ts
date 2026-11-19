import { test, expect } from "@playwright/test";
import { mkdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { collectErrors, assertNoErrors } from "./m0-canvas.assert";

/**
 * `@ModelViews` — evidence screenshots of the shipped class and boss models, front and back, in
 * a few poses: `artifacts/model-build/<tag>/<model>-<pose>-<side>.png`. `<tag>` is the
 * `MODEL_BUILD_TAG` environment variable (`before` or `after` a model rebuild).
 *
 * Command: `MODEL_BUILD_TAG=after pnpm exec playwright test tests/browser/model-views.spec.ts --project=chromium`.
 */

const TAG = process.env.MODEL_BUILD_TAG ?? "after";
const OUT = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/model-build", TAG);

const HEROES = ["warrior", "archer", "mage"];
const POSES: [string, string, number][] = [
  ["idle", "idle", 0],
  ["jog", "move", 0.25],
  ["sprint", "sprint", 0.2],
  ["roll", "roll", 0.45],
  ["jump", "jump_loop", 0.5],
];
const BOSSES = ["guardian_rootbeast", "finalboss_rootheart"];

test.describe("@ModelViews", () => {
  test("every class and boss draws, front and back", async ({ page }) => {
    test.setTimeout(300_000);
    const diagnostics = collectErrors(page);
    await page.setViewportSize({ width: 480, height: 640 });
    await page.route("**/", (route) => {
      void route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><title>views</title><body style='margin:0'><div id='host' style='width:480px;height:640px'></div>",
      });
    });
    await page.goto("/");
    mkdirSync(OUT, { recursive: true });
    const shots: [string, string, string, string, string, number][] = [];
    for (const h of HEROES)
      for (const [pose, clip, time] of POSES)
        for (const side of ["front", "back"])
          shots.push([
            `${h}-${pose}-${side}`,
            `/assets/models/characters/${h}.glb`,
            "hero",
            clip,
            side,
            time,
          ]);
    for (const b of BOSSES)
      for (const side of ["front", "back"])
        shots.push([
          `${b}-idle-${side}`,
          `/assets/models/bosses/${b}.glb`,
          "boss",
          "idle",
          side,
          0.4,
        ]);
    for (const [name, url, role, clip, side, time] of shots) {
      await page.evaluate(
        async (req) => {
          const url = "/tests/browser/support/model-view.ts";
          const mod = (await import(/* @vite-ignore */ url)) as {
            showModel(host: HTMLElement, r: unknown): Promise<void>;
          };
          await mod.showModel(document.getElementById("host")!, req);
        },
        { url, role, clip, time, side },
      );
      const png = resolve(OUT, `${name}.png`);
      await page.locator("#host").screenshot({ path: png });
      expect(statSync(png).size).toBeGreaterThan(2000);
    }
    assertNoErrors(diagnostics);
  });
});
