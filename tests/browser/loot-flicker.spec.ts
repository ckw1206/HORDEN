import { test, expect, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { collectErrors, assertNoErrors } from "./m0-canvas.assert";

/**
 * `@LootFlicker` — the loot pickups measured for temporal flicker in a real browser (`09` §15.3,
 * `R-24.7`, `R-25.6`, `R-29.9`), driving `createRunRenderer` alone with synthetic snapshots as
 * `loot-hold-facing.spec.ts` does.
 *
 * Every gear tier, the gold tiers and the two crystals stand in a row in front of the player at
 * 2, 6, 15 and 30 m, with an empty control spot. Each row is drawn 240 frames at 1/60 s with the
 * camera still and with the camera orbiting at `ORBIT_RAD_S`; for the orbit the row turns about
 * the player with the camera, so each pickup keeps its place on screen while the view of it
 * turns as in a real orbit. After every draw a 64 px crop around each pickup is read, and:
 *
 * - pop rate: the share of frame steps in which more than `POP_AREA` of the pixels change luma by
 *   more than `POP_LUMA`;
 * - blink rate: the same for pixels that change by more than `POP_LUMA` and straight back;
 * - flicker amplitude: the largest swing of the mean luma at or above `FLICKER_HZ`, from a DFT of
 *   the 240 frames (a pulse or blink too fast reads as flicker however smooth each step is);
 * - reversal ratio, HF ratio and activity, recorded for the report (D-574 says why the HF ratio
 *   is not a gate: an aliased edge stepping once scores 2, so the empty ground scores 1.84).
 *
 * With a still camera these are also taken over the pickup's own pixels (those that differ from
 * the empty crop in any frame). The gates are D-574's: with reduced motion nothing changes; with
 * motion a pickup's own pixels pop or blink in at most `STILL_CAMERA_MAX` of the frames and swing
 * at most `FLICKER_AMP_MAX` in the flicker band; under the orbit a pickup adds at most
 * `ORBIT_EXCESS_MAX` (pops, blinks) and `FLICKER_AMP_MAX` (flicker) over the busier of the control
 * crop and itself with reduced motion on the same arc.
 *
 * The matrix is `?post=on|off` × reduced motion on/off. Writes `artifacts/loot-flicker/`
 * (`metrics.json`, one frame strip per cell, the first frame of each row); `LOOT_FLICKER_TAG`
 * names a sub-folder, so a run on another machine or checkout does not overwrite this one.
 *
 * Command: `pnpm exec playwright test tests/browser/loot-flicker.spec.ts --project=chromium`
 * (a GPU host: add `--headed`, or set `BROWSER_GPU_ARGS`, D-564).
 */

const TAG = process.env.LOOT_FLICKER_TAG ?? "";
/** `LOOT_FLICKER_POST=on` (or `off`) runs one half of the matrix, e.g. the post-on half on a GPU host. */
const POSTS = (["off", "on"] as const).filter((p) => (process.env.LOOT_FLICKER_POST ?? p) === p);
const ARTIFACTS = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../artifacts/loot-flicker",
  TAG,
);

const FRAMES = 240;
const SETTLE_FRAMES = 90;
const CROP = 64;
const ORBIT_RAD_S = 0.5;
const POP_LUMA = 48;
const POP_AREA = 0.05;
/** A pixel further than this in luma from the empty crop, in any frame, is the pickup's. */
const MASK_LUMA = 12;
/** A pop or blink needs at least this many pixels, so a pickup a few pixels across is not all noise. */
const POP_MIN_PX = 16;
/**
 * Brightness modulation at or above this rate reads as flicker, not as a pulse: WCAG 2.2 counts
 * three flashes a second as the limit (success criterion 2.3.1); 2 Hz leaves a margin under it.
 */
const FLICKER_HZ = 2;
/** The most a pickup's mean luma may swing at or above `FLICKER_HZ`, luma levels either side (D-574). */
const FLICKER_AMP_MAX = 1.5;
/** A still frame sequence: the DFT of a constant leaves only rounding, far under a luma level. */
const STILL_FLICKER_EPS = 1e-6;
/** With motion and a still camera: the most frames a pickup's own pixels may pop or blink in (D-574). */
const STILL_CAMERA_MAX = 0.05;
/** With motion and the orbit: the most a pickup may pop or blink over its baselines (D-574). */
const ORBIT_EXCESS_MAX = 0.05;
const DISTANCES_M = [2, 6, 15, 30] as const;
/**
 * Where the player stands and the camera's yaw: facing −Z from 25 m along −Z from the spawn, where the
 * 2, 6 and 15 m rows stand on open ground (at 30 m the platform ahead hides the row's left end).
 */
const BASE_YAW_RAD = Math.PI;
const PLAYER_AT: readonly [number, number] = [0, -25];
/** How long the class model and the nature props are given to load before the first pass, ms. */
const LOAD_WAIT_MS = 4000;
/** The frames of every crop copied into the cell's strip. */
const STRIP_FROM = 120;
const STRIP_FRAMES = 12;

/** The row, left to right on screen; `null` is the empty control spot. */
const ROW: readonly (string | null)[] = [
  null,
  "LOOT_GEAR_COMMON",
  "LOOT_GEAR_RARE",
  "LOOT_GEAR_EPIC",
  "LOOT_EMBER_SHARD",
  "LOOT_AETHER_CORE",
  "GOLD_COIN",
  "GOLD_POUCH",
  "GOLD_HEAP",
  "LOOT_GEAR_ULTIMATE",
];

interface Metrics {
  /** The pixels measured. */
  readonly area: number;
  readonly popRate: number;
  readonly hfRatio: number | null;
  /**
   * Reversal ratio: Σ min(|ΔL(t)|, |ΔL(t+1)|) over the steps where the two have opposite signs,
   * over Σ|ΔL|. A pixel stepping once (an aliased edge moving on) scores 0; one that goes
   * and comes back scores 0.5 per blink; a pixel alternating every frame approaches 1.
   */
  readonly reversalRatio: number | null;
  /** The share of frame steps in which more than `POP_AREA` of the pixels reverse by more than `POP_LUMA`. */
  readonly blinkRate: number;
  /** Mean |L(t+1) − L(t)| per pixel per step, over the crop's mean luma. */
  readonly activity: number;
  readonly meanLuma: number;
  /** The largest modulation of the mean luma at or above `FLICKER_HZ`, luma levels either side. */
  readonly flickerAmp: number;
  /** Its frequency, Hz. */
  readonly flickerHz: number;
  /** The largest modulation below `FLICKER_HZ` (a slow pulse or bob), luma levels either side. */
  readonly slowAmp: number;
}

/** A crop's metrics over all its pixels, and over the pickup's own pixels (still camera only). */
interface CropMetrics extends Metrics {
  readonly name: string;
  readonly pickup: Metrics | null;
  readonly centre: readonly [number, number];
}

interface PassResult {
  readonly crops: CropMetrics[];
  readonly strip: string;
  readonly first: string;
  /** The largest drift of a pickup's projected centre over the pass, pixels. */
  readonly drift: number;
}

interface Cell {
  readonly post: boolean;
  readonly reducedMotion: boolean;
  readonly camera: "static" | "orbit";
  readonly distanceM: number;
  readonly crops: CropMetrics[];
  readonly drift: number;
}

declare global {
  interface Window {
    __flicker?: {
      readonly info: { glRenderer: string; postActive: boolean; bloomOn: boolean };
      pass(opts: {
        distanceM: number;
        orbit: boolean;
        reducedMotion: boolean;
        slotBase: number;
      }): PassResult;
    };
  }
}

async function mount(page: Page, post: "on" | "off"): Promise<void> {
  await page.route(
    (url) => url.pathname === "/",
    (route) => {
      void route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><title>loot flicker</title><body style='margin:0;background:#0d0f17'>",
      });
    },
  );
  await page.goto(`/?post=${post}`);
  await page.evaluate(
    async (k) => {
      // The renderer's own three.js instance: its URL is the one the dev server rewrote the
      // scene's bare import to.
      const src = await (await fetch("/src/render/scene/loot-meshes.ts")).text();
      const threeUrl = /from\s+["']([^"']*\/three\.js[^"']*)["']/.exec(src)?.[1];
      if (threeUrl === undefined) throw new Error("three.js import not found");
      type V3 = { x: number; y: number; z: number; project(c: unknown): V3 };
      const THREE = (await import(/* @vite-ignore */ threeUrl)) as {
        PerspectiveCamera: { prototype: { updateMatrixWorld(force?: boolean): void } };
        Vector3: new (x: number, y: number, z: number) => V3;
      };
      // The renderer draws through its own camera, which it brings up to date each draw; the
      // last perspective camera updated is the one the frame was drawn with.
      let camera: { position: V3; fov: number; aspect: number } | null = null;
      const update = THREE.PerspectiveCamera.prototype.updateMatrixWorld;
      THREE.PerspectiveCamera.prototype.updateMatrixWorld = function (this: unknown, force) {
        camera = this as typeof camera;
        update.call(this, force);
      };
      const scene = (await import(/* @vite-ignore */ k.sceneUrl)) as {
        MESH_KIND: Record<string, number>;
        createRunRenderer(host: HTMLElement): {
          canvas: HTMLCanvasElement;
          post?: { active: boolean; bloomOn: boolean };
          draw(snapshot: unknown, dt: number, input: unknown): void;
          setLook(look: Record<string, unknown>): void;
          setReducedMotion(on: boolean): void;
        };
      };
      const config = (await import(/* @vite-ignore */ k.configUrl)) as {
        CAMERA_CONFIG: { defaultPitchRad: number };
      };
      const host = document.createElement("div");
      host.id = "lab-host";
      host.style.cssText = "position:fixed;left:0;top:0;width:960px;height:640px;";
      document.body.appendChild(host);
      const renderer = scene.createRunRenderer(host);
      renderer.setLook({ shakeIntensity: 0, bloom: true, damageNumbers: false, cameraDistance: 1 });
      const canvas = renderer.canvas;
      const gl = (canvas.getContext("webgl2") ?? canvas.getContext("webgl")) as
        WebGL2RenderingContext | WebGLRenderingContext | null;
      const dbg = gl?.getExtension("WEBGL_debug_renderer_info");
      const glRenderer =
        gl === null
          ? "none"
          : String(gl.getParameter(dbg ? dbg.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
      const probe = document.createElement("canvas");
      const ctx = probe.getContext("2d", { willReadFrequently: true })!;
      const pitch = config.CAMERA_CONFIG.defaultPitchRad;
      const gen = 2 ** 32;
      let tick = 1;
      let yaw = k.baseYaw;

      const frame = (rows: number[][], dt: number, input: unknown): void => {
        const all = [[1, k.at[0], k.at[1], scene.MESH_KIND.PLAYER!], ...rows];
        const entities = new Float32Array(all.length * 7);
        const handles = new Float64Array(all.length);
        all.forEach(([slot, x, z, kind], i) => {
          entities.set([slot!, x!, 0, z!, 0, kind!, 0], i * 7);
          handles[i] = gen + slot!;
        });
        renderer.draw(
          {
            tick: tick++,
            alpha: 1,
            entities,
            entityHandles: handles,
            orbValues: new Float32Array(all.length),
            player: { handle: gen + 1, x: k.at[0], y: 0, z: k.at[1], rotY: 0, grounded: true },
            lockOnHandle: null,
            bosses: [],
          },
          dt,
          input,
        );
      };

      const project = (x: number, y: number, z: number): [number, number] => {
        const v = new THREE.Vector3(x, y, z).project(camera);
        return [((v.x + 1) / 2) * canvas.width, ((1 - v.y) / 2) * canvas.height];
      };

      window.__flicker = {
        info: {
          glRenderer,
          postActive: renderer.post?.active ?? false,
          bloomOn: renderer.post?.bloomOn ?? false,
        },
        pass({ distanceM, orbit, reducedMotion, slotBase }) {
          renderer.setReducedMotion(reducedMotion);
          // Every pass starts from the same yaw, so the orbit with and without reduced motion
          // sweeps the same arc; the measured frames are centred on the base yaw.
          yaw = orbit ? k.baseYaw - k.orbit * (1 / 60) * (k.settle + k.frames / 2) : k.baseYaw;
          const dt = 1 / 60;
          // Row layout in camera terms: `s` along screen-right, `f` ahead of the player.
          const tanHalf = Math.tan(((k.fovDeg / 2) * Math.PI) / 180);
          const depth = distanceM + k.eyeBackM;
          // A gap of three spacings at the middle keeps the player's staff out of the crops, and the
          // Ultimate (last) stands further off, so its ground ring stays out of its neighbour's.
          const spacing = (0.8 * 2 * depth * tanHalf * k.aspect) / (k.row.length + 3.6);
          const half = (k.row.length - 1) / 2;
          const offsets = k.row.map(
            (_, i) =>
              (i - half + Math.sign(i - half) * 1.5 + (i === k.row.length - 1 ? 0.6 : 0)) * spacing,
          );
          const kinds = k.row.map((n) => (n === null ? -1 : scene.MESH_KIND[n]!));
          // Forward (sin ψ, cos ψ) and screen-right (−cos ψ, sin ψ) of the camera at yaw ψ (D-570).
          const rowsAt = (psi: number): number[][] => {
            const out: number[][] = [];
            for (let i = 0; i < kinds.length; i += 1) {
              if (kinds[i]! < 0) continue;
              const s = offsets[i]!;
              out.push([
                slotBase + i,
                k.at[0] + Math.sin(psi) * distanceM - Math.cos(psi) * s,
                k.at[1] + Math.cos(psi) * distanceM + Math.sin(psi) * s,
                kinds[i]!,
              ]);
            }
            return out;
          };
          const centreOf = (psi: number, i: number): [number, number] => {
            const s = offsets[i]!;
            return project(
              k.at[0] + Math.sin(psi) * distanceM - Math.cos(psi) * s,
              0.35,
              k.at[1] + Math.cos(psi) * distanceM + Math.sin(psi) * s,
            );
          };
          const n = kinds.length;
          const px = k.crop * k.crop;
          probe.width = canvas.width;
          probe.height = canvas.height;
          /** Read the crops of the frame just drawn, as luma, into `out` at `frame`. */
          const read = (centres: [number, number][], out: Float32Array[], frame: number): void => {
            ctx.drawImage(canvas, 0, 0);
            const img = ctx.getImageData(0, 0, probe.width, probe.height).data;
            for (let c = 0; c < n; c += 1) {
              const x0 = Math.round(centres[c]![0] - k.crop / 2);
              const y0 = Math.round(centres[c]![1] - k.crop / 2);
              const L = out[c]!;
              for (let y = 0; y < k.crop; y += 1) {
                for (let x = 0; x < k.crop; x += 1) {
                  const sx = Math.min(probe.width - 1, Math.max(0, x0 + x));
                  const sy = Math.min(probe.height - 1, Math.max(0, y0 + y));
                  const o = (sy * probe.width + sx) * 4;
                  L[frame * px + y * k.crop + x] =
                    0.2126 * img[o]! + 0.7152 * img[o + 1]! + 0.0722 * img[o + 2]!;
                }
              }
            }
          };
          // A still camera: the crops with no pickup in them, so a pickup's own pixels are known.
          const background = kinds.map(() => new Float32Array(px));
          if (!orbit) {
            for (let i = 0; i < 30; i += 1) frame([], dt, { aimYaw: yaw, aimPitch: pitch });
            read(
              kinds.map((_, i) => centreOf(yaw, i)),
              background,
              0,
            );
          }
          // Settle the camera and the spawn pop; the orbit runs through the settle as well, so the
          // yaw spring's lag is steady by the first measured frame.
          const step = (): void => {
            if (orbit) yaw += k.orbit * dt;
            frame(rowsAt(yaw), dt, { aimYaw: yaw, aimPitch: pitch });
          };
          for (let i = 0; i < k.settle; i += 1) step();
          const centres = kinds.map((_, i) => centreOf(yaw, i));
          const stacks = kinds.map(() => new Float32Array(px * k.frames));
          let drift = 0;
          const strip = document.createElement("canvas");
          strip.width = k.crop * k.stripFrames;
          strip.height = k.crop * n;
          const sctx = strip.getContext("2d")!;
          let first = "";
          for (let f = 0; f < k.frames; f += 1) {
            step();
            read(centres, stacks, f);
            if (f === 0) first = probe.toDataURL("image/png");
            for (let c = 0; c < n; c += 1) {
              const now = centreOf(yaw, c);
              drift = Math.max(drift, Math.hypot(now[0] - centres[c]![0], now[1] - centres[c]![1]));
              if (f >= k.stripFrom && f < k.stripFrom + k.stripFrames) {
                sctx.drawImage(
                  probe,
                  Math.round(centres[c]![0] - k.crop / 2),
                  Math.round(centres[c]![1] - k.crop / 2),
                  k.crop,
                  k.crop,
                  (f - k.stripFrom) * k.crop,
                  c * k.crop,
                  k.crop,
                  k.crop,
                );
              }
            }
          }
          // Clear the row, so the next pass's pickups are new handles with their own spawn pop.
          frame([], dt, { aimYaw: yaw, aimPitch: pitch });

          /** The metrics of one crop's frames over the pixels `mask` marks (all when `null`). */
          const measure = (L: Float32Array, mask: Uint8Array | null): Metrics => {
            let area = 0;
            for (let p = 0; p < px; p += 1) if (mask === null || mask[p] === 1) area += 1;
            let d1 = 0;
            let d2 = 0;
            let rev = 0;
            let pops = 0;
            let blinks = 0;
            let luma = 0;
            const series = new Float64Array(k.frames);
            for (let f = 0; f < k.frames; f += 1) {
              let changed = 0;
              let reversed = 0;
              for (let p = 0; p < px; p += 1) {
                if (mask !== null && mask[p] !== 1) continue;
                const l = L[f * px + p]!;
                luma += l;
                series[f] = series[f]! + l / Math.max(1, area);
                if (f < 1) continue;
                const now = l - L[(f - 1) * px + p]!;
                d1 += Math.abs(now);
                if (Math.abs(now) > k.popLuma) changed += 1;
                if (f < 2) continue;
                const before = L[(f - 1) * px + p]! - L[(f - 2) * px + p]!;
                d2 += Math.abs(now - before);
                if (now * before < 0) {
                  const m = Math.min(Math.abs(now), Math.abs(before));
                  rev += m;
                  if (m > k.popLuma) reversed += 1;
                }
              }
              const need = Math.max(k.popArea * area, k.popMinPx);
              if (area > 0 && changed > need) pops += 1;
              if (area > 0 && reversed > need) blinks += 1;
            }
            const meanLuma = area > 0 ? luma / area / k.frames : 0;
            // The modulation of the measured pixels' mean luma, by frequency: a Hann-windowed DFT
            // of the frames, at 1/(frames × dt) Hz steps. Amplitude in luma levels, either side.
            let flickerAmp = 0;
            let flickerHz = 0;
            let slowAmp = 0;
            let wsum = 0;
            for (let f = 0; f < k.frames; f += 1)
              wsum += 0.5 - 0.5 * Math.cos((2 * Math.PI * f) / (k.frames - 1));
            for (let bin = 1; bin <= k.frames / 2; bin += 1) {
              let re = 0;
              let im = 0;
              for (let f = 0; f < k.frames; f += 1) {
                const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * f) / (k.frames - 1));
                const v = (series[f]! - meanLuma) * w;
                re += v * Math.cos((2 * Math.PI * bin * f) / k.frames);
                im -= v * Math.sin((2 * Math.PI * bin * f) / k.frames);
              }
              const amp = (2 * Math.hypot(re, im)) / wsum;
              const hz = (bin * 60) / k.frames;
              if (hz >= k.flickerHz && amp > flickerAmp) {
                flickerAmp = amp;
                flickerHz = hz;
              }
              if (hz < k.flickerHz && amp > slowAmp) slowAmp = amp;
            }
            return {
              flickerAmp,
              flickerHz,
              slowAmp,
              area,
              popRate: pops / (k.frames - 1),
              blinkRate: blinks / (k.frames - 2),
              hfRatio: d1 > 0 ? d2 / d1 : null,
              reversalRatio: d1 > 0 ? rev / d1 : null,
              activity: area > 0 ? d1 / area / (k.frames - 1) / Math.max(1, meanLuma) : 0,
              meanLuma,
            };
          };
          const crops = kinds.map((_, c) => {
            const L = stacks[c]!;
            let mask: Uint8Array | null = null;
            if (!orbit) {
              // The pickup's pixels: those that differ from the empty crop in any frame.
              mask = new Uint8Array(px);
              const B = background[c]!;
              for (let f = 0; f < k.frames; f += 1) {
                for (let p = 0; p < px; p += 1) {
                  if (Math.abs(L[f * px + p]! - B[p]!) > k.maskLuma) mask[p] = 1;
                }
              }
            }
            return {
              name: k.row[c] ?? "control",
              ...measure(L, null),
              pickup: mask === null ? null : measure(L, mask),
              centre: centres[c]!,
            };
          });
          return { crops, strip: strip.toDataURL("image/png"), first, drift };
        },
      };
      // Place the camera: frames with nothing but the player, then read the eye.
      for (let i = 0; i < 30; i += 1) frame([], 1 / 60, { aimYaw: k.baseYaw, aimPitch: pitch });
      const cam = camera as { position: V3; fov: number; aspect: number } | null;
      if (cam === null) throw new Error("no perspective camera was drawn");
      k.fovDeg = cam.fov;
      k.aspect = cam.aspect;
      k.eyeBackM = Math.hypot(cam.position.x - k.at[0], cam.position.z - k.at[1]);
    },
    {
      row: ROW,
      frames: FRAMES,
      settle: SETTLE_FRAMES,
      crop: CROP,
      orbit: ORBIT_RAD_S,
      popLuma: POP_LUMA,
      popArea: POP_AREA,
      maskLuma: MASK_LUMA,
      popMinPx: POP_MIN_PX,
      flickerHz: FLICKER_HZ,
      stripFrom: STRIP_FROM,
      stripFrames: STRIP_FRAMES,
      baseYaw: BASE_YAW_RAD,
      at: PLAYER_AT,
      fovDeg: 0,
      aspect: 1,
      eyeBackM: 0,
      sceneUrl: "/src/render/scene/index.ts",
      configUrl: "/src/render/scene/scene-config.ts",
    },
  );
}

const savePng = (path: string, dataUrl: string): void => {
  writeFileSync(path, Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64"));
};

const fmt = (v: number | null): string => (v === null ? "  -  " : v.toFixed(3));

test.describe("loot flicker", () => {
  test.use({ viewport: { width: 960, height: 640 } });

  test("@LootFlicker loot pickups do not pop or flicker frame to frame", async ({ page }) => {
    test.setTimeout(60 * 60_000);
    mkdirSync(ARTIFACTS, { recursive: true });
    const cells: Cell[] = [];
    const info: Record<string, unknown> = {};
    let slotBase = (1 << 20) + 2048;
    for (const post of POSTS) {
      const diagnostics = collectErrors(page);
      await mount(page, post);
      await page.waitForTimeout(LOAD_WAIT_MS);
      info[`post-${post}`] = await page.evaluate(() => window.__flicker!.info);
      for (const reducedMotion of [true, false]) {
        for (const camera of ["static", "orbit"] as const) {
          for (const distanceM of DISTANCES_M) {
            slotBase += 16;
            const r = await page.evaluate((o) => window.__flicker!.pass(o), {
              distanceM,
              orbit: camera === "orbit",
              reducedMotion,
              slotBase,
            });
            const name = `post-${post}_rm-${reducedMotion ? "on" : "off"}_${camera}_${distanceM}m`;
            savePng(resolve(ARTIFACTS, `strip_${name}.png`), r.strip);
            if (camera === "static") savePng(resolve(ARTIFACTS, `first_${name}.png`), r.first);
            cells.push({
              post: post === "on",
              reducedMotion,
              camera,
              distanceM,
              crops: r.crops,
              drift: r.drift,
            });
            console.log(
              `${name} drift ${r.drift.toFixed(2)}px\n` +
                r.crops
                  .map(
                    (c) =>
                      `  ${c.name.padEnd(20)} pop ${fmt(c.popRate)} blink ${fmt(c.blinkRate)} hf ${fmt(c.hfRatio)} rev ${fmt(c.reversalRatio)} act ${fmt(c.activity)}` +
                      (c.pickup === null
                        ? ""
                        : ` | own ${c.pickup.area}px pop ${fmt(c.pickup.popRate)} blink ${fmt(c.pickup.blinkRate)} rev ${fmt(c.pickup.reversalRatio)} flick ${fmt(c.pickup.flickerAmp)}@${c.pickup.flickerHz} slow ${fmt(c.pickup.slowAmp)}`),
                  )
                  .join("\n"),
            );
          }
        }
      }
      assertNoErrors(diagnostics);
    }
    writeFileSync(
      resolve(ARTIFACTS, "metrics.json"),
      `${JSON.stringify({ info, frames: FRAMES, crop: CROP, popLuma: POP_LUMA, popArea: POP_AREA, cells }, null, 2)}\n`,
    );

    // The scene was measured: every cell has every pickup, and the orbit kept each crop in place.
    expect(cells).toHaveLength(POSTS.length * 2 * 2 * DISTANCES_M.length);
    for (const cell of cells) {
      expect(cell.crops).toHaveLength(ROW.length);
      expect(cell.drift).toBeLessThan(1);
    }
    const label = (cell: Cell, crop: CropMetrics, what: string): string =>
      `${crop.name} ${what}: post ${cell.post ? "on" : "off"}, reduced motion ` +
      `${cell.reducedMotion ? "on" : "off"}, ${cell.camera} camera, ${cell.distanceM} m`;
    for (const cell of cells.filter((c) => c.camera === "static")) {
      for (const crop of cell.crops) {
        if (crop.pickup === null) continue;
        // R-25.6: a still pickup under a still camera does not change at all.
        const max = cell.reducedMotion ? 0 : STILL_CAMERA_MAX;
        expect.soft(crop.pickup.popRate, label(cell, crop, "pop")).toBeLessThanOrEqual(max);
        expect.soft(crop.pickup.blinkRate, label(cell, crop, "blink")).toBeLessThanOrEqual(max);
        // A pickup too small to have pixels of its own here (hidden, or a few pixels) has no
        // brightness of its own to modulate.
        if (crop.pickup.area >= POP_MIN_PX) {
          expect
            .soft(
              crop.pickup.flickerAmp,
              label(cell, crop, `flicker at ${crop.pickup.flickerHz} Hz`),
            )
            .toBeLessThanOrEqual(cell.reducedMotion ? STILL_FLICKER_EPS : FLICKER_AMP_MAX);
        }
      }
    }
    // Under the orbit the ground and the props that sweep through a crop change it too: what the
    // pickup's own motion adds is measured over the busier of two baselines on the same arc, the
    // empty control crop and the same pickup with reduced motion.
    for (const cell of cells.filter((c) => c.camera === "orbit" && !c.reducedMotion)) {
      const still = cells.find(
        (c) =>
          c.camera === "orbit" &&
          c.reducedMotion &&
          c.post === cell.post &&
          c.distanceM === cell.distanceM,
      )!;
      const control = cell.crops[0]!;
      for (let i = 1; i < cell.crops.length; i += 1) {
        const crop = cell.crops[i]!;
        const base = still.crops[i]!;
        expect
          .soft(crop.popRate - Math.max(control.popRate, base.popRate), label(cell, crop, "pop"))
          .toBeLessThanOrEqual(ORBIT_EXCESS_MAX);
        expect
          .soft(
            crop.blinkRate - Math.max(control.blinkRate, base.blinkRate),
            label(cell, crop, "blink"),
          )
          .toBeLessThanOrEqual(ORBIT_EXCESS_MAX);
        expect
          .soft(
            crop.flickerAmp - Math.max(control.flickerAmp, base.flickerAmp),
            label(cell, crop, `flicker at ${crop.flickerHz} Hz`),
          )
          .toBeLessThanOrEqual(FLICKER_AMP_MAX);
      }
    }
  });
});
