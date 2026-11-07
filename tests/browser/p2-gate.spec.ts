import { test, expect, type Page } from "@playwright/test";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ARENA_HALF_EXTENT_M,
  ENEMY_INSTANCE_CAPACITY,
  PLAYER_INSTANCE_CAPACITY,
  POOL_ORB_CAPACITY,
  PROJECTILE_INSTANCE_CAPACITY,
} from "@/render/scene";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";
import { beginRun, beginRunFromMainMenu, openMainMenu } from "./p2-flow";
import { calibrateAxes, fleeUntil, type KeyAxes } from "./p15-bot";
import { installProbe, kindsDrawn, readPositions, readProbe } from "./p15-probe";
import { decodePngStats } from "./png-decode";

/**
 * `[P2]` — the menus, hub, kinematics, boss and save-flow gate (`15-roadmap.md` §12 P2, `14`
 * §15.5; charter §6.5).
 *
 * It runs in the `production` Playwright project, against `vite build` served by `vite
 * preview`. Like the P1 and P1.5 gates, everything is observed from outside the page: the DOM a
 * player sees (`data-testid` values owned by `ui/**`) and the matrices the renderer uploads to
 * the GPU (`./p15-probe`). The run seed is pinned through the page's entropy source; the app is
 * not told and no sim constant changes (`DECISIONS.md` D-94). The spec runs in real time.
 *
 * A full Classic victory takes about 18 real minutes in a browser, so it is proven by the
 * headless bot gate (`tests/headless/p2-classic-victory.test.ts`); this gate proves the flow and
 * the surfaces (`DECISIONS.md` D-285):
 *
 * - `flow`: Start, Boot, Main menu, Character select (a locked creature cannot advance, Emberling
 *   is selected), Mode select (Classic, Normal), Begin run; the HUD shows the region name, wave
 *   strip, dash pips, ability bar and the run-currency row, whose figure rises above zero as the
 *   run banks Essence; a jump changes the player's drawn height and a dash moves it further than
 *   a walk of the same duration.
 * - `save`: Pause, Settings (sensitivity persists across a reload, disabled controls are
 *   labelled), Exit (confirm), results (abandoned), Keep progress, Main menu shows the raised
 *   Essence balance and a reload keeps it; a second run that is not kept leaves it unchanged.
 * - `survival`: Survival on Normal until the first periodic boss, whose bar appears.
 *
 * **Vacuity controls (`14` §15.4).** The jump and dash readers are run against a paused page (`R-14.5`)
 * and must report no movement; the dash reader is also run with no `Shift` press; a Survival run
 * with no input must end without a boss bar; a run that is not kept leaves the balance unchanged.
 *
 * Artifacts go to `artifacts/browser/`.
 */

const ARTIFACTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/browser");
const COUNTERS = resolve(ARTIFACTS, "P2-counters.json");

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

const NOT_IN_PHASE = "not in this phase";

/** The draw-call budget of `13` §7.1, High tier. */
const DRAW_CALL_BUDGET = 150;

async function prepare(page: Page): Promise<void> {
  await page.addInitScript(installProbe, {
    seed: PINNED_SEED,
    matrixFloats: MATRIX_FLOATS,
    positionFloats: [16, ENEMY_FLOATS],
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  mkdirSync(ARTIFACTS, { recursive: true });
}

const read = (page: Page) => (): ReturnType<typeof readPositions> =>
  readPositions(page, ENEMY_FLOATS);

function mergeCounters(update: Record<string, unknown>): void {
  const current: Record<string, unknown> = existsSync(COUNTERS)
    ? (JSON.parse(readFileSync(COUNTERS, "utf8")) as Record<string, unknown>)
    : {};
  writeFileSync(COUNTERS, `${JSON.stringify({ ...current, ...update }, null, 2)}\n`, "utf8");
}

async function assertPng(path: string): Promise<void> {
  expect(statSync(path).size, `${path} must be non-empty`).toBeGreaterThan(0);
  const stats = decodePngStats(path, [13, 15, 23]);
  expect(stats.distinctColours, `${path} must not be a flat frame`).toBeGreaterThan(3);
}

async function shot(page: Page, name: string): Promise<void> {
  const path = resolve(ARTIFACTS, name);
  await page.screenshot({ path });
  await assertPng(path);
}

/** The player matrix as last uploaded, or null. */
async function playerMatrix(page: Page): Promise<number[] | null> {
  return page.evaluate(() => {
    const s = (
      window as unknown as {
        __p15Probe: { buffers: Array<{ floats: number; data: Float32Array | null }> };
      }
    ).__p15Probe;
    for (const buffer of s.buffers) {
      if (buffer.floats === 16 && buffer.data !== null && buffer.data[15] === 1) {
        return Array.from(buffer.data);
      }
    }
    return null;
  });
}

interface Sample {
  readonly minY: number;
  readonly maxY: number;
  readonly endY: number;
  readonly startX: number;
  readonly startZ: number;
  readonly endX: number;
  readonly endZ: number;
}

/**
 * Sample the player's drawn matrix every animation frame for `ms`, in the page. The promise is
 * returned unawaited by the caller so keys can be pressed meanwhile.
 */
function sampleWindow(page: Page, ms: number): Promise<Sample> {
  return page.evaluate(
    (windowMs) =>
      new Promise<Sample>((resolveSample) => {
        const s = (
          window as unknown as {
            __p15Probe: { buffers: Array<{ floats: number; data: Float32Array | null }> };
          }
        ).__p15Probe;
        const matrix = (): Float32Array | null => {
          for (const buffer of s.buffers) {
            if (buffer.floats === 16 && buffer.data !== null && buffer.data[15] === 1) {
              return buffer.data;
            }
          }
          return null;
        };
        const first = matrix();
        if (first === null) throw new Error("the player has not been drawn");
        const start = { x: first[12]!, z: first[14]! };
        let minY = first[13]!;
        let maxY = first[13]!;
        let endY = first[13]!;
        let end = start;
        const began = performance.now();
        const tick = (): void => {
          const m = matrix();
          if (m !== null) {
            minY = Math.min(minY, m[13]!);
            maxY = Math.max(maxY, m[13]!);
            endY = m[13]!;
            end = { x: m[12]!, z: m[14]! };
          }
          if (performance.now() - began < windowMs) requestAnimationFrame(tick);
          else {
            resolveSample({
              minY,
              maxY,
              endY,
              startX: start.x,
              startZ: start.z,
              endX: end.x,
              endZ: end.z,
            });
          }
        };
        requestAnimationFrame(tick);
      }),
    ms,
  );
}

const litPips = (page: Page): Promise<number> =>
  page.locator('[data-testid^="hud-dash-pip-"][data-state="lit"]').count();

/** The H8 run-currency figure on the HUD ("Essence 11"). */
async function hudEssence(page: Page): Promise<number> {
  const text = ((await page.getByTestId("hud-essence").textContent()) ?? "").trim();
  const match = /(\d+)\s*$/.exec(text);
  if (match === null) throw new Error(`no run Essence figure in "${text}"`);
  return Number(match[1]);
}

const planar = (s: Sample): number => Math.hypot(s.endX - s.startX, s.endZ - s.startZ);

/** Pause the run the way a hidden page does (`R-14.5`). */
async function setHidden(page: Page, hidden: boolean): Promise<void> {
  await page.evaluate((value) => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => value });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
}

/**
 * Pause the run the way a hidden page does (`R-14.5`). A choice overlay that opened in the
 * meantime is answered with Skip first: only a live phase (`RUN_ACTIVE`/`BOSS_INTRO`) pauses
 * when the page hides, so hiding over an open offer shows no pause menu.
 */
async function openPause(page: Page): Promise<void> {
  await expect
    .poll(
      async () => {
        await skipOverlay(page);
        await setHidden(page, true);
        const paused = (await page.getByTestId("pause-menu").count()) > 0;
        if (!paused) await setHidden(page, false);
        return paused;
      },
      { timeout: 20_000, message: "the hidden page pauses" },
    )
    .toBe(true);
  await setHidden(page, false);
}

async function menuEssence(page: Page): Promise<number> {
  const text = (await page.getByTestId("menu-essence").textContent()) ?? "";
  const match = /(\d+)\s*$/.exec(text.trim());
  if (match === null) throw new Error(`no Essence balance in "${text}"`);
  return Number(match[1]);
}

/** Skip any open choice overlay once. */
async function skipOverlay(page: Page): Promise<void> {
  if (await page.getByTestId("level-up-skip").isVisible()) {
    await page.getByTestId("level-up-skip").click();
  }
}

/** Run away from the demons, kiting, until the player has reached `level`. */
async function playUntilLevel(
  page: Page,
  axes: KeyAxes,
  level: number,
  what: string,
): Promise<void> {
  const levelNow = async (): Promise<number> =>
    Number(((await page.getByTestId("hud-level").textContent()) ?? "").replace(/\D+/g, ""));
  await fleeUntil(page, {
    axes,
    read: read(page),
    done: async () => (await levelNow()) >= level,
    // The bot earns XP only in kills by its auto-firing abilities, and a flee at the
    // default 14 m threat radius holds the chasing pack along the 16 m ability-reach edge:
    // measured drives crawled to 12/13 XP and then droughted for minutes at full HP. A
    // 8 m radius keeps the pursuers inside the reach so kills — and XP — keep paying out;
    // the budget still bounds the drive.
    budgetMs: 300_000,
    what,
    halfExtentM: ARENA_HALF_EXTENT_M,
    threatRadiusM: 8,
    skipOverlays: "any",
    answerLevelWith: "pick",
    kite: true,
  });
}

/** The run timer, in whole seconds ("Time 01:23" on the HUD). */
async function timerSeconds(page: Page): Promise<number> {
  const match = /(\d+):(\d+)/.exec((await page.getByTestId("hud-timer").textContent()) ?? "");
  return match === null ? -1 : Number(match[1]) * 60 + Number(match[2]);
}

/** Wait until the run timer advances: the sim is running again (phase `RUN_ACTIVE`). */
async function expectRunningAgain(page: Page): Promise<void> {
  const before = await timerSeconds(page);
  await expect
    .poll(() => timerSeconds(page), {
      timeout: 15_000,
      message: "the run timer advances after the pick: RUN_ACTIVE is back",
    })
    .toBeGreaterThan(before);
}

/** Pause, Exit, confirm; resolves on the results screen once its reveal has finished. */
async function abandonRun(page: Page): Promise<void> {
  await openPause(page);
  await page.getByTestId("pause-exit").click();
  await expect(page.getByTestId("pause-confirm")).toBeVisible();
  await page.getByTestId("pause-confirm-yes").click();
  await expect(page.getByTestId("results-screen")).toBeVisible();
  await expect(page.getByTestId("results-screen")).toHaveAttribute("data-stage", "4", {
    timeout: 30_000,
  });
}

async function resultsEssence(page: Page): Promise<number> {
  return Number(((await page.getByTestId("results-essence-total").textContent()) ?? "").trim());
}

/**
 * The committed profile document as the page's IndexedDB holds it (db `horden-save`, store
 * `profile`, key `local`, stored as the `12` §4 text envelope — the document is its payload),
 * so a saved balance is proven in storage itself, not only on the menu. `null` while no record
 * is committed: a true first launch leaves the slot absent until the first commit
 * (`12` §7.1 F1 — nothing is written for an absent record).
 */
async function profileRecord(page: Page): Promise<Record<string, unknown> | null> {
  return page.evaluate(
    () =>
      new Promise<Record<string, unknown> | null>((settled, failed) => {
        const request = indexedDB.open("horden-save", 1);
        request.addEventListener("error", () => failed(new Error("could not open horden-save")));
        request.addEventListener("success", () => {
          const db = request.result;
          const get = db.transaction("profile", "readonly").objectStore("profile").get("local");
          get.addEventListener("success", () => {
            db.close();
            const raw = get.result as unknown;
            if (raw === undefined) {
              settled(null);
              return;
            }
            const envelope: Record<string, unknown> =
              typeof raw === "string"
                ? (JSON.parse(raw) as Record<string, unknown>)
                : (JSON.parse(JSON.stringify(raw)) as Record<string, unknown>);
            settled((envelope["payload"] ?? {}) as Record<string, unknown>);
          });
          get.addEventListener("error", () =>
            failed(new Error("could not read the profile store")),
          );
        });
      }),
  );
}

/** The stored Essence balance in a profile record (`currency.essenceBalance`). */
function storedEssence(record: Record<string, unknown>): number {
  const currency = record["currency"] as { essenceBalance?: number } | undefined;
  const balance = currency?.essenceBalance;
  if (typeof balance !== "number") throw new Error("the profile record has no essenceBalance");
  return balance;
}

test.describe("[P2] menus, kinematics, saving and bosses on the production build", () => {
  test("@P2 flow: hub screens, the run's HUD, a jump and a dash", async ({ page }) => {
    test.setTimeout(240_000);
    const diagnostics = collectErrors(page);
    await prepare(page);
    await page.goto("/");

    // (a) Start -> Boot -> Main menu.
    await expect(page.getByTestId("start-screen")).toBeVisible();
    await openMainMenu(page);
    await expect(page.getByTestId("menu-essence")).toContainText("0");
    await shot(page, "P2-main-menu.png");

    // Character select: one creature is selectable on a fresh profile; a locked one cannot advance.
    await page.getByTestId("menu-play").click();
    await expect(page.getByTestId("character-select")).toBeVisible();
    await expect(page.getByTestId("roster-emberling")).toHaveAttribute("data-locked", "false");
    for (const locked of ["aquafin", "thornback"]) {
      await expect(page.getByTestId(`roster-${locked}`)).toHaveAttribute("data-locked", "true");
      await page.getByTestId(`roster-${locked}-radio`).check();
      await expect(page.getByTestId("locked-banner")).toBeVisible();
      await expect(page.getByTestId("select")).toBeDisabled();
    }
    await page.getByTestId("roster-emberling-radio").check();
    await expect(page.getByTestId("detail-name")).toHaveText(/Emberling/);
    await expect(page.getByTestId("detail-passive")).toContainText(NOT_IN_PHASE);
    await expect(page.getByTestId("select")).toBeEnabled();
    await shot(page, "P2-character-select.png");
    await page.getByTestId("select").click();

    // Mode select: three region names in Classic, none in Survival.
    await expect(page.getByTestId("mode-select")).toBeVisible();
    await page.getByTestId("mode-classic").check();
    await page.getByTestId("difficulty-Normal").check();
    await expect(page.getByTestId("region-name")).toHaveCount(3);
    await page.getByTestId("mode-survival").check();
    await expect(page.getByTestId("region-name")).toHaveCount(0);
    await page.getByTestId("mode-classic").check();
    await shot(page, "P2-mode-select.png");
    await page.getByTestId("begin-run").click();

    // (b) The run: HUD surfaces.
    await expect(page.getByTestId("hud")).toBeVisible({ timeout: 60_000 });
    await page.locator("[data-game-host]").focus();
    await expect.poll(async () => (await playerMatrix(page)) !== null).toBe(true);
    await expect(page.getByTestId("hud-region-name")).not.toHaveText("");
    await expect(page.getByTestId("hud-wave-strip")).toBeVisible();
    await expect(page.getByTestId("hud-dash")).toBeVisible();
    await expect(page.getByTestId("hud-abilities")).toBeVisible();
    await expect.poll(() => litPips(page), { message: "a dash pip starts lit" }).toBeGreaterThan(0);
    // H8 is never hidden (`08` §6.2).
    await expect(page.getByTestId("hud-essence")).toBeVisible();

    // Jump: the drawn height rises above its standing value and comes back.
    const ground = (await playerMatrix(page))![13]!;
    const jumpWindow = sampleWindow(page, 1_400);
    await page.keyboard.down("Space");
    await page.waitForTimeout(120);
    await page.keyboard.up("Space");
    const jump = await jumpWindow;
    expect(jump.maxY - ground, "a jump lifts the drawn player").toBeGreaterThan(0.5);
    expect(Math.abs(jump.endY - ground), "the player lands back on the ground").toBeLessThan(0.1);

    // Walk and dash over the same window, held direction W.
    await page.waitForTimeout(1_700);
    const walkWindow = sampleWindow(page, 400);
    await page.keyboard.down("KeyW");
    const walk = await walkWindow;
    const litBeforeWalk = await litPips(page);
    await page.keyboard.up("KeyW");
    expect(litBeforeWalk, "a walk spends no dash charge").toBeGreaterThan(0);
    await page.waitForTimeout(500);

    await expect.poll(() => litPips(page), { timeout: 10_000 }).toBeGreaterThan(0);
    const dashWindow = sampleWindow(page, 400);
    await page.keyboard.down("KeyW");
    await page.waitForTimeout(40);
    await page.keyboard.down("ShiftLeft");
    await expect.poll(() => litPips(page), { timeout: 2_000, intervals: [25] }).toBe(0);
    await page.keyboard.up("ShiftLeft");
    const dash = await dashWindow;
    await page.keyboard.up("KeyW");
    expect(planar(dash), "a dash moves further than a walk of the same duration").toBeGreaterThan(
      planar(walk) * 1.8,
    );
    expect(planar(dash), "a dash covers real ground").toBeGreaterThan(2);
    await expect
      .poll(() => litPips(page), { timeout: 10_000, message: "the dash pip returns" })
      .toBeGreaterThan(0);

    // The pack hunts: the player stands still and the demons drawn on the field close in
    // (`15-roadmap.md` §12 P2: the run shows the player and the enemies moving).
    const huntBefore = await read(page)();
    await page.waitForTimeout(1_500);
    const huntAfter = await read(page)();
    expect(huntBefore.enemies.length, "demons spawn into the run").toBeGreaterThan(0);
    let hunters = 0;
    for (let i = 0; i < Math.min(huntBefore.enemies.length, huntAfter.enemies.length); i += 1) {
      const a = huntBefore.enemies[i];
      const b = huntAfter.enemies[i];
      if (a !== undefined && b !== undefined && Math.hypot(b.x - a.x, b.z - a.z) > 0.2) {
        hunters += 1;
      }
    }
    expect(hunters, "demons chase a standing player: the pack moves").toBeGreaterThan(0);

    // Vacuity: a paused page ignores the same keys, so the readers report nothing.
    await setHidden(page, true);
    await expect(page.getByTestId("pause-menu")).toBeVisible();
    // Let the frame that was in flight settle before the reference reading.
    await page.waitForTimeout(400);
    const frozenGround = (await playerMatrix(page))![13]!;
    // The keys go to the game host, as in play; on the menu's own focus Space would press Resume.
    await page.locator("[data-game-host]").focus();
    const frozenWindow = sampleWindow(page, 600);
    await page.keyboard.down("Space");
    await page.keyboard.down("KeyW");
    await page.keyboard.down("ShiftLeft");
    await page.waitForTimeout(300);
    await page.keyboard.up("ShiftLeft");
    await page.keyboard.up("KeyW");
    await page.keyboard.up("Space");
    const frozen = await frozenWindow;
    // The drawn height carries a small idle sway, so the control is a share of the jump's rise.
    expect(frozen.maxY - frozenGround, "a paused run does not jump").toBeLessThan(
      (jump.maxY - ground) * 0.2,
    );
    expect(planar(frozen), "a paused run does not move").toBeLessThan(0.01);
    expect(await litPips(page), "a paused run spends no dash charge").toBeGreaterThan(0);
    await setHidden(page, false);
    await page.getByTestId("pause-resume").click();
    await expect(page.getByTestId("pause-menu")).toHaveCount(0);

    // Vacuity: with no Shift press the dash assertions fail.
    await page.waitForTimeout(1_700);
    const noShiftWindow = sampleWindow(page, 400);
    await page.keyboard.down("KeyW");
    await page.waitForTimeout(200);
    const litNoShift = await litPips(page);
    const noShift = await noShiftWindow;
    await page.keyboard.up("KeyW");
    expect(litNoShift, "with no Shift the dash pip stays lit").toBeGreaterThan(0);
    expect(planar(noShift), "with no Shift the run is a walk").toBeLessThanOrEqual(
      planar(dash) / 1.8,
    );

    // The scene and the HUD, captured while the run is live.
    await expect
      .poll(async () => kindsDrawn(await readProbe(page)), { timeout: 30_000 })
      .toBeGreaterThanOrEqual(2);
    // The run's kills bank Essence directly (`R-9.3`, `R-15.4`), so the H8 figure is above
    // zero while the run is live; a run that earned nothing can never satisfy this (`08` §6.2).
    await expect
      .poll(() => hudEssence(page), { timeout: 60_000, message: "the run has earned Essence" })
      .toBeGreaterThan(0);
    const essenceOnHud = await hudEssence(page);
    await shot(page, "P2-run-hud.png");
    const probe = await readProbe(page);
    expect(probe.maxCalls, "no frame exceeds the draw-call budget").toBeLessThanOrEqual(
      DRAW_CALL_BUDGET,
    );
    mergeCounters({
      flow: {
        groundY: ground,
        jumpMaxY: jump.maxY,
        jumpRise: jump.maxY - ground,
        jumpEndY: jump.endY,
        walkMetres: planar(walk),
        dashMetres: planar(dash),
        noShiftMetres: planar(noShift),
        frozenRise: frozen.maxY - frozenGround,
        frozenMetres: planar(frozen),
        hudEssence: essenceOnHud,
        kindsDrawn: kindsDrawn(probe),
        maxDrawCalls: probe.maxCalls,
        maxTriangles: probe.maxTriangles,
        frames: probe.frames,
      },
    });
    assertNoErrors(diagnostics);
  });

  test("@P2 save: settings persist, an abandoned run is kept or not as asked", async ({ page }) => {
    test.setTimeout(900_000);
    const diagnostics = collectErrors(page);
    await prepare(page);
    await page.goto("/");
    await beginRun(page);
    await page.locator("[data-game-host]").focus();
    await expect.poll(async () => (await playerMatrix(page)) !== null).toBe(true);
    const axes = await calibrateAxes(page, read(page));

    // (c) Pause -> Settings: sensitivity persists; unbuilt controls are disabled and labelled.
    await openPause(page);
    await shot(page, "P2-pause.png");
    for (const id of ["build-inspector", "run-statistics"]) {
      const panel = page.getByTestId(`pause-${id}`);
      await expect(panel).toHaveAttribute("data-disabled", "true");
      await expect(panel).toContainText(NOT_IN_PHASE);
    }
    await page.getByTestId("pause-settings").click();
    await expect(page.getByTestId("settings-overlay")).toBeVisible();
    for (const id of [
      "graphics",
      "master-volume",
      "music-volume",
      "sfx-volume",
      "damage-numbers",
    ]) {
      await expect(page.getByTestId(`setting-${id}-control`), id).toBeDisabled();
      await expect(page.getByTestId(`setting-${id}-label`), id).toContainText(NOT_IN_PHASE);
    }
    const sensitivity = page.getByTestId("setting-cam-sensitivity-control");
    await expect(sensitivity).toBeEnabled();
    await sensitivity.fill("2.5");
    await expect(sensitivity).toHaveValue("2.5");
    await page.getByTestId("settings-back").click();
    await expect(page.getByTestId("settings-overlay")).toHaveCount(0);
    await page.getByTestId("pause-resume").click();
    await expect(page.getByTestId("pause-menu")).toHaveCount(0);

    // Earn Essence: play until a kill has paid out XP and the player has levelled, picking
    // the first card of each level-up offer on the way (a round-end offer is skipped).
    await playUntilLevel(page, axes, 2, "reaching level 2");
    await skipOverlay(page);
    await expect(page.getByTestId("level-up-overlay"), "the pick closed the offer").toHaveCount(0);
    await expectRunningAgain(page);

    // (d) Pause -> Exit (confirm) -> results (abandoned) -> Keep progress.
    await abandonRun(page);
    await expect(page.getByTestId("results-screen")).toHaveAttribute("data-outcome", "abandoned");
    await expect(page.getByTestId("results-headline")).not.toHaveText("");
    await expect(page.getByTestId("results-stats")).toBeVisible();
    await expect(page.getByTestId("results-essence-section")).toBeVisible();
    const earned = await resultsEssence(page);
    expect(
      earned,
      "the abandoned run earned Essence, so a zero balance cannot pass",
    ).toBeGreaterThan(0);
    await expect(page.getByTestId("results-unbanked")).toBeVisible();
    await shot(page, "P2-results.png");
    const savedBefore = await profileRecord(page);
    writeFileSync(
      resolve(ARTIFACTS, "P2-saved-before.json"),
      `${JSON.stringify(savedBefore ?? { absent: true }, null, 2)}\n`,
      "utf8",
    );
    expect(
      savedBefore,
      "a first launch has no committed profile record at all (`12` §7.1 F1 writes nothing for an absent record), so no stored balance exists before Keep",
    ).toBeNull();
    await page.getByTestId("results-keep").click();
    await expect(page.getByTestId("results-kept")).toBeVisible({ timeout: 30_000 });
    const savedAfter = await profileRecord(page);
    writeFileSync(
      resolve(ARTIFACTS, "P2-saved-after.json"),
      `${JSON.stringify(savedAfter, null, 2)}\n`,
      "utf8",
    );
    if (savedAfter === null) throw new Error("Keep committed no profile record at all");
    expect(storedEssence(savedAfter), "Keep writes the earned Essence into IndexedDB, once").toBe(
      earned,
    );
    await page.getByTestId("results-main-menu").click();
    await expect(page.getByTestId("main-menu")).toBeVisible();
    const kept = await menuEssence(page);
    expect(kept, "Main menu shows the kept Essence, once").toBe(earned);

    // Reload: the balance and the sensitivity persist.
    await page.reload();
    await openMainMenu(page);
    expect(await menuEssence(page), "the balance persists after reload").toBe(kept);
    await page.getByTestId("menu-settings").click();
    await expect(page.getByTestId("setting-cam-sensitivity-control")).toHaveValue("2.5");
    await page.getByTestId("settings-back").click();

    // (f) Vacuity: a run that is not kept credits nothing it was not asked to keep.
    await beginRunFromMainMenu(page);
    await expect(page.getByTestId("hud")).toBeVisible({ timeout: 60_000 });
    await page.locator("[data-game-host]").focus();
    await expect.poll(async () => (await playerMatrix(page)) !== null).toBe(true);
    const axesB = await calibrateAxes(page, read(page));
    await playUntilLevel(page, axesB, 2, "reaching level 2 in the second run");
    await skipOverlay(page);
    await abandonRun(page);
    const earnedB = await resultsEssence(page);
    expect(
      earnedB,
      "the unkept run earned Essence, so an unchanged balance is not vacuous",
    ).toBeGreaterThan(0);
    await page.getByTestId("results-main-menu").click();
    await expect(page.getByTestId("main-menu")).toBeVisible();
    expect(await menuEssence(page), "no Keep click means the balance is unchanged").toBe(kept);
    await page.reload();
    await openMainMenu(page);
    expect(await menuEssence(page), "the balance is unchanged after reload").toBe(kept);

    mergeCounters({
      save: { earnedKept: earned, balanceAfterKeep: kept, earnedNotKept: earnedB },
    });
    assertNoErrors(diagnostics);
  });

  test("@P2 survival: the first periodic boss shows its bar; no input shows none", async ({
    page,
  }) => {
    test.setTimeout(900_000);
    const diagnostics = collectErrors(page);
    await prepare(page);

    // Vacuity: with no input the player dies before a boss exists.
    await page.goto("/");
    await beginRun(page, { mode: "survival" });
    await page.locator("[data-game-host]").focus();
    const idleStart = Date.now();
    while (!(await page.getByTestId("results-screen").isVisible())) {
      if (Date.now() - idleStart > 240_000) throw new Error("the idle player did not die in 240 s");
      expect(await page.getByTestId("hud-boss").count(), "no boss without a survived run").toBe(0);
      await skipOverlay(page);
      await page.waitForTimeout(500);
    }
    expect(await page.getByTestId("hud-boss").count(), "no boss bar on the idle run").toBe(0);

    // The run proper, played by running away from the demons.
    await page.reload();
    await beginRun(page, { mode: "survival" });
    await page.locator("[data-game-host]").focus();
    await expect.poll(async () => (await playerMatrix(page)) !== null).toBe(true);
    const axes = await calibrateAxes(page, read(page));
    let reached = false;
    let failure = "";
    try {
      await fleeUntil(page, {
        axes,
        read: read(page),
        done: async () => (await page.getByTestId("hud-boss").count()) > 0,
        budgetMs: 600_000,
        what: "the first Survival boss",
        halfExtentM: ARENA_HALF_EXTENT_M,
        skipOverlays: "any",
        kite: true,
      });
      reached = true;
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error);
    }
    const timer = (
      (await page
        .getByTestId("hud-timer")
        .textContent()
        .catch(() => "")) ?? ""
    ).trim();
    await shot(page, "P2-survival-boss.png");
    mergeCounters({
      survival: { bossBarSeen: reached, timer, failure: reached ? null : failure },
    });
    expect(failure, "the bot reached the first Survival boss").toBe("");
    await expect(page.getByTestId("hud-boss")).toBeVisible();
    await expect(page.getByTestId("hud-boss-text")).not.toHaveText("");
    assertNoErrors(diagnostics);
  });
});
