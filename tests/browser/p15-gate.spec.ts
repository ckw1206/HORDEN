import { test, expect, type Page } from "@playwright/test";
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { UPGRADE_DEFS } from "@/content/upgrades";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";
import { beginRun } from "./p2-flow";
import { throttleCpu } from "./support/cpu-throttle";
import { wallBackstopMs, withinRunSeconds } from "./support/run-clock";
import { decodePngStats } from "./png-decode";
import { kindsDrawn, liveInstances, installProbe, readPositions, readProbe } from "./p15-probe";
import {
  calibrateAxes,
  fleeUntil,
  frameCapture,
  captureCrossCheck,
  newAbilityIsFireable,
  someDemonMoved,
  startRegionBoxes,
  wallMsForRunSeconds,
  type BotPolicy,
  type KeyAxes,
  type OfferedCard,
} from "./p15-bot";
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
 * 2. at least two mesh-kinds are drawn (the player's and a demon's), a demon lane has a live
 *    instance, and a demon is framed in front of the camera when the models picture is taken;
 *    no frame exceeds the draw-call budget (`13` §7.1, High tier);
 * 3. when the round clears, the round-end overlay opens with `data-source="round"` and three
 *    cards (R-19.9); it is captured;
 * 4. picking an observable power (candidate 1, R-19.9, when it qualifies) is visible on the HUD's
 *    ability bar (`08` §6.2 H6): a new ability fills a slot, or an ability upgrade raises a
 *    level; the round index is 2 afterwards. A New ability whose delivery kind the sim cannot
 *    fire yet is not picked (firing it stops the frame loop); with no qualifying power the
 *    Attribute card is picked and `P15-counters.json` records that the bar was not the evidence.
 *
 * A level-up that opens before the crowd drive is answered by picking the best-ranked card of
 * the offer, abilities over attributes (R-9.8): a tracking pack corners a fleeing bot that
 * never powers up. The crowd drive skips its level-ups instead (R-9.10), because the picture
 * it waits for needs the pack alive. A level-up never holds the run frozen either way.
 *
 * **Vacuity controls (`14` §15.4).** The kind counter is run on a synthetic reading of one
 * repeated lane (it must report one kind, so the `>= 2` assertion would fail), and the demon
 * lane counter on a reading with a player buffer and an empty demon buffer (it must report no
 * demon). The overlay checks are paired with a frozen-run control: while the round-end choice
 * is open the run timer does not move. The ability-bar check compares the bar before and after
 * the pick, so a pick that changed nothing fails it.
 *
 * Artifacts go to `artifacts/browser/`. `P15-verdict.md`, the owner's verdict on the look
 * (`15` §11.5), is not produced here: it is pending.
 */

const ARTIFACTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/browser");

/**
 * The run seed the page's entropy source returns. Seed 0xc1a551c3, chosen from 0xc1a551c0 upward
 * on the production build once big props block and the director places on the region (D-526):
 * the crowd never framed 30 demons in 300 s on 0xc1a551c0, 0xc1a551c1 or 0xc1a551c2.
 */
const PINNED_SEED = 0xc1a5_51c3;

/** Float lengths of the instance-matrix buffers, one per lane class (`09` §3.1). */
const ENEMY_FLOATS = ENEMY_INSTANCE_CAPACITY * 16;
const ORB_FLOATS = POOL_ORB_CAPACITY * 16;
const MATRIX_FLOATS = [
  PLAYER_INSTANCE_CAPACITY * 16,
  ENEMY_FLOATS,
  PROJECTILE_INSTANCE_CAPACITY * 16,
  ORB_FLOATS,
];

/** `13` §7.1: the High tier's draw-call budget (`PERF_DRAW_CALL_BUDGET_HIGH`). */
const DRAW_CALL_BUDGET = 150;

/** The demon count the crowd capture waits for (`15` §11.5: "at least 30 demons"). */
const CROWD_MIN = 30;

/** How long the crowd capture plays for {@link CROWD_MIN} demons in frame before it fails, run seconds. */
const CROWD_WAIT_S = 300;

/** How long the models drive plays for a framed demon before it fails, run seconds. */
const MODELS_WAIT_S = 60;

/** How long the round drive plays for the round-end choice before it fails, run seconds. */
const ROUND_WAIT_S = 120;

async function open(page: Page, options: { waitForGame?: boolean } = {}): Promise<void> {
  await page.addInitScript(installProbe, {
    seed: PINNED_SEED,
    matrixFloats: MATRIX_FLOATS,
    positionFloats: [16, ENEMY_FLOATS, ORB_FLOATS],
  });
  await page.goto("/");
  if (options.waitForGame === false) return;
  await beginRun(page);
  await page.locator("[data-game-host]").focus();
}

async function assertPng(path: string): Promise<void> {
  expect(statSync(path).size, `${path} must be non-empty`).toBeGreaterThan(0);
  const stats = decodePngStats(path, [13, 15, 23]);
  expect(stats.distinctColours, `${path} must not be a flat frame`).toBeGreaterThan(8);
}

const read = (page: Page) => (): ReturnType<typeof readPositions> =>
  readPositions(page, ENEMY_FLOATS, ORB_FLOATS);

/** The blocking boxes of the arena the run plays in, for the drive that steers around them. */
const ARENA_BOXES = startRegionBoxes();

/**
 * Play the run under `policy` until `done`; a choice overlay that opens on the way is skipped.
 * With `breakOff` the drive also watches the health bar and heals when it runs low. A level-up
 * is answered by `answerLevelWith`. The budget is counted in seconds of the run
 * (`./support/run-clock`), so a slow host gets the same play.
 */
const play = (
  page: Page,
  axes: KeyAxes,
  done: () => Promise<boolean>,
  budgetS: number,
  what: string,
  skipOverlays: "level" | "any" = "level",
  policy: BotPolicy = "flee",
  breakOff = false,
  captureAtFramed?: number,
  answerLevelWith: "pick" | "skip" = "pick",
): Promise<void> =>
  fleeUntil(page, {
    axes,
    probe: { enemies: ENEMY_FLOATS, orbs: ORB_FLOATS },
    done: withinRunSeconds(page, budgetS, what, done),
    budgetMs: wallBackstopMs(budgetS),
    what,
    halfExtentM: ARENA_HALF_EXTENT_M,
    skipOverlays,
    policy,
    solids: ARENA_BOXES,
    answerLevelWith,
    threatRadiusM: 10,
    ...(breakOff ? { watchHp: true } : {}),
    ...(captureAtFramed === undefined ? {} : { captureAtFramed }),
  });

/**
 * Save the drive's page-side capture ({@link frameCapture}) as a PNG and return its counts: the
 * demons the bot framed and drew, and the live instances the renderer's buffers held. The
 * picture is the game canvas on the very frame those counts were read from.
 */
async function saveFrameCapture(
  page: Page,
  path: string,
): Promise<{ framed: number; drawn: number; live: number; crossCheck: string | null }> {
  const held = await frameCapture(page, true);
  if (held === null || held.framed === null || held.png === null) {
    throw new Error(`the drive ended without a capture for ${path}`);
  }
  writeFileSync(path, Buffer.from(held.png, "base64"));
  return {
    framed: held.framed,
    drawn: held.drawn,
    live: held.live,
    crossCheck: captureCrossCheck(held),
  };
}

/** One slot of the HUD's ability bar (`08` §6.2 H6), read from its `data-*` attributes. */
interface BarSlot {
  readonly index: number;
  readonly state: string | null;
  readonly id: string | null;
  readonly level: number;
}

const readBar = (page: Page): Promise<BarSlot[]> =>
  page.locator("[data-testid^='hud-ability-slot-']").evaluateAll((elements) =>
    elements.map((element, index) => ({
      index,
      state: element.getAttribute("data-state"),
      id: element.getAttribute("data-ability-id"),
      level: Number(element.getAttribute("data-level") ?? 0),
    })),
  );

/**
 * Whether the ability bar can show the card's effect, and the build can run it: an ability
 * upgrade raises a level; a New ability fills a slot only if the sim has a behaviour for its
 * delivery kind (otherwise firing it throws and the frame loop stops).
 */
function barCanShow(card: OfferedCard): boolean {
  if (card.kind === "AbilityUpgrade") return true;
  if (card.kind !== "NewAbility") return false;
  return newAbilityIsFireable(card.upgradeId);
}

const filledSlots = (slots: readonly BarSlot[]): BarSlot[] =>
  slots.filter((slot) => slot.state === "filled");

const totalLevels = (slots: readonly BarSlot[]): number =>
  slots.reduce((sum, slot) => sum + slot.level, 0);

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
          { id: 0, floats: ENEMY_FLOATS, live: 30 },
          { id: 1, floats: ENEMY_FLOATS, live: 20 },
        ],
      }),
      "a lane's near and far LOD buffers are one kind",
    ).toBe(1);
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

    // A reading with the player and an empty demon buffer has no demon lane live, so the
    // demon-lane assertion below would fail on it.
    expect(
      liveInstances(
        {
          matrixBuffers: [
            { id: 0, floats: ENEMY_FLOATS, live: 0 },
            { id: 1, floats: 16, live: 1 },
          ],
        },
        ENEMY_FLOATS,
      ),
      "no live demon instance in a reading with only the player",
    ).toBe(0);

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
    // The drives play up to MODELS_WAIT_S, ROUND_WAIT_S and CROWD_WAIT_S of the run, at the
    // slowest rate the gates hold on with its margin (`wallMsForRunSeconds`); the steps
    // between them take about 100 s.
    test.setTimeout(wallMsForRunSeconds(MODELS_WAIT_S + ROUND_WAIT_S + CROWD_WAIT_S) + 100_000);
    const diagnostics = collectErrors(page);
    await throttleCpu(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await open(page);
    mkdirSync(ARTIFACTS, { recursive: true });

    // 1. The first round's event banner names Dawn Blessing (R-19.5).
    // The banner lives `PRES_EVENT_BANNER_S` of the run, so everything read off it is taken in
    // one page-side read on the frame it is found: separate reads can straddle its expiry.
    const seen = await page.waitForFunction(
      () => {
        const byId = (id: string): Element | null =>
          document.querySelector(`[data-testid="${id}"]`);
        const banner = byId("event-banner");
        const dock = byId("hud-dock");
        if (banner === null || dock === null) return null;
        const bannerRect = banner.getBoundingClientRect();
        const dockRect = dock.getBoundingClientRect();
        if (bannerRect.width === 0 || bannerRect.height === 0) return null;
        return {
          name: byId("event-banner-name")?.textContent ?? null,
          round: byId("hud-round")?.textContent ?? null,
          bannerBottom: bannerRect.bottom,
          dockTop: dockRect.top,
          dockHeight: dockRect.height,
        };
      },
      undefined,
      { timeout: 20_000 },
    );
    const banner = await seen.jsonValue();
    if (banner === null) throw new Error("the event banner was never on screen");
    expect(banner.name, "the round-1 banner names its event").toBe("Dawn Blessing");
    expect(banner.round, "the banner shows in round 1").toContain("1");
    // The banner sits at top-centre and never over the dock (08 §6.5, UI v2 §5.4).
    expect(banner.dockHeight, "the dock is laid out").toBeGreaterThan(0);
    expect(banner.bannerBottom, "the banner ends above the dock's top edge").toBeLessThanOrEqual(
      banner.dockTop + 1,
    );
    const bannerShot = resolve(ARTIFACTS, "P15-event-banner.png");
    await page.screenshot({ path: bannerShot });
    await assertPng(bannerShot);

    // 2. At least two mesh-kinds are drawn: the player's and a demon's. The capture waits for
    // a demon framed in front of the camera, so the picture shows a model.
    const axes = await calibrateAxes(page, read(page));
    // The picture is taken in the page on the frame that frames a demon (`captureAtFramed`):
    // a capture ordered from here arrives a round trip later, and on a slow host the demon has
    // left the frame by then.
    const models = { probe: null as Awaited<ReturnType<typeof readProbe>> | null };
    await play(
      page,
      axes,
      async () => {
        if ((await frameCapture(page, false))?.framed == null) return false;
        models.probe = await readProbe(page);
        return true;
      },
      MODELS_WAIT_S,
      "a demon framed in front of the camera",
      "level",
      "flee",
      false,
      1,
    );
    const modelsShot = resolve(ARTIFACTS, "P15-models.png");
    const modelsFrame = await saveFrameCapture(page, modelsShot);
    await assertPng(modelsShot);
    const modelsReading = models.probe;
    if (modelsReading === null) throw new Error("the models drive ended without a reading");
    expect(
      kindsDrawn(modelsReading),
      "the player's kind and a demon's kind",
    ).toBeGreaterThanOrEqual(2);
    // The capture fires only once a demon is framed, so the bot's own counts cannot fall short
    // here; the renderer's count of the same frame is read apart from them and must cover them.
    expect(
      modelsFrame.crossCheck,
      "every demon framed on the models picture is a live instance the renderer drew",
    ).toBeNull();

    // Movement: the player moved (the calibration above needs it to) and a demon moved. Each
    // reading is compared with the one just before it, until a pair shows a demon that moved:
    // one fixed pair can fall where no demon is alive, or where a slow host has stepped too
    // few ticks between the two for any demon to cover the least distance that counts.
    let demonsBefore = (await readPositions(page, ENEMY_FLOATS)).enemies;
    await expect
      .poll(
        async () => {
          const demonsNow = (await readPositions(page, ENEMY_FLOATS)).enemies;
          const moved = someDemonMoved(demonsBefore, demonsNow);
          demonsBefore = demonsNow;
          return moved;
        },
        { timeout: 30_000, intervals: [300], message: "a demon moved between two readings" },
      )
      .toBe(true);

    // 3. The round clears (R-19.2): the round-end overlay opens with three cards.
    const overlay = page.getByTestId("level-up-overlay");
    await play(
      page,
      axes,
      async () =>
        (await overlay.count()) > 0 && (await overlay.getAttribute("data-source")) === "round",
      ROUND_WAIT_S,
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

    // 4. Selecting an observable power returns to play at round 2, and the ability bar shows it:
    // a new ability fills a slot, or an ability upgrade raises a level. Candidate 1 is drawn from
    // the powers (R-19.9) and is the pick when the bar can show it and the build can fire it;
    // otherwise the next card that qualifies; with none, the Attribute card.
    const cards = page.locator("[data-testid^='level-up-card-']");
    const offer: OfferedCard[] = await cards.evaluateAll((elements) =>
      elements.map((element) => ({
        kind: element.getAttribute("data-kind"),
        upgradeId: element.getAttribute("data-upgrade-id"),
      })),
    );
    expect(
      ["NewAbility", "AbilityUpgrade", "Special"],
      "candidate 1 is drawn from the powers (R-19.9)",
    ).toContain(offer[0]!.kind);
    const pick = offer.findIndex(barCanShow);
    const barBefore = await readBar(page);
    let effect: string;
    if (pick >= 0 && offer[pick]!.kind === "NewAbility") {
      await cards.nth(pick).click();
      await expect(overlay).toHaveCount(0);
      await expect
        .poll(async () => filledSlots(await readBar(page)).length, { timeout: 10_000 })
        .toBe(filledSlots(barBefore).length + 1);
      const known = new Set(filledSlots(barBefore).map((slot) => slot.id));
      const added = filledSlots(await readBar(page)).filter((slot) => !known.has(slot.id));
      expect(added, "exactly one ability the bar did not show before").toHaveLength(1);
      const upgrade = UPGRADE_DEFS.find((def) => def.id === offer[pick]!.upgradeId);
      const grant = upgrade?.effects.find((e) => e.kind === "grantAbility");
      expect(added[0]!.id, "the new slot holds the ability the picked card grants").toBe(
        grant !== undefined && grant.kind === "grantAbility" ? grant.abilityId : null,
      );
      effect = `new ability ${added[0]!.id} in slot ${added[0]!.index} (candidate ${pick + 1})`;
    } else if (pick >= 0) {
      await cards.nth(pick).click();
      await expect(overlay).toHaveCount(0);
      await expect
        .poll(async () => totalLevels(await readBar(page)), { timeout: 10_000 })
        .toBe(totalLevels(barBefore) + 1);
      effect = `an ability's level rose by one (candidate ${pick + 1})`;
    } else {
      // No candidate changes a slot or a level the build can reach: a New ability the build
      // cannot fire yet would stop the frame loop when it fires (`sim/abilities` throws a named
      // error), and a Special power shows nowhere on the bar. The Attribute card is the pick
      // and the report records that the bar was not the evidence.
      const attributeCard = page.locator('.hz-card[data-kind="Attribute"]');
      await expect(attributeCard.first(), "the offer has an Attribute card (R-19.9)").toBeVisible();
      await attributeCard.first().click();
      await expect(overlay).toHaveCount(0);
      effect = "not observable on the ability bar (no candidate was a fireable power)";
    }
    await expect(page.getByTestId("hud-round")).toContainText("2", { timeout: 30_000 });
    await expect.poll(() => hudTimer(page), { timeout: 30_000 }).not.toBe(frozenAt);

    // 5. A busy scene: keep playing until CROWD_MIN demons are framed in front of the camera
    // (15 §11.5). The bot gathers, then faces: it kites on a wide ring while the pack is thin,
    // then runs a tight ring around the pack it has drawn to the arena's centre, and on that
    // ring's down-screen arc the whole bunch stands in the camera's front band. Level-ups on
    // the way are skipped (R-9.10): an upgraded build kills the pack as fast as it gathers, and
    // the picture needs the pack. There is no give-up: the wait fails on timeout.
    //
    // The capture is taken in the page, by the steer loop, on the first frame that frames
    // CROWD_MIN demons (`captureAtFramed`): the count and the picture are one drawn frame. A
    // capture ordered from here arrives a round trip later, and on a slow host the bunch has
    // turned out of the front band by then.
    const crowdShot = resolve(ARTIFACTS, "P15-crowd.png");
    const shot = { probe: null as Awaited<ReturnType<typeof readProbe>> | null };
    try {
      await play(
        page,
        axes,
        async () => {
          if ((await frameCapture(page, false))?.framed == null) return false;
          shot.probe = await readProbe(page);
          return true;
        },
        CROWD_WAIT_S,
        `${CROWD_MIN} demons framed in front of the camera on one frame`,
        "any",
        "gather",
        false,
        CROWD_MIN,
        "skip",
      );
    } catch (error) {
      // The peak says whether the front band was filling slowly or never filled at
      // all, which is the difference between a pacing gap and a geometry gap.
      const peakFramed = (await frameCapture(page, false).catch(() => null))?.peakFramed ?? 0;
      throw new Error(`${(error as Error).message} (peak framed: ${peakFramed})`);
    }
    const crowdFrame = await saveFrameCapture(page, crowdShot);
    const framedAtCrowdShot = crowdFrame.framed;
    await assertPng(crowdShot);
    const crowd = shot.probe;
    if (crowd === null) throw new Error("the crowd drive ended without a reading");
    // The capture fires only at CROWD_MIN framed (15 §11.5); the renderer's count of the same
    // frame, read apart from the bot's, must hold every one of them.
    expect(
      crowdFrame.crossCheck,
      "every demon framed on the crowd picture is a live instance the renderer drew",
    ).toBeNull();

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
          demonsDrawnAtCrowdShot: crowdFrame.drawn,
          demonsFramedAtCrowdShot: framedAtCrowdShot,
          rendererLiveDemonsAtCrowdShot: crowdFrame.live,
          framesObserved: crowd.frames,
          roundIndexAtCrowdShot: Number(roundText),
          offeredKinds: offer.map((card) => card.kind),
          pickedPowerEffect: effect,
          abilityBarBefore: barBefore,
          abilityBarAfter: await readBar(page),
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
