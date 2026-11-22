/**
 * `@black-flicker` — R-29.13 in a real run: the Archer fires its basic attack and two projectile
 * skills into a crowd for at least `FRAMES` consecutive frames, with the post chain forced on and
 * forced off (R-29.7), and no frame is flat or mostly the page's clear colour. A NaN in the HDR
 * target, spread by the bloom, shows as exactly that: a transparent canvas over the page.
 * Writes `artifacts/black-flicker/<TAG>-run-post-{on,off}.{png,json}`.
 *
 * GPU-only evidence, not a guard: SwiftShader computes the effect shaders finitely with or without
 * the R-29.13 clamps, so there this spec passes either way. It runs only with `GPU_EVIDENCE=1`, on
 * a machine with a GPU (`--headed`); the headless shader-text tests are what hold R-29.13.
 */
import { expect, test } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { beginRun } from "./p2-flow";

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/black-flicker");
const TAG = process.env.SHOT_TAG ?? "AFTER";
const FRAMES = 320;

interface FrameReport {
  frames: number;
  bad: number;
  firstBad: number;
  worstClearShare: number;
  minLumaRange: number;
  ticks: number;
  hurt: boolean;
  renderer: string;
}

test.skip(!process.env.GPU_EVIDENCE, "GPU-only evidence: set GPU_EVIDENCE=1 and run --headed");

for (const post of ["on", "off"] as const) {
  test(`@black-flicker post ${post}: no blank frame while the Archer attacks`, async ({ page }) => {
    test.setTimeout(600_000);
    mkdirSync(OUT, { recursive: true });
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(`/?post=${post}`);
    await beginRun(page, { creature: "emberling" });
    await page.waitForFunction(
      () => (window as unknown as { __hordenAdmin?: unknown }).__hordenAdmin !== undefined,
    );
    const report = await page.evaluate(async (frames): Promise<FrameReport> => {
      interface Admin {
        state(): {
          readout: { tick: number };
          enemies: readonly { health: number; maxHealth: number }[];
        };
        actions: Record<string, (...a: unknown[]) => void>;
      }
      const admin = (window as unknown as { __hordenAdmin: Admin }).__hordenAdmin;
      const act = admin.actions;
      const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
      const pick = (): void =>
        (document.querySelector('[data-testid="level-up-card-0"]') as HTMLElement | null)?.click();
      act.setNextRun!({ creatureId: "aquafin" });
      act.restart!();
      await wait(4000);
      act.setFlag!("godMode", true);
      act.grantSkill!("tide_lance");
      act.grantSkill!("umbral_darts");
      act.spawn!("basic_crawler", 15, 10);
      const picker = setInterval(pick, 250);
      const spawner = setInterval(() => act.spawn!("basic_crawler", 10, 10), 3000);
      await wait(1500);

      const canvas = document.querySelector("canvas")!;
      const gl = canvas.getContext("webgl2");
      const info = gl?.getExtension("WEBGL_debug_renderer_info");
      const renderer = gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "?";
      const small = document.createElement("canvas");
      small.width = 32;
      small.height = 18;
      const ctx = small.getContext("2d", { willReadFrequently: true })!;
      const tick0 = admin.state().readout.tick;
      const r: FrameReport = {
        frames: 0,
        bad: 0,
        firstBad: -1,
        worstClearShare: 0,
        minLumaRange: 255,
        ticks: 0,
        hurt: false,
        renderer,
      };
      await new Promise<void>((done) => {
        const step = (): void => {
          ctx.clearRect(0, 0, 32, 18);
          ctx.drawImage(canvas, 0, 0, 32, 18);
          const d = ctx.getImageData(0, 0, 32, 18).data;
          let clear = 0;
          let lo = 255;
          let hi = 0;
          for (let i = 0; i < d.length; i += 4) {
            const [cr, cg, cb, ca] = [d[i]!, d[i + 1]!, d[i + 2]!, d[i + 3]!];
            // The page behind the canvas is #0d0f17 (index.html).
            if (
              ca < 16 ||
              (Math.abs(cr - 13) < 12 && Math.abs(cg - 15) < 12 && Math.abs(cb - 23) < 12)
            )
              clear += 1;
            const luma = 0.2126 * cr + 0.7152 * cg + 0.0722 * cb;
            lo = Math.min(lo, luma);
            hi = Math.max(hi, luma);
          }
          const share = clear / (d.length / 4);
          r.frames += 1;
          r.worstClearShare = Math.max(r.worstClearShare, share);
          r.minLumaRange = Math.min(r.minLumaRange, hi - lo);
          if (share > 0.5 || hi - lo < 8) {
            r.bad += 1;
            if (r.firstBad < 0) r.firstBad = r.frames;
          }
          if (admin.state().enemies.some((e) => e.health < e.maxHealth)) r.hurt = true;
          if (r.frames < frames) requestAnimationFrame(step);
          else done();
        };
        requestAnimationFrame(step);
      });
      r.ticks = admin.state().readout.tick - tick0;
      clearInterval(picker);
      clearInterval(spawner);
      return r;
    }, FRAMES);
    await page.screenshot({ path: `${OUT}/${TAG}-run-post-${post}.png` });
    writeFileSync(`${OUT}/${TAG}-run-post-${post}.json`, JSON.stringify(report, null, 2) + "\n");

    expect(report.frames).toBeGreaterThanOrEqual(300);
    // The run was live and the shots landed, so the frames sampled are frames of attacking.
    expect(report.ticks).toBeGreaterThan(0);
    expect(report.hurt).toBe(true);
    expect(report).toMatchObject({ bad: 0, firstBad: -1 });
  });
}
