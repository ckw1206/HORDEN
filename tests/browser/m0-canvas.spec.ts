import { test, expect } from "@playwright/test";
import { mkdirSync, writeFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  assertCanvasPainted,
  assertStartScreen,
  assertNoErrors,
  collectErrors,
} from "./m0-canvas.assert";
import { beginRun } from "./p2-flow";

/**
 * `[M0]` — the boot row of 14-testing.md §15.5 (15-roadmap.md §5 M0): the page mounts one
 * WebGL2 `<canvas>` that is painted, and a freshly booted run shows no menu, dialog or control.
 *
 * M0 originally asserted a *blank* canvas and no UI at all. The page is the game now (P1), so
 * "blank" and "no HUD" are false by design: the canvas holds the lit ground and the player, and
 * the read-only HUD is on screen. What stays true, and what these assertions keep, is that the
 * canvas boots with a WebGL2 context and zero console errors and that nothing interactive is
 * present before the player has done anything.
 *
 * The grep tag `@M0` is what `pnpm exec playwright test --grep "@M0"` selects.
 * The vacuity controls in `m0-controls.spec.ts` carry the same tag, because
 * §15.4 schedules them with the row they keep live.
 */

const ARTIFACTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/browser");

test.describe("[M0] boot", () => {
  test("@M0 the page opens on the Start screen, and beginning a run mounts a painted WebGL2 canvas", async ({
    page,
  }) => {
    // `beginRun` bounds Boot→Camp and Camp→HUD at 60 s each (`./p2-flow`); on software GL that
    // path alone can pass the 30 s default budget.
    test.setTimeout(150_000);
    const diagnostics = collectErrors(page);
    await page.goto("/");
    await assertStartScreen(page);
    await beginRun(page);

    // Assert before capturing: 14 §15.5 requires the screenshot be taken after
    // the webgl2 context assertion resolves, so a failed context is never
    // evidenced by a PNG that looks fine.
    await assertCanvasPainted(page);

    mkdirSync(ARTIFACTS, { recursive: true });

    const screenshot = resolve(ARTIFACTS, "M0-canvas.png");
    await page.screenshot({ path: screenshot, fullPage: true });
    // A zero-byte PNG is the vacuous artifact §15.2's gate forbids.
    expect(statSync(screenshot).size, "M0-canvas.png must be non-empty").toBeGreaterThan(0);

    const consoleLog = resolve(ARTIFACTS, "M0-console.log");
    const lines = [
      `url: ${page.url()}`,
      `errors: ${diagnostics.errors.length}`,
      ...diagnostics.errors,
    ];
    writeFileSync(consoleLog, `${lines.join("\n")}\n`, "utf8");
    expect(statSync(consoleLog).size, "M0-console.log must be non-empty").toBeGreaterThan(0);

    assertNoErrors(diagnostics);
  });
});
