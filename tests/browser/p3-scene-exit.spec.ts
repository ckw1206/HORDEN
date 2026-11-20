import { test, expect, type Page } from "@playwright/test";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";
import { throttleCpu } from "./support/cpu-throttle";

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

/**
 * The stress scene under software WebGL is the heaviest page the gates load, and every step here
 * waits on it: the whole flow takes 17 s on a fast desktop and 31 to 38 s with the browser held
 * to efficiency cores and `PW_CPU_THROTTLE` at 6 to 10, where the slowest single step (the
 * hidden page pausing) takes 12 s. The budgets leave about five times that.
 */
const TEST_BUDGET_MS = 180_000;
const STEP_MS = 60_000;

test.describe("@P3-scene the stress scene says it saves nothing and leaves for a working hub", () => {
  test("@P3-scene marker, results text, no Keep progress, Main Menu reloads to the hub", async ({
    page,
  }) => {
    test.setTimeout(TEST_BUDGET_MS);
    const errors = collectErrors(page);
    await throttleCpu(page);
    await page.goto("/?scene=stress&x=1");
    await expect(page.getByTestId("hud-stress-scene")).toHaveText("Stress scene: not saved", {
      timeout: STEP_MS,
    });

    await expect
      .poll(
        async () => {
          await setHidden(page, true);
          const paused = (await page.getByTestId("pause-menu").count()) > 0;
          if (!paused) await setHidden(page, false);
          return paused;
        },
        { timeout: STEP_MS, message: "the hidden page pauses" },
      )
      .toBe(true);
    await setHidden(page, false);
    await page.getByTestId("pause-exit").click({ timeout: STEP_MS });
    await page.getByTestId("confirm-danger").click({ timeout: STEP_MS });
    await expect(page.getByTestId("results-screen")).toHaveAttribute("data-stage", "4", {
      timeout: STEP_MS,
    });

    await expect(page.getByTestId("results-modified")).toHaveText(
      "Stress scene: no progress from this run was saved.",
    );
    await expect(page.getByTestId("results-keep")).toHaveCount(0);
    await expect(page.getByTestId("results-rank-kept")).toHaveCount(0);

    await page.getByTestId("results-main-menu").click({ timeout: STEP_MS });
    await page.waitForURL((url) => !url.searchParams.has("scene"), { timeout: STEP_MS });
    expect(new URL(page.url()).searchParams.get("x")).toBe("1");
    await expect(page.getByTestId("hud-stress-scene")).toHaveCount(0);
    await expect(page.getByTestId("start-screen")).toBeVisible({ timeout: STEP_MS });
    expect(await profileRecordCount(page)).toBe(0);
    assertNoErrors(errors);
  });
});
