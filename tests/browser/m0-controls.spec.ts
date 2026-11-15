import { test, expect, type Page } from "@playwright/test";
import {
  assertM0Surface,
  assertNoGameSurface,
  assertStartScreen,
  collectErrors,
} from "./m0-canvas.assert";
import { beginRun } from "./p2-flow";

/**
 * `14-testing.md` §15.4's vacuity controls for the M0 row. §15.4 is explicit
 * that a browser gate is only a gate if it **fails** when the surface is absent:
 * a spec that passes against a blank page is asserting nothing and must be
 * rewritten. These two tests run the *real* `assertM0Surface` helper from
 * `m0-canvas.assert.ts` and require it to reject; they do not restate the
 * assertions, so what they keep live is exactly what the milestone spec asserts.
 *
 * Both carry the `@M0` tag, because §15.4 schedules the controls with the row
 * they keep live rather than running them once.
 */

/** Rejects if the M0 assertions pass on this page — i.e. if the gate is vacuous. */
async function expectM0SurfaceAbsent(page: Page, addErrorListener: boolean): Promise<void> {
  const diagnostics = addErrorListener ? collectErrors(page) : { errors: [] };
  await expect(
    assertM0Surface(page, diagnostics),
    "the M0 spec must FAIL when its surface is absent; passing here means it asserts nothing",
  ).rejects.toThrow();
}

test.describe("[M0] browser vacuity controls (14 §15.4)", () => {
  test("@M0 blank-page control: the M0 assertions fail on an empty document", async ({ page }) => {
    // A server serving an empty document: the app bundle never runs. §15.4's
    // procedure is "run each spec against a server serving an empty document".
    await page.route("**/", (route) => {
      void route.fulfill({ contentType: "text/html", body: "<!doctype html><title></title>" });
    });
    await page.goto("/");
    // Prove the control variable actually varied (AGENTS.md §6): if the real app
    // were served despite the route, the control would pass or fail for the
    // wrong reason. The empty document has no canvas and no app script.
    await expect(page.locator("canvas")).toHaveCount(0);
    await expect(page.locator("script[src='/src/app/main.tsx']")).toHaveCount(0);
    await expectM0SurfaceAbsent(page, true);
    await expect(
      assertStartScreen(page),
      "the Start-screen assertion must FAIL on an empty document",
    ).rejects.toThrow();
  });

  test("@M0 boot control: the M0 assertions fail once the canvas is deleted", async ({ page }) => {
    // `beginRun` bounds Boot→Camp and Camp→HUD at 60 s each (`./p2-flow`); on software GL that
    // path alone can pass the 30 s default budget.
    test.setTimeout(150_000);
    // The app boots normally, then its expected surface is deleted. §15.4 names
    // `window.__horden` deletion because that was the M0 surface it expected;
    // M0's real surface today is the canvas (`14` §15.5's M0 row), so the
    // control deletes that instead — the point is to delete the asserted
    // surface, not a particular element name.
    await page.goto("/");
    await beginRun(page);
    await expect(page.locator("canvas")).toHaveCount(1);
    await page.evaluate(() => {
      document.querySelector("canvas")?.remove();
    });
    await expectM0SurfaceAbsent(page, true);
  });

  test("@M0 boot control: the assertions fail when the canvas is replaced by an unpainted one", async ({
    page,
  }) => {
    // `beginRun` bounds Boot→Camp and Camp→HUD at 60 s each (`./p2-flow`); on software GL that
    // path alone can pass the 30 s default budget.
    test.setTimeout(150_000);
    // A stronger boot control: a canvas element survives but it is not the drawn scene.
    // A spec that only checked "a canvas exists" would pass here, which is the vacuity
    // this control exists to catch; the painted-centre check must reject it.
    await page.goto("/");
    await beginRun(page);
    await expect(page.locator("canvas")).toHaveCount(1);
    await page.evaluate(() => {
      const original = document.querySelector("canvas");
      if (original !== null) {
        const placeholder = document.createElement("canvas");
        placeholder.width = original.width;
        placeholder.height = original.height;
        original.replaceWith(placeholder);
      }
    });
    await expectM0SurfaceAbsent(page, true);
  });

  test("@M0 no-game-surface control: an injected HUD or control is detected on a bare page", async ({
    page,
  }) => {
    // Guard for `assertNoGameSurface` itself: it is only a check if it finds game UI. On a
    // bare document it must PASS (the good direction), then reject once a HUD is injected, and
    // reject again for a control.
    await page.route("**/", (route) => {
      void route.fulfill({ contentType: "text/html", body: "<!doctype html><title></title>" });
    });
    await page.goto("/");
    await assertNoGameSurface(page);
    await page.evaluate(() => {
      const hud = document.createElement("div");
      hud.setAttribute("data-hud", "");
      hud.textContent = "HUD";
      document.body.appendChild(hud);
    });
    await expect(assertNoGameSurface(page)).rejects.toThrow();

    await page.evaluate(() => {
      document.querySelector("[data-hud]")?.remove();
      const button = document.createElement("button");
      button.textContent = "Start";
      document.body.appendChild(button);
    });
    await expect(assertNoGameSurface(page)).rejects.toThrow();
  });
});
