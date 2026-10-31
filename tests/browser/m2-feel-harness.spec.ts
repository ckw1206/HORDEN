import { test, expect } from "@playwright/test";
import { mkdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { collectErrors, assertNoErrors } from "./m0-canvas.assert";
import { decodePngStats } from "./png-decode";

/**
 * `[M2]` — the browser half of `15-roadmap.md` §11.3's feel-check harness, per
 * `14-testing.md` §15.5's M2 row.
 *
 * **Capture plus a pixel-derived assertion.** `15` §11.3.5 and `14` §15.5 record
 * M2's browser row as **"None — no Playwright assertion"**: the thing being
 * judged (does a hit read?) is human and cannot be asserted. What *can* be
 * asserted is that the capture is a **real render**, not a blank page — and this
 * spec asserts exactly that, because the previous `statSync(path).size > 0`
 * check could not fail: a 14,529-byte PNG of a blank screen passes it
 * (`AGENTS.md` §6: a check whose result is the same under both hypotheses is not
 * evidence).
 *
 * **Two directions.** The spec decodes the captured canvas PNG and asserts it
 * carries more than one colour and at least one non-background pixel — then
 * drives a vacuity control (`__renderEmpty`, which draws one empty frame) and
 * asserts the same metric collapses to **one colour and zero** non-background
 * pixels. A threshold a blank render also passed would be the defect.
 *
 * The PNG is written to **`docs/evidence/M2/`**, a committed path (`14` §15):
 * the previous `artifacts/` target is gitignored scratch.
 *
 * The grep tag `@M2` is what `pnpm run test:browser -- --grep "@M2"` selects.
 */

const EVIDENCE = resolve(dirname(fileURLToPath(import.meta.url)), "../../docs/evidence/M2");
const SCRATCH = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/playtest");

/** The lab canvas's cleared colour, `gl.clearColor(0.05,0.06,0.09,1)` → (13,15,23). */
const BACKGROUND: readonly [number, number, number] = [13, 15, 23];

test.describe("[M2] §11.3 feel-check harness", () => {
  for (const lab of ["damage", "status"] as const) {
    test(`@M2 the ${lab} lab renders real pixels and is capturable`, async ({ page }) => {
      const diagnostics = collectErrors(page);
      // A viewport large enough that the 1280×720 canvas is fully visible.
      await page.setViewportSize({ width: 1288, height: 1500 });
      await page.goto(`/?feel=1&lab=${lab}`);

      // The harness writes its marker into the DOM (15 §11.3.1); wait for it so
      // the capture is of a rendered lab, not of a boot that has not mounted.
      await page.locator("[data-harness-marker]").waitFor({ state: "attached" });
      // One animation frame's worth of settling so the first hits are drawn.
      await page.waitForTimeout(500);

      mkdirSync(EVIDENCE, { recursive: true });
      mkdirSync(SCRATCH, { recursive: true });

      // The committed evidence is the full-page capture (1288×1500, the size the
      // T30 brief records). `pnpm feel --lab <kind>` writes the same path with
      // the same shape, so either producer yields a comparable artifact.
      const screenshot = resolve(EVIDENCE, `M2-${lab}-lab.png`);
      await page.screenshot({ path: screenshot, fullPage: true });
      expect(statSync(screenshot).size, `M2-${lab}-lab.png must be non-empty`).toBeGreaterThan(0);

      // The pixel assertion reads the lab canvas itself, where an empty render is
      // a single flat colour. The canvas carries quads, so a real render has more
      // than one colour and non-background pixels; blank input cannot satisfy it.
      const canvas = page.locator("[data-harness-marker] canvas");
      const canvasShot = resolve(SCRATCH, `M2-${lab}-lab.canvas.png`);
      await canvas.screenshot({ path: canvasShot });
      const rendered = decodePngStats(canvasShot, BACKGROUND);
      expect(
        rendered.distinctColours,
        "a real lab render has more than one colour",
      ).toBeGreaterThan(1);
      expect(
        rendered.nonBackgroundPixels,
        "a real lab render draws non-background pixels",
      ).toBeGreaterThan(0);

      // The control: draw one empty frame, re-read the same metric. It must
      // collapse — one colour, zero non-background pixels. Without this the
      // assertion above would also pass a blank render (AGENTS.md §6).
      await page.evaluate(() => {
        const surface = document.querySelector("[data-harness-marker]");
        (surface as { __renderEmpty?: () => void } | null)?.__renderEmpty?.();
      });
      await page.waitForTimeout(100);
      const controlShot = resolve(SCRATCH, `M2-${lab}-lab.empty.png`);
      await canvas.screenshot({ path: controlShot });
      const empty = decodePngStats(controlShot, BACKGROUND);
      expect(empty.distinctColours, "the empty-frame control collapses to one colour").toBe(1);
      expect(empty.nonBackgroundPixels, "the empty-frame control draws nothing").toBe(0);

      assertNoErrors(diagnostics);
    });
  }
});
