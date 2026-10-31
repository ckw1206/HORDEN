import { test, expect } from "@playwright/test";
import { mkdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { collectErrors, assertNoErrors } from "./m0-canvas.assert";

/**
 * `[M2]` — the browser half of `15-roadmap.md` §11.3's feel-check harness, per
 * `14-testing.md` §15.5's M2 row.
 *
 * **Capture-only, by design.** `15` §11.3.5 and `14` §15.5 record M2's browser row
 * as **"None — no Playwright assertion"**: the thing being judged (does a hit
 * read?) is human and cannot be asserted, and §11.3.5 names a spec that "asserts
 * the harness booted" as a fake gate. So this spec does **not** assert the judged
 * thing. It does the two machine-checkable, non-fake things §15.2 requires of any
 * evidence run:
 *
 * 1. the capture exists and is **non-empty** — a zero-byte PNG is the vacuous
 *    artifact §15.2's gate forbids; and
 * 2. the page booted with **no error-level console message and no pageerror**.
 *
 * The capture is the owner-accepted artifact `15` §11.5's M2 row names.
 *
 * The grep tag `@M2` is what `pnpm run test:browser -- --grep "@M2"` selects.
 */

const ARTIFACTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/playtest");

test.describe("[M2] §11.3 feel-check harness", () => {
  for (const lab of ["damage", "status"] as const) {
    test(`@M2 the ${lab} lab renders and is capturable`, async ({ page }) => {
      const diagnostics = collectErrors(page);
      await page.goto(`/?feel=1&lab=${lab}`);

      // The harness writes its marker into the DOM (15 §11.3.1); wait for it so
      // the capture is of a rendered lab, not of a boot that has not mounted.
      await page.locator("[data-harness-marker]").waitFor({ state: "attached" });
      // One animation frame's worth of settling so the first hits are drawn.
      await page.waitForTimeout(500);

      mkdirSync(ARTIFACTS, { recursive: true });
      const screenshot = resolve(ARTIFACTS, `M2-${lab}-lab.png`);
      await page.screenshot({ path: screenshot, fullPage: true });
      // A zero-byte PNG is the vacuous artifact §15.2's gate forbids.
      expect(statSync(screenshot).size, `M2-${lab}-lab.png must be non-empty`).toBeGreaterThan(0);

      assertNoErrors(diagnostics);
    });
  }
});
