import { test, expect, type Page } from "@playwright/test";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";

/**
 * `[P3-scene]` — the stress scene's honesty and its exit on the production build (D-557, `13`
 * §10.1): the HUD says nothing is saved, the results say so and offer no Keep progress, and Main
 * Menu leaves for a working hub on the page without the parameter, with nothing written to the
 * profile.
 */

async function setHidden(page: Page, hidden: boolean): Promise<void> {
  await page.evaluate((value) => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => value });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
}

async function profileRecordCount(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((settled) => {
        const request = indexedDB.open("horden-save");
        request.addEventListener("error", () => settled(-1));
        request.addEventListener("success", () => {
          const db = request.result;
          if (!db.objectStoreNames.contains("profile")) {
            db.close();
            settled(0);
            return;
          }
          const count = db.transaction("profile").objectStore("profile").count();
          count.addEventListener("success", () => {
            db.close();
            settled(count.result);
          });
        });
      }),
  );
}

test.describe("@P3-scene the stress scene says it saves nothing and leaves for a working hub", () => {
  test("@P3-scene marker, results text, no Keep progress, Main Menu reloads to the hub", async ({
    page,
  }) => {
    const errors = collectErrors(page);
    await page.goto("/?scene=stress&x=1");
    await expect(page.getByTestId("hud-stress-scene")).toHaveText("Stress scene: not saved");

    await expect
      .poll(
        async () => {
          await setHidden(page, true);
          const paused = (await page.getByTestId("pause-menu").count()) > 0;
          if (!paused) await setHidden(page, false);
          return paused;
        },
        { timeout: 20_000, message: "the hidden page pauses" },
      )
      .toBe(true);
    await setHidden(page, false);
    await page.getByTestId("pause-exit").click();
    await page.getByTestId("confirm-danger").click();
    await expect(page.getByTestId("results-screen")).toHaveAttribute("data-stage", "4", {
      timeout: 30_000,
    });

    await expect(page.getByTestId("results-modified")).toHaveText(
      "Stress scene: no progress from this run was saved.",
    );
    await expect(page.getByTestId("results-keep")).toHaveCount(0);
    await expect(page.getByTestId("results-rank-kept")).toHaveCount(0);

    await page.getByTestId("results-main-menu").click();
    await page.waitForURL((url) => !url.searchParams.has("scene"));
    expect(new URL(page.url()).searchParams.get("x")).toBe("1");
    await expect(page.getByTestId("hud-stress-scene")).toHaveCount(0);
    await expect(page.getByTestId("start-screen")).toBeVisible({ timeout: 20_000 });
    expect(await profileRecordCount(page)).toBe(0);
    assertNoErrors(errors);
  });
});
