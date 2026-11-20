import { test, expect, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { MAP_DEFS } from "@/content/maps";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";
import { beginRun } from "./p2-flow";
import { throttleCpu } from "./support/cpu-throttle";

/**
 * `@RunEnd` — the run-end camera in a real run, with the player dying inside a dense crowd, on
 * both maps (`01` R-28.12, R-28.14; `DECISIONS.md` D-547). It spawns a ring of enemies through
 * the dev admin overlay's own actions, stands still until the player dies, and records the canvas
 * on every presented frame from the spawn to the results overlay: every frame of the beat is kept.
 *
 *     pnpm exec playwright test tests/browser/run-end-camera.spec.ts --project=chromium
 *
 * Frames go to `artifacts/run-end-camera/` (gitignored), named `${SHOT_TAG ?? "AFTER"}-<map>-NNN`.
 * `SHOT_TAG=BEFORE` names the frames of a checkout without the change.
 */

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/run-end-camera");
const TAG = process.env.SHOT_TAG ?? "AFTER";

interface Admin {
  actions: {
    spawn(id: string, count: number, distM: number): void;
    setFlag(flag: "godMode", on: boolean): void;
    setValue(id: string, value: number): void;
    setNextRun(patch: { mapId?: string | null; seed?: number | null }): void;
    restart(): void;
  };
  state(): { readout: { tick: number; statused: number; windingUp: number } };
}

interface Frame {
  t: number;
  tick: number;
  statused: number;
  windingUp: number;
  hud: boolean;
  results: boolean;
  hp: string;
  jpg: string;
}

/** Records the game canvas after the game's own draw on every frame (it registers after it). */
function installRecorder(): void {
  const w = window as unknown as { __frames: Frame[]; __rec: boolean };
  w.__frames = [];
  w.__rec = false;
  const host = document.querySelector("[data-game-host] canvas") as HTMLCanvasElement;
  const off = document.createElement("canvas");
  off.width = 640;
  off.height = 360;
  const ctx = off.getContext("2d")!;
  const admin = (window as unknown as { __hordenAdmin: Admin }).__hordenAdmin;
  const loop = (): void => {
    if (w.__rec) {
      ctx.drawImage(host, 0, 0, 640, 360);
      w.__frames.push({
        t: performance.now(),
        ...(() => {
          const r = admin.state().readout;
          return { tick: r.tick, statused: r.statused, windingUp: r.windingUp };
        })(),
        hud: document.querySelector('[data-testid="hud"]') !== null,
        results: document.querySelector('[data-testid="results-screen"]') !== null,
        hp: document.querySelector('[data-testid="hud-hp-text"]')?.textContent ?? "",
        jpg: off.toDataURL("image/jpeg", 0.72),
      });
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

async function capture(page: Page, mapId: string): Promise<Frame[]> {
  await page.evaluate((id) => {
    const a = (window as unknown as { __hordenAdmin: Admin }).__hordenAdmin.actions;
    a.setNextRun({ mapId: id, seed: 0xc1a551c0 });
    a.restart();
  }, mapId);
  await expect(page.getByTestId("hud")).toBeVisible({ timeout: 60_000 });
  await page.locator("[data-game-host]").focus();
  await page.waitForTimeout(1_500);
  await page.evaluate(installRecorder);
  // God mode while the ring closes in, until an enemy is burning (the player's own attacks), then off: the player dies with both on the bodies around it,
  // so the run-end clearing has a status sprite and a telegraph decal to take with each (`R-28.14`).
  await page.evaluate(() => {
    const w = window as unknown as { __rec: boolean; __hordenAdmin: Admin };
    w.__rec = true;
    w.__hordenAdmin.actions.setFlag("godMode", true);
    // The ring's small bodies get the most health the overlay allows (it clamps the value to the
    // tunable's ceiling): a Burn outlasts the wait for the death many times over, but at its
    // rulebook health (`R-11.2`) the body carrying it falls to the player's next hits, and the
    // death then finds no status left on any body.
    w.__hordenAdmin.actions.setValue("enemy.basic_crawler.maxHealth", Number.MAX_SAFE_INTEGER);
    // A dense ring close in, tall ones among the small: the crowd stands between the camera and
    // the player on every side.
    w.__hordenAdmin.actions.spawn("basic_crawler", 70, 2.5);
    w.__hordenAdmin.actions.spawn("tank_bulwark", 8, 3.5);
  });
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const r = (window as unknown as { __hordenAdmin: Admin }).__hordenAdmin.state().readout;
          return r.statused > 0;
        }),
      { timeout: 90_000, intervals: [50] },
    )
    .toBe(true);
  await page.evaluate(() =>
    (window as unknown as { __hordenAdmin: Admin }).__hordenAdmin.actions.setFlag("godMode", false),
  );
  await expect(page.getByTestId("results-screen")).toBeVisible({ timeout: 120_000 });
  await page.waitForTimeout(400);
  return page.evaluate(() => {
    const w = window as unknown as { __frames: Frame[]; __rec: boolean };
    w.__rec = false;
    return w.__frames;
  });
}

for (const map of MAP_DEFS) {
  test(`@RunEnd-capture the player dies in a crowd on ${map.id}`, async ({ page }) => {
    test.setTimeout(240_000);
    mkdirSync(OUT, { recursive: true });
    const diagnostics = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await throttleCpu(page);
    await page.goto("/");
    await beginRun(page);
    const frames = await capture(page, map.id);
    expect(frames.length, "frames were recorded").toBeGreaterThan(10);
    const rows: string[] = ["frame,ms,tick,statused,windingUp,hud,results,hp"];
    const t0 = frames[0]!.t;
    frames.forEach((f, i) => {
      const n = String(i).padStart(3, "0");
      writeFileSync(
        resolve(OUT, `${TAG}-${map.id}-${n}.jpg`),
        Buffer.from(f.jpg.split(",")[1]!, "base64"),
      );
      rows.push(
        `${n},${(f.t - t0).toFixed(0)},${f.tick},${f.statused},${f.windingUp},${f.hud},${f.results},"${f.hp}"`,
      );
    });
    writeFileSync(resolve(OUT, `${TAG}-${map.id}-timeline.csv`), rows.join("\n"));
    // The run-end clearing must meet what is drawn for an enemy body (`R-28.14`): the player dies
    // while an enemy is winding up an attack and another carries a status, in the frames around the
    // death, so the frames below show telegraph decals and status sprites following their bodies.
    const died = frames.findIndex((f) => /^\s*0\s*\//.test(f.hp));
    expect(died, "the player died").toBeGreaterThan(0);
    const around = frames.slice(Math.max(0, died - 8), died + 3);
    expect(
      Math.max(...around.map((f) => f.windingUp)),
      "an enemy was telegraphing an attack at the death",
    ).toBeGreaterThan(0);
    expect(
      Math.max(...around.map((f) => f.statused)),
      "an enemy carried a status at the death",
    ).toBeGreaterThan(0);
    assertNoErrors(diagnostics);
  });
}

test("@RunEnd-start the defeat beat starts on the frame after the player's death, before the session reaches RUN_RESULTS", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const diagnostics = collectErrors(page);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.route("**/", (route) => {
    void route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><title>start</title><body style='margin:0;background:#0d0f17'>",
    });
  });
  await page.goto("/");
  const seen = await page.evaluate(async () => {
    interface R {
      draw(snapshot: unknown, dtSeconds: number, input: unknown): void;
      impact(info: { cause: number; handle: number; self: boolean }): void;
      readonly stats: { timeScale: number; eyeDistance: number };
    }
    const moduleUrl = "/src/render/scene/index.ts";
    const mod = (await import(/* @vite-ignore */ moduleUrl)) as {
      createRunRenderer(host: HTMLElement): R;
      IMPACT_KIND: { DIED: number };
    };
    const host = document.createElement("div");
    host.style.cssText = "position:fixed;left:0;top:0;width:1280px;height:720px;";
    document.body.appendChild(host);
    const renderer = mod.createRunRenderer(host);
    const handle = 2 ** 32 + 1;
    const snapshot = (tick: number) => ({
      tick,
      alpha: 1,
      entities: new Float32Array([1, 0, 0, 0, 0, 4, 0]),
      entityHandles: new Float64Array([handle]),
      player: { handle, x: 0, y: 0, z: 0, rotY: Math.PI, grounded: true },
      lockOnHandle: null,
      bosses: [],
      regionIndex: 1,
      mapId: "map_verdant_wilds",
    });
    for (let i = 0; i < 40; i += 1) renderer.draw(snapshot(i), 0.05, null);
    const rest = { scale: renderer.stats.timeScale, eye: renderer.stats.eyeDistance };
    // The player's death event only: `runEnded` is never called, as in the 1.2 s before RUN_RESULTS.
    renderer.impact({ cause: mod.IMPACT_KIND.DIED, handle, self: true });
    for (let i = 0; i < 6; i += 1) renderer.draw(snapshot(40 + i), 1 / 60, null);
    return { rest, now: { scale: renderer.stats.timeScale, eye: renderer.stats.eyeDistance } };
  });
  expect(seen.rest.scale, "no beat before the death").toBe(1);
  expect(seen.now.scale, "the presentation clock slows within frames of the death").toBeLessThan(1);
  expect(seen.now.eye, "the eye is closing in").toBeLessThan(seen.rest.eye);
  assertNoErrors(diagnostics);
});
