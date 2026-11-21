import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";
import { beginRun } from "./p2-flow";
import { LODESTONE_PULL_SPEED_MPS } from "@/content/gear";

/**
 * `@lodestone` — a Lodestone pulls everything on the ground (`R-23.29`, `R-23.30`,
 * `DECISIONS.md` D-578), in a DEV build (the `chromium` project, which carries the admin
 * overlay). With god mode on and the enemies frozen, the player's own attacks kill elites and
 * crawlers about 11 m away, so their XP orbs, gold and shards lie on the ground beyond the magnet.
 * With the panel open the sim holds ("Pause while open"), so the admin's "Give Lodestone" and a
 * few single steps freeze the flight: the sim's own state, read through the overlay's test hook,
 * shows every pickup marked vacuumed, and the frames before, mid-flight and after are saved.
 * The pull itself is measured on the live sim, read through the dev run tap: over four held
 * ticks every vacuumed orb and pickup that started more than `FAR_M` out is still on the ground
 * and has come exactly four ticks of `LODESTONE_PULL_SPEED_MPS` (`R-23.32`) closer to the
 * player, which neither a round clear (it collects loot at once) nor a portal (it releases the
 * orbs and moves the player) can do.
 *
 * Screenshots go under `artifacts/lodestone/` (gitignored); the command that made them is
 * `pnpm exec playwright test tests/browser/lodestone.spec.ts --project=chromium --workers=1`.
 */

const SHOTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/lodestone");

interface Ground {
  orbs: number;
  loot: number;
  vacuumed: number;
  ledgerTotal: number;
  ledgerSigils: number;
}

interface AdminHook {
  state(): { ground: Ground; readout: { tick: number } };
  actions: {
    setFlag(flag: string, on: boolean): void;
    setOpen(open: boolean): void;
    step(ticks: number): void;
    spawn(archetypeId: string, count: number, distanceM: number): void;
    giveLodestone(): void;
    giveSigil(): void;
  };
}

/** Beyond the pickup radius by more than four ticks of the pull: such a body cannot be taken in four held ticks. */
const FAR_M = 8;

/**
 * The vacuumed orbs and pickups on the live sim. `track` remembers each one and its distance to
 * the player; a later read gives, for each remembered body that started beyond `FAR_M`, whether it
 * is still on the ground and vacuumed and how much closer it is now.
 */
interface Flight {
  tick: number;
  regionIndex: number;
  vacuumed: number;
  /** Every orb and pickup on the ground beyond `FAR_M`, vacuumed or not. */
  farOnGround: number;
  far: { onGround: boolean; vacuumed: boolean; closerM: number }[];
}

/** Hook the dev run tap (`app/run/run-dev-tap`) so the page can read the live sim, read only. */
async function tapSim(page: Page): Promise<void> {
  await page.evaluate(async () => {
    const url = "/src/app/run/run-dev-tap.ts";
    const mod = (await import(/* @vite-ignore */ url)) as {
      currentRunDevTap(): { beforeFrame(sim: unknown): unknown } | null;
    };
    const tap = mod.currentRunDevTap();
    if (tap === null) throw new Error("no dev run tap installed");
    const inner = tap.beforeFrame.bind(tap);
    tap.beforeFrame = (sim: unknown) => {
      (window as unknown as { __lodestoneSim: unknown }).__lodestoneSim = sim;
      return inner(sim);
    };
  });
  await page.waitForFunction(
    () => (window as unknown as { __lodestoneSim?: unknown }).__lodestoneSim !== undefined,
  );
}

const flight = (page: Page, track: boolean): Promise<Flight> =>
  page.evaluate(
    ([remember, farM]) => {
      type Body = { magnetState: string; x: number; z: number };
      const scope = window as unknown as {
        __lodestoneSim: {
          world: {
            tick: number;
            stage: { regionIndex: number };
            progression: { playerX: number; playerZ: number; orbs: Body[] };
            loot: { pickups: Body[] };
          };
        };
        __lodestoneTracked?: { body: Body; d: number }[];
      };
      const world = scope.__lodestoneSim.world;
      const { playerX, playerZ } = world.progression;
      const dist = (b: Body) => Math.hypot(b.x - playerX, b.z - playerZ);
      const bodies = [...world.progression.orbs, ...world.loot.pickups];
      const vacuumed = bodies.filter((b) => b.magnetState === "vacuumed");
      if (remember) scope.__lodestoneTracked = vacuumed.map((body) => ({ body, d: dist(body) }));
      const far = (scope.__lodestoneTracked ?? [])
        .filter((t) => t.d > farM)
        .map((t) => ({
          onGround: bodies.includes(t.body),
          vacuumed: t.body.magnetState === "vacuumed",
          closerM: t.d - dist(t.body),
        }));
      return {
        tick: world.tick,
        regionIndex: world.stage.regionIndex,
        vacuumed: vacuumed.length,
        farOnGround: bodies.filter((b) => dist(b) > farM).length,
        far,
      };
    },
    [track, FAR_M] as const,
  );

const ground = (page: Page): Promise<Ground> =>
  page.evaluate(
    () => (window as unknown as { __hordenAdmin: AdminHook }).__hordenAdmin.state().ground,
  );

/** Answer a level-up screen if one is open, so the sim keeps running (`R-9.8`). */
async function answerLevelUp(page: Page): Promise<void> {
  if (await page.getByTestId("level-up-overlay").isVisible()) await page.keyboard.press("Digit1");
}

test("@lodestone a granted Lodestone pulls the orbs and loot on the ground into the player", async ({
  page,
}) => {
  test.setTimeout(240_000);
  mkdirSync(SHOTS, { recursive: true });
  const errors = collectErrors(page);
  await page.addInitScript(() => localStorage.clear());
  await page.goto("/");
  await beginRun(page);
  await page.waitForFunction(
    () => (window as unknown as { __hordenAdmin?: unknown }).__hordenAdmin !== undefined,
  );

  await page.evaluate(() => {
    const admin = (window as unknown as { __hordenAdmin: AdminHook }).__hordenAdmin;
    admin.actions.setFlag("godMode", true);
    admin.actions.setFlag("freezeEnemies", true);
    admin.actions.spawn("elite_alpha", 3, 11);
    admin.actions.spawn("basic_crawler", 8, 11);
  });

  // The player's attacks kill them; their drops stay where they fell, beyond the magnet. Hold
  // the sim (the panel open, "Pause while open") once enough lies on the ground, wait for the
  // tick to stop, and count; with too little left (a round clear or the magnet took some),
  // release and try again.
  const admin = (fn: string, arg?: boolean) =>
    page.evaluate(
      ([f, a]) => {
        const hook = (window as unknown as { __hordenAdmin: AdminHook }).__hordenAdmin;
        if (f === "open") hook.actions.setOpen(a as boolean);
        return hook.state().readout.tick;
      },
      [fn, arg] as const,
    );
  const tick = (): Promise<number> => admin("tick");
  await tapSim(page);
  let before: Ground | null = null;
  const deadline = Date.now() + 150_000;
  while (before === null && Date.now() < deadline) {
    await answerLevelUp(page);
    const g = await ground(page);
    if (g.loot >= 1 && g.orbs + g.loot >= 4) {
      await admin("open", true);
      let last = await tick();
      for (;;) {
        await page.waitForTimeout(300);
        const now = await tick();
        if (now === last) break;
        last = now;
      }
      const held = await ground(page);
      const far = (await flight(page, false)).farOnGround;
      if (held.loot >= 1 && held.orbs + held.loot >= 3 && far >= 1) before = held;
      else await admin("open", false);
    }
    if (before === null) await page.waitForTimeout(500);
  }
  expect(before, "drops on the ground beyond the magnet").not.toBeNull();
  if (before === null) return;
  expect(before.vacuumed).toBe(0);
  await page.screenshot({ path: resolve(SHOTS, "1-before.png") });

  // Held: drop the Lodestone at the feet and step one tick: `LootSystem` collects it and marks
  // everything then on the ground, after `ExperienceSystem` has moved the orbs, so nothing
  // vacuumed is taken in that tick and every drop counted before is marked.
  await page.evaluate(() => {
    const admin = (window as unknown as { __hordenAdmin: AdminHook }).__hordenAdmin;
    admin.actions.giveLodestone();
    admin.actions.step(1);
  });
  await expect
    .poll(async () => (await ground(page)).vacuumed, { timeout: 10_000 })
    .toBeGreaterThan(0);
  const marked = await ground(page);
  expect(marked.vacuumed).toBeGreaterThanOrEqual(before.orbs + before.loot);
  await page.waitForTimeout(500);
  await page.screenshot({ path: resolve(SHOTS, "2-marked.png") });
  // Four more ticks: 2 m of the flight at 30 m/s, held mid-air for the frame. Every vacuumed
  // body that started beyond FAR_M is still on the ground, still vacuumed, and exactly four
  // ticks of the pull closer.
  const start = await flight(page, true);
  expect(start.vacuumed).toBe(marked.vacuumed);
  expect(start.far.length, "a vacuumed body far enough out to measure").toBeGreaterThan(0);
  await page.evaluate(() =>
    (window as unknown as { __hordenAdmin: AdminHook }).__hordenAdmin.actions.step(4),
  );
  await expect
    .poll(async () => (await flight(page, false)).tick, { timeout: 10_000 })
    .toBe(start.tick + 4);
  const mid = await flight(page, false);
  expect(mid.regionIndex).toBe(start.regionIndex);
  const stepM = (4 * LODESTONE_PULL_SPEED_MPS) / 60;
  for (const body of mid.far) {
    expect([body.onGround, body.vacuumed], "nothing far was taken at once").toEqual([true, true]);
    expect(body.closerM).toBeCloseTo(stepM, 6);
  }
  await page.waitForTimeout(500);
  await page.screenshot({ path: resolve(SHOTS, "3-pulling.png") });
  await page.evaluate(() =>
    (window as unknown as { __hordenAdmin: AdminHook }).__hordenAdmin.actions.setOpen(false),
  );

  // At 30 m/s the 11 m flight takes under half a second of sim time.
  await expect
    .poll(
      async () => {
        await answerLevelUp(page);
        return (await ground(page)).vacuumed;
      },
      { timeout: 30_000, intervals: [250] },
    )
    .toBe(0);
  const after = await ground(page);
  expect(after.ledgerTotal).toBeGreaterThan(before.ledgerTotal);
  await page.screenshot({ path: resolve(SHOTS, "4-after.png") });

  // R-23.31: the sigil grant goes through the same pickup into the run ledger.
  await page.evaluate(() =>
    (window as unknown as { __hordenAdmin: AdminHook }).__hordenAdmin.actions.giveSigil(),
  );
  await expect
    .poll(
      async () => {
        await answerLevelUp(page);
        return (await ground(page)).ledgerSigils;
      },
      { timeout: 30_000, intervals: [250] },
    )
    .toBe(after.ledgerSigils + 1);
  assertNoErrors(errors);
});
