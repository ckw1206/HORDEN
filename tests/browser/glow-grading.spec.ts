import { test, expect, type Page } from "@playwright/test";
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { collectErrors, assertNoErrors } from "./m0-canvas.assert";
import { LIMITS } from "./glow-limits";

/**
 * `@P29-glow` — the output pipeline in the real run renderer (`01` §29).
 *
 * Drives `createRunRenderer` alone with a synthetic fight (a player, a pack of enemies) and one
 * staged effect per scenario, and reads the frame back through a 2D canvas in the same task:
 *
 * - R-29.1, R-29.7: `?post=on` runs the composer (`RunRenderer.post.active`, a 4-sample target),
 *   `?post=off` draws straight to the canvas; the headless browser is a software rasteriser, so
 *   the query is what turns the chain on here.
 * - R-29.1, R-29.2: the frame is neither black nor blown out, and the casts change it.
 * - R-29.9: an effect keeps its hue and saturation, does not wash to white, and leaves the
 *   player readable, for a fire, a frost and a lightning effect and a loot beam; Ashen Highlands
 *   keeps its brightness. The limits are the R-29.9 values, measured on the pre-change renderer.
 *
 * The same file runs on a checkout without the post chain (`RunRenderer.post` absent): it then
 * records the BEFORE screenshots and metrics and asserts nothing about them.
 *
 * Artifacts (gitignored): `artifacts/browser/glow-{AFTER,BEFORE}-<scenario>-post-<mode>.png`,
 * `artifacts/perf/glow-metrics-{AFTER,BEFORE}-<scenario>.json` and
 * `artifacts/perf/glow-cost-post-{on,off}.json`.
 * Command: `pnpm exec playwright test --project=chromium --grep "@P29-glow"`.
 */

const ARTIFACTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/browser");

interface Scenario {
  readonly name: string;
  readonly skills: readonly string[];
  readonly element: string;
  readonly loot: readonly number[];
  readonly mapId: string | null;
  /** The mean hue of the effect region before this change, degrees (R-29.9), or null for no check. */
  readonly beforeHueDeg: number | null;
  /** The mean saturation of the effect region before this change (R-29.9). */
  readonly beforeSat: number | null;
  /** The mean luma of the whole frame before this change, for Ashen (R-29.9). */
  readonly beforeLuma: number | null;
  /** The most near-white effect pixels allowed (R-29.9); the loot beam was already 13.5% before this change. */
  readonly whiteMaxFrac: number;
}

const SCENARIOS: readonly Scenario[] = [
  {
    name: "fire",
    skills: ["flame_nova"],
    element: "Fire",
    loot: [],
    mapId: null,
    beforeHueDeg: 61.2,
    beforeSat: 0.565,
    beforeLuma: null,
    whiteMaxFrac: 0.05,
  },
  {
    name: "frost",
    skills: ["frost_shard", "tide_lance", "glacial_bloom", "rime_arrow"],
    element: "Water",
    loot: [],
    mapId: null,
    beforeHueDeg: 105.47,
    beforeSat: 0.448,
    beforeLuma: null,
    whiteMaxFrac: 0.05,
  },
  {
    name: "lightning",
    skills: ["voltaic_arc", "storm_arrow", "voltaic_arc"],
    element: "Lightning",
    loot: [],
    mapId: null,
    beforeHueDeg: 89.29,
    beforeSat: 0.472,
    beforeLuma: null,
    whiteMaxFrac: 0.05,
  },
  {
    name: "earth",
    skills: ["stone_eruption", "thornline_eruption"],
    element: "Earth",
    loot: [],
    mapId: null,
    beforeHueDeg: null,
    beforeSat: null,
    beforeLuma: null,
    whiteMaxFrac: 0.05,
  },
  {
    name: "poison",
    skills: ["creeping_blight", "venom_arrow"],
    element: "Poison",
    loot: [],
    mapId: null,
    beforeHueDeg: null,
    beforeSat: null,
    beforeLuma: null,
    whiteMaxFrac: 0.05,
  },
  {
    name: "shadow",
    skills: ["umbral_darts", "umbral_tempest"],
    element: "Shadow",
    loot: [],
    mapId: null,
    beforeHueDeg: null,
    beforeSat: null,
    beforeLuma: null,
    whiteMaxFrac: 0.05,
  },
  {
    name: "wind",
    skills: ["quickening_gale", "dash"],
    element: "Wind",
    loot: [],
    mapId: null,
    beforeHueDeg: null,
    beforeSat: null,
    beforeLuma: null,
    whiteMaxFrac: 0.05,
  },
  {
    name: "arcane",
    skills: ["blink", "blink"],
    element: "Arcane",
    loot: [],
    mapId: null,
    beforeHueDeg: null,
    beforeSat: null,
    beforeLuma: null,
    whiteMaxFrac: 0.05,
  },
  {
    name: "physical",
    skills: ["cleave", "cleaving_wave", "swiftshot"],
    element: "Physical",
    loot: [],
    mapId: null,
    beforeHueDeg: null,
    beforeSat: null,
    beforeLuma: null,
    whiteMaxFrac: 0.05,
  },
  {
    name: "loot",
    skills: [],
    element: "Fire",
    loot: [18, 19, 20, 20],
    mapId: null,
    beforeHueDeg: 52.94,
    beforeSat: 0.458,
    beforeLuma: null,
    whiteMaxFrac: 0.15,
  },
  {
    name: "ashen",
    skills: [],
    element: "Fire",
    loot: [],
    mapId: "map_ashen_highlands",
    beforeHueDeg: null,
    beforeSat: null,
    beforeLuma: 121.74,
    whiteMaxFrac: 0.05,
  },
];

interface Renderer {
  readonly canvas: HTMLCanvasElement;
  readonly post?: { active: boolean; msaaSamples: number };
  draw(snapshot: unknown, dtSeconds: number, input: unknown): void;
  skillCast(info: Record<string, unknown>): void;
  flashHit(handle: number, info: Record<string, unknown>): void;
  dispose(): void;
}
interface SceneModule {
  createRunRenderer(host: HTMLElement): Renderer;
}
interface FrameStats {
  hasPost: boolean;
  active: boolean;
  samples: number;
  meanLuma: number;
  blownFraction: number;
  blackFraction: number;
  effectPixels: number;
  effectHueDeg: number;
  effectSat: number;
  effectWhiteFraction: number;
  playerContrastBefore: number;
  playerContrastAfter: number;
  frameMs: number;
  drawMs: number;
}

async function stage(page: Page, query: string, scenario: Scenario): Promise<FrameStats> {
  await page.route(
    (url) => url.pathname === "/",
    (route) => {
      void route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><title>glow</title><body style='margin:0;background:#0d0f17'>",
      });
    },
  );
  await page.goto(`/${query}`);
  return page.evaluate(async (sc) => {
    const url = "/src/render/scene/index.ts";
    const mod = (await import(/* @vite-ignore */ url)) as SceneModule;
    const host = document.createElement("div");
    host.id = "p29-host";
    host.style.cssText = "position:fixed;left:0;top:0;width:1280px;height:720px;";
    document.body.appendChild(host);
    const renderer = mod.createRunRenderer(host);
    const handleOf = (id: number): number => 2 ** 32 + id + 1;
    const LOOT_SLOT_BASE = (1 << 20) + 2048;
    const kinds = [1, 7, 8];
    const rows: { slot: number; x: number; z: number; kind: number }[] = [
      { slot: 1, x: 0, z: 0, kind: 4 },
    ];
    for (let i = 0; i < 18; i += 1) {
      rows.push({
        slot: i + 2,
        x: ((i % 6) - 2.5) * 2.2,
        z: 3.5 + Math.floor(i / 6) * 2.6,
        kind: kinds[i % 3]!,
      });
    }
    const loot = sc.loot.map((kind, i) => ({
      slot: LOOT_SLOT_BASE + i,
      x: (i - (sc.loot.length - 1) / 2) * 2.4,
      z: 1.6,
      kind,
    }));
    const snapshot = (tick: number, withLoot: boolean) => {
      const all = withLoot ? [...rows, ...loot] : rows;
      const entities = new Float32Array(all.length * 7);
      const handles = new Float64Array(all.length);
      all.forEach((r, i) => {
        entities.set([r.slot, r.x, 0, r.z, Math.PI, r.kind, 0], i * 7);
        handles[i] = r.slot >= LOOT_SLOT_BASE ? r.slot : handleOf(r.slot - 1);
      });
      return {
        tick,
        alpha: 1,
        entities,
        entityHandles: handles,
        orbValues: new Float32Array(all.length),
        player: { handle: handleOf(0), x: 0, y: 0, z: 0, rotY: 0, grounded: true },
        lockOnHandle: null,
        bosses: [],
        ...(sc.mapId === null ? {} : { mapId: sc.mapId, regionIndex: 0 }),
      };
    };
    const probe = document.createElement("canvas");
    probe.width = renderer.canvas.width;
    probe.height = renderer.canvas.height;
    const ctx = probe.getContext("2d", { willReadFrequently: true })!;
    const read = (): Uint8ClampedArray => {
      ctx.drawImage(renderer.canvas, 0, 0);
      return ctx.getImageData(0, 0, probe.width, probe.height).data;
    };
    renderer.draw(snapshot(1, false), 0, null);
    renderer.draw(snapshot(1, false), 1, null);
    renderer.draw(snapshot(1, false), 0.05, null);
    const PLAYER = { x0: 610, x1: 662, y0: 350, y1: 440 };
    const lumaOf = (d: Uint8ClampedArray, i: number): number =>
      0.2126 * d[i]! + 0.7152 * d[i + 1]! + 0.0722 * d[i + 2]!;
    const contrast = (d: Uint8ClampedArray): number => {
      let n = 0;
      let sum = 0;
      let sq = 0;
      for (let y = PLAYER.y0; y < PLAYER.y1; y += 1) {
        for (let x = PLAYER.x0; x < PLAYER.x1; x += 1) {
          const l = lumaOf(d, (y * probe.width + x) * 4);
          n += 1;
          sum += l;
          sq += l * l;
        }
      }
      return Math.sqrt(Math.max(0, sq / n - (sum / n) ** 2));
    };
    // The effect sprites and the models come from files the browser loads on its own: wait until
    // the player model is drawn (its region has detail), up to 30 s.
    await new Promise((done) => setTimeout(done, 3000));
    for (let i = 0; i < 27; i += 1) {
      renderer.draw(snapshot(1, false), 0.016, null);
      if (contrast(read()) > 30) break;
      await new Promise((done) => setTimeout(done, 1000));
    }
    renderer.draw(snapshot(1, false), 0.016, null);
    // Cost, on the pack before any cast: 20 frames, each drawn then fully read back, so the
    // rasteriser's work is included (software GL: a CPU cost, not a GPU one).
    const t0 = performance.now();
    let inDraw = 0;
    for (let t = 0; t < 20; t += 1) {
      const d0 = performance.now();
      renderer.draw(snapshot(10 + t, false), 0.016, null);
      inDraw += performance.now() - d0;
      read();
    }
    const frameMs = (performance.now() - t0) / 20;
    const before = read();
    sc.skills.forEach((skillId, i) => {
      const target = handleOf(4 + i * 3);
      renderer.skillCast({ skillId, x: 0, y: 0, z: 0.5, targetHandle: target });
      renderer.flashHit(target, {
        amount: 120 + i * 17,
        wasCrit: i % 2 === 0,
        self: false,
        evaded: false,
        element: sc.element,
        abilityId: skillId,
      });
    });
    for (let t = 0; t < 6; t += 1) renderer.draw(snapshot(2 + t, true), 0.04, null);
    const after = read();
    let luma = 0;
    let blown = 0;
    let black = 0;
    let effect = 0;
    let white = 0;
    let satSum = 0;
    let cosSum = 0;
    let sinSum = 0;
    const pixels = after.length / 4;
    for (let i = 0; i < after.length; i += 4) {
      const r = after[i]!;
      const g = after[i + 1]!;
      const b = after[i + 2]!;
      luma += lumaOf(after, i);
      if (r >= 250 && g >= 250 && b >= 250) blown += 1;
      if (r < 8 && g < 8 && b < 8) black += 1;
      // The effect region: pixels the cast made clearly brighter (an additive light).
      if (lumaOf(after, i) - lumaOf(before, i) > 30) {
        effect += 1;
        const mx = Math.max(r, g, b);
        const mn = Math.min(r, g, b);
        const sat = mx === 0 ? 0 : (mx - mn) / mx;
        satSum += sat;
        if (mn >= 215) white += 1;
        if (mx !== mn) {
          const d = mx - mn;
          let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
          h *= 60;
          cosSum += sat * Math.cos((h * Math.PI) / 180);
          sinSum += sat * Math.sin((h * Math.PI) / 180);
        }
      }
    }
    // Cost, again with the effect on screen is not measured: the cast has ended by the cost loop.
    const hue = ((Math.atan2(sinSum, cosSum) * 180) / Math.PI + 360) % 360;
    const out = {
      frameMs,
      drawMs: inDraw / 20,
      hasPost: renderer.post !== undefined,
      active: renderer.post?.active ?? false,
      samples: renderer.post?.msaaSamples ?? 0,
      meanLuma: luma / pixels,
      blownFraction: blown / pixels,
      blackFraction: black / pixels,
      effectPixels: effect,
      effectHueDeg: hue,
      effectSat: effect === 0 ? 0 : satSum / effect,
      effectWhiteFraction: effect === 0 ? 0 : white / effect,
      playerContrastBefore: contrast(before),
      playerContrastAfter: contrast(after),
    };
    return out;
  }, scenario);
}

/** Smallest angle between two hues, degrees. */
const hueGap = (a: number, b: number): number => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

test.describe("[P29] output pipeline", () => {
  for (const scenario of SCENARIOS) {
    for (const mode of scenario.name === "fire" ? (["on", "off"] as const) : (["on"] as const)) {
      test(`@P29-glow R-29.9 ${scenario.name}, post ${mode}: the frame draws, the effect keeps its look and the player stays readable`, async ({
        page,
      }) => {
        test.setTimeout(180_000);
        const diagnostics = collectErrors(page);
        await page.setViewportSize({ width: 1280, height: 720 });
        const stats = await stage(page, `?post=${mode}`, scenario);
        const tag = stats.hasPost ? "AFTER" : "BEFORE";
        mkdirSync(ARTIFACTS, { recursive: true });
        const png = resolve(ARTIFACTS, `glow-${tag}-${scenario.name}-post-${mode}.png`);
        await page.locator("#p29-host").screenshot({ path: png });
        expect(statSync(png).size).toBeGreaterThan(0);
        mkdirSync(resolve(ARTIFACTS, "../perf"), { recursive: true });
        writeFileSync(
          resolve(ARTIFACTS, `../perf/glow-metrics-${tag}-${scenario.name}-post-${mode}.json`),
          JSON.stringify(stats, null, 2),
        );
        if (scenario.name === "fire") {
          writeFileSync(
            resolve(
              ARTIFACTS,
              `../perf/glow-cost-${tag === "AFTER" ? "" : "BEFORE-"}post-${mode}.json`,
            ),
            JSON.stringify({ mode, frameMs: stats.frameMs, drawMs: stats.drawMs }, null, 2),
          );
        }
        if (!stats.hasPost) return;

        expect(stats.active, "R-29.7: the query picks the plan").toBe(mode === "on");
        expect(stats.samples, "R-29.1: the target is multisampled with post on").toBe(
          mode === "on" ? 4 : 0,
        );
        expect(stats.playerContrastBefore, "the player model is drawn").toBeGreaterThan(30);
        expect(stats.meanLuma, "not black").toBeGreaterThan(40);
        expect(stats.meanLuma, "not blown out").toBeLessThan(200);
        expect(stats.blownFraction, "no wash to white").toBeLessThan(0.03);
        expect(stats.blackFraction, "not a black frame").toBeLessThan(0.1);
        if (scenario.skills.length + scenario.loot.length > 0) {
          expect(stats.effectPixels, "the effect drew").toBeGreaterThan(400);
          expect(stats.effectWhiteFraction, "R-29.9: nothing clips to white").toBeLessThan(
            scenario.whiteMaxFrac,
          );
          if (scenario.beforeHueDeg !== null && scenario.beforeSat !== null) {
            expect(
              hueGap(stats.effectHueDeg, scenario.beforeHueDeg),
              "R-29.9: the effect keeps its hue",
            ).toBeLessThan(LIMITS.hueShiftMaxDeg);
            expect(
              stats.effectSat / scenario.beforeSat,
              "R-29.9: the effect keeps its saturation",
            ).toBeGreaterThan(LIMITS.satRetainMin);
          }
          if (scenario.skills.length > 0) {
            expect(
              stats.playerContrastAfter / stats.playerContrastBefore,
              "R-29.9: the player stays readable inside the effect",
            ).toBeGreaterThan(LIMITS.playerContrastRetainMin);
          }
        }
        if (scenario.beforeLuma !== null) {
          expect(
            stats.meanLuma / scenario.beforeLuma,
            "R-29.9: the map keeps its brightness",
          ).toBeGreaterThan(LIMITS.ashenLumaRetainMin);
        }
        assertNoErrors(diagnostics);
      });
    }
  }
});
