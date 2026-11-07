import { test, expect, type Page } from "@playwright/test";
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";
import { decodePngStats } from "./png-decode";
import { kindsDrawn, liveInstances, installProbe, readPositions, readProbe } from "./p15-probe";
import { calibrateAxes, fleeUntil, inView, type KeyAxes } from "./p15-bot";
import {
  ARENA_HALF_EXTENT_M,
  ENEMY_INSTANCE_CAPACITY,
  PLAYER_INSTANCE_CAPACITY,
  POOL_ORB_CAPACITY,
  PROJECTILE_INSTANCE_CAPACITY,
} from "@/render/scene";

/**
 * `[P15]` — the look-and-round-loop gate (`15-roadmap.md` §12 P1.5, `14` §15.5; charter §6.5).
 *
 * It runs in the `production` Playwright project: against `vite build` served by `vite
 * preview`, never the dev server. Like the P1 gate, everything is observed from outside the
 * page: the DOM the player sees (`data-testid` values owned by `ui/**`) and what the renderer
 * sends to the GPU (`./p15-probe`).
 *
 * One run on the pinned seed, played by running away from the demons (`./p15-bot`): with no
 * input the player dies within seconds of round 1, and a fixed key pattern dies before the
 * 30 s round clears, so the gate steers from what the renderer was told to draw.
 *
 * 1. the **Dawn Blessing** banner is visible at round 1 (R-19.5: the only eligible event);
 * 2. at least two mesh-kinds are drawn (the player's and a demon's) and no frame exceeds the
 *    draw-call budget (`13` §7.1, High tier);
 * 3. when the round clears, the round-end overlay opens with `data-source="round"` and three
 *    cards (R-19.9); it is captured;
 * 4. picking a card returns to play at round 2.
 *
 * A level-up that opens first is answered with Skip so it never holds the run frozen.
 *
 * **Vacuity controls (`14` §15.4).** The kind counter is run on a synthetic reading of one
 * repeated lane (it must report one kind, so the `>= 2` assertion would fail), and on this
 * run's own first reading, taken before any demon exists. The overlay checks are paired with a
 * frozen-run control: while the round-end choice is open the run timer does not move.
 *
 * Artifacts go to `artifacts/browser/`. `P15-verdict.md`, the owner's verdict on the look
 * (`15` §11.5), is not produced here: it is pending.
 */

const ARTIFACTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/browser");

/** The run seed the page's entropy source returns. */
const PINNED_SEED = 0xc1a5_51c0;

/** Float lengths of the instance-matrix buffers, one per lane class (`09` §3.1). */
const ENEMY_FLOATS = ENEMY_INSTANCE_CAPACITY * 16;
const MATRIX_FLOATS = [
  PLAYER_INSTANCE_CAPACITY * 16,
  ENEMY_FLOATS,
  PROJECTILE_INSTANCE_CAPACITY * 16,
  POOL_ORB_CAPACITY * 16,
];

/** `13` §7.1: the High tier's draw-call budget (`PERF_DRAW_CALL_BUDGET_HIGH`). */
const DRAW_CALL_BUDGET = 150;

/** The demon count the crowd capture waits for (`15` §11.5: "at least 30 demons"). */
const CROWD_MIN = 30;

/** The least demons in front of the camera the crowd capture accepts after the grace period. */
const CROWD_FLOOR = 15;

/** How long the crowd capture waits for the full {@link CROWD_MIN} before settling for the best view. */
const CROWD_GRACE_MS = 90_000;

/** After this long the capture is taken as it stands; the screenshot is evidence, the drawn count is the assertion. */
const CROWD_GIVE_UP_MS = 150_000;

/** Wall time one held direction lasts in the movement pattern, ms. */

async function open(page: Page, options: { waitForGame?: boolean } = {}): Promise<void> {
  await page.addInitScript(installProbe, {
    seed: PINNED_SEED,
    matrixFloats: MATRIX_FLOATS,
    positionFloats: [16, ENEMY_FLOATS],
  });
  await page.goto("/");
  if (options.waitForGame === false) return;
  await expect(page.getByTestId("hud")).toBeVisible();
  await page.locator("[data-game-host]").focus();
}

async function assertPng(path: string): Promise<void> {
  expect(statSync(path).size, `${path} must be non-empty`).toBeGreaterThan(0);
  const stats = decodePngStats(path, [13, 15, 23]);
  expect(stats.distinctColours, `${path} must not be a flat frame`).toBeGreaterThan(8);
}

const read = (page: Page) => (): ReturnType<typeof readPositions> =>
  readPositions(page, ENEMY_FLOATS);

/** Run from the demons until `done`; a choice overlay that opens on the way is skipped. */
const flee = (
  page: Page,
  axes: KeyAxes,
  done: () => Promise<boolean>,
  budgetMs: number,
  what: string,
  skipOverlays: "level" | "any" = "level",
): Promise<void> =>
  fleeUntil(page, {
    axes,
    read: read(page),
    done,
    budgetMs,
    what,
    halfExtentM: ARENA_HALF_EXTENT_M,
    skipOverlays,
  });

const hudTimer = async (page: Page): Promise<string> =>
  ((await page.getByTestId("hud-timer").textContent()) ?? "").trim();

test.describe("[P15] look and the round loop, production build", () => {
  test("@P15 control: a one-lane reading counts one kind, and a blank page reads none", async ({
    page,
  }) => {
    // Synthetic: the same lane drawn repeatedly is one matrix buffer, however many rows.
    const oneLane = {
      matrixBuffers: [{ id: 0, floats: ENEMY_FLOATS, live: 40 }],
    };
    expect(kindsDrawn(oneLane), "one repeated lane is one kind").toBe(1);
    expect(kindsDrawn(oneLane) >= 2, "so the two-kind assertion fails on it").toBe(false);
    expect(
      kindsDrawn({
        matrixBuffers: [
          { id: 0, floats: ENEMY_FLOATS, live: 0 },
          { id: 1, floats: 16, live: 1 },
        ],
      }),
      "a buffer with no live instance is not a kind drawn",
    ).toBe(1);
    expect(
      kindsDrawn({
        matrixBuffers: [
          { id: 0, floats: ENEMY_FLOATS, live: 3 },
          { id: 1, floats: 16, live: 1 },
        ],
      }),
      "two buffers with live instances are two kinds",
    ).toBe(2);

    // Blank page: the same probe on a document with no game reads no kinds, no frames and no
    // draw calls, so a non-zero reading in the main test is the game's.
    await page.route("**/", (route) => {
      void route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><title>blank</title><body style='margin:0'>",
      });
    });
    await open(page, { waitForGame: false });
    await page.waitForTimeout(500);
    const blank = await readProbe(page);
    expect(kindsDrawn(blank), "a blank page draws no kind").toBe(0);
    expect(blank.frames, "a blank page draws no frame").toBe(0);
    expect(blank.maxCalls, "a blank page issues no draw call").toBe(0);
  });

  test("@P15 banner, models, round-end choice and round 2 on the production build", async ({
    page,
  }) => {
    test.setTimeout(420_000);
    const diagnostics = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await open(page);
    mkdirSync(ARTIFACTS, { recursive: true });

    // 1. The first round's event banner names Dawn Blessing (R-19.5).
    const banner = page.getByTestId("event-banner");
    await expect(banner).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("event-banner-name")).toHaveText("Dawn Blessing");
    await expect(page.getByTestId("hud-round")).toContainText("1");
    const bannerShot = resolve(ARTIFACTS, "P15-event-banner.png");
    await page.screenshot({ path: bannerShot });
    await assertPng(bannerShot);

    // 2. At least two mesh-kinds are drawn: the player's and a demon's. The capture waits for
    // a few demons in front of the camera, so the picture shows the models.
    const axes = await calibrateAxes(page, read(page));
    const demonsInView = async (): Promise<number> => {
      const { player, enemies } = await readPositions(page, ENEMY_FLOATS);
      return player === null ? 0 : inView(player, enemies, axes);
    };
    await flee(
      page,
      axes,
      async () => kindsDrawn(await readProbe(page)) >= 2 && (await demonsInView()) >= 3,
      60_000,
      "a demon in front of the camera",
    );
    const modelsShot = resolve(ARTIFACTS, "P15-models.png");
    await page.screenshot({ path: modelsShot });
    await assertPng(modelsShot);
    const modelsReading = await readProbe(page);
    expect(
      kindsDrawn(modelsReading),
      "the player's kind and a demon's kind",
    ).toBeGreaterThanOrEqual(2);

    // 3. The round clears (R-19.2): the round-end overlay opens with three cards.
    const overlay = page.getByTestId("level-up-overlay");
    await flee(
      page,
      axes,
      async () =>
        (await overlay.count()) > 0 && (await overlay.getAttribute("data-source")) === "round",
      120_000,
      "the round-end choice opening",
    );
    await expect(overlay).toHaveAttribute("data-source", "round");
    await expect(page.getByTestId("level-up-title")).toHaveText(/^Round 1 cleared/);
    await expect(page.locator("[data-testid^='level-up-card-']")).toHaveCount(3);
    // Control: the run is frozen while the choice is open, so the overlay is a real stop.
    const frozenAt = await hudTimer(page);
    await page.waitForTimeout(1_500);
    expect(await hudTimer(page), "the run is frozen while the round choice is open").toBe(frozenAt);
    const choiceShot = resolve(ARTIFACTS, "P15-round-choice.png");
    await page.screenshot({ path: choiceShot });
    await assertPng(choiceShot);

    // 4. Selecting a card returns to play, and the round index is 2. The Attribute card is
    // the pick: the offer's power card can be an ability whose delivery kind the build cannot
    // fire yet (`sim/abilities` throws a named error), and that would stop the run, not the
    // gate's subject. The offer's composition (R-19.9) holds an Attribute card.
    const attributeCard = page.locator(".hz-card").filter({
      has: page.locator(".hz-card-tag", { hasText: /^Attribute$/ }),
    });
    await expect(attributeCard.first(), "the offer has an Attribute card (R-19.9)").toBeVisible();
    await attributeCard.first().click();
    await expect(overlay).toHaveCount(0);
    await expect(page.getByTestId("hud-round")).toContainText("2");
    await expect.poll(() => hudTimer(page), { timeout: 10_000 }).not.toBe(frozenAt);

    // 5. A busy scene: keep playing until a crowd of demons is in front of the camera. How
    // many the camera shows depends on where the run drifts, so after a grace period the
    // capture takes the best view seen so far (at least CROWD_FLOOR demons) rather than waiting
    // on one threshold; the drawn count is asserted separately below.
    const crowdStarted = Date.now();
    let bestView = 0;
    await flee(
      page,
      axes,
      async () => {
        const seen = await demonsInView();
        bestView = Math.max(bestView, seen);
        const grace = Date.now() - crowdStarted > CROWD_GRACE_MS;
        const gaveUp = Date.now() - crowdStarted > CROWD_GIVE_UP_MS;
        return (
          seen >= CROWD_MIN || (grace && seen >= Math.max(CROWD_FLOOR, bestView * 0.85)) || gaveUp
        );
      },
      240_000,
      `${CROWD_FLOOR} demons in front of the camera`,
      "any",
    );
    const crowdShot = resolve(ARTIFACTS, "P15-crowd.png");
    await page.screenshot({ path: crowdShot });
    await assertPng(crowdShot);
    const crowd = await readProbe(page);

    expect(
      liveInstances(crowd, ENEMY_FLOATS),
      "a busy late-round scene draws at least CROWD_MIN demons",
    ).toBeGreaterThanOrEqual(CROWD_MIN);

    // Counters: the draw calls stay within the budget on every frame seen (`13` §7.1).
    expect(crowd.frames, "the renderer drew frames").toBeGreaterThan(30);
    expect(crowd.maxCalls, "every frame draws something").toBeGreaterThan(0);
    expect(crowd.maxCalls, "no frame exceeds the draw-call budget (13 §7.1)").toBeLessThanOrEqual(
      DRAW_CALL_BUDGET,
    );
    const roundText = ((await page.getByTestId("hud-round").textContent()) ?? "").replace(
      /\D+/g,
      "",
    );
    writeFileSync(
      resolve(ARTIFACTS, "P15-counters.json"),
      `${JSON.stringify(
        {
          drawCallBudget: DRAW_CALL_BUDGET,
          maxDrawCallsPerFrame: crowd.maxCalls,
          lastFrameDrawCalls: crowd.lastFrame.calls,
          maxTrianglesPerFrame: crowd.maxTriangles,
          lastFrameTriangles: crowd.lastFrame.triangles,
          meshKindsDrawnAtModelsShot: kindsDrawn(modelsReading),
          meshKindsDrawnAtCrowdShot: kindsDrawn(crowd),
          demonsDrawnAtCrowdShot: liveInstances(crowd, ENEMY_FLOATS),
          demonsInViewEstimateAtCrowdShot: await demonsInView(),
          framesObserved: crowd.frames,
          roundIndexAtCrowdShot: Number(roundText),
        },
        null,
        2,
      )}\n`,
      "utf8",
    );
    expect(
      kindsDrawn(crowd),
      "a crowd draws more than one demon kind or the player",
    ).toBeGreaterThanOrEqual(2);
    assertNoErrors(diagnostics);
  });
});
