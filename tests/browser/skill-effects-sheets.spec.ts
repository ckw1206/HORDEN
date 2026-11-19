import { test, expect } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { collectErrors, assertNoErrors } from "./m0-canvas.assert";

/**
 * `@P32-sheets` — one contact sheet per element of every skill's cast, flight and impact (`01` §32).
 *
 * The dev gallery (`app/dev/vfx-gallery`) plays every set in its own cell; this spec renders each set
 * at four moments (cast, flight, impact, late impact). A sheet is one element: a row per skill, a column per moment. `SHEET_TAG=BEFORE` names
 * the sheets of a checkout without this change (the same spec runs there, the gallery API being
 * unchanged); the default is `AFTER`.
 *
 * Artifacts (gitignored): `artifacts/skill-effects/<TAG>-<element>.png`.
 * Command: `pnpm exec playwright test --project=chromium --grep "@P32-sheets"`.
 */

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/skill-effects");
const TAG = process.env.SHEET_TAG ?? "AFTER";

test.describe("[P32] skill effect contact sheets", () => {
  test(`@P32-sheets ${TAG}: a sheet per element, every skill drawn at four moments`, async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const diagnostics = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.route(
      (url) => url.pathname === "/",
      (route) => {
        void route.fulfill({
          contentType: "text/html",
          body: "<!doctype html><title>sheets</title><body style='margin:0;background:#0d0f17'>",
        });
      },
    );
    await page.goto("/");
    const sheets = await page.evaluate(async () => {
      const galleryUrl = "/src/app/dev/vfx-gallery.ts";
      const effectsUrl = "/src/render/effects/index.ts";
      interface Def {
        id: string;
        skillId: string;
        colour: string;
        castS?: number;
        travelS?: number;
        impactS?: number;
        linger?: unknown;
      }
      const gal = (await import(/* @vite-ignore */ galleryUrl)) as {
        createVfxGallery(host: HTMLElement): {
          canvas: HTMLCanvasElement;
          renderAt(index: number, t: number): void;
          cells: { rect: { x: number; y: number; w: number; h: number } }[];
        };
      };
      const fx = (await import(/* @vite-ignore */ effectsUrl)) as { VFX_SETS: Def[] };
      const host = document.createElement("div");
      host.style.cssText = "position:fixed;left:0;top:0;width:1280px;height:720px;";
      document.body.appendChild(host);
      const gallery = gal.createVfxGallery(host);
      // The effect sprite atlases load on their own.
      await new Promise((done) => setTimeout(done, 6000));
      const W = 320;
      const H = 180;
      const moments = (d: Def): number[] => {
        const travel = d.travelS ?? 0;
        const impactAt = travel;
        return [
          Math.min(d.castS ?? 0.06, 0.12) * 0.6,
          travel > 0 ? travel * 0.5 : Math.min(d.castS ?? 0.06, 0.12) * 1.2,
          d.impactS !== undefined ? impactAt + d.impactS * 0.35 : travel * 0.9 + 0.1,
          d.impactS !== undefined ? impactAt + d.impactS * 0.85 : travel + 0.3,
        ];
      };
      const elements = [...new Set(fx.VFX_SETS.map((s) => s.colour))];
      const out: Record<string, string> = {};
      for (const element of elements) {
        const rows = fx.VFX_SETS.map((d, i) => ({ d, i })).filter((r) => r.d.colour === element);
        const sheet = document.createElement("canvas");
        sheet.width = W * 4;
        sheet.height = H * rows.length;
        const ctx = sheet.getContext("2d")!;
        rows.forEach((row, r) => {
          moments(row.d).forEach((t, c) => {
            gallery.renderAt(row.i, t);
            // The cell and a margin round it: a big effect spills over its plate.
            const rect = gallery.cells[row.i]!.rect;
            const w = rect.w * 1.8;
            const h = rect.h * 1.8;
            ctx.drawImage(
              gallery.canvas,
              rect.x + rect.w / 2 - w / 2,
              rect.y + rect.h / 2 - h / 2,
              w,
              h,
              c * W,
              r * H,
              W,
              H,
            );
          });
        });
        out[element] = sheet.toDataURL("image/png");
      }
      return out;
    });
    mkdirSync(OUT, { recursive: true });
    const names = Object.keys(sheets);
    expect(names.length, "a sheet for every element").toBeGreaterThanOrEqual(8);
    for (const element of names) {
      writeFileSync(
        resolve(OUT, `${TAG}-${element}.png`),
        Buffer.from(sheets[element]!.split(",")[1]!, "base64"),
      );
    }
    assertNoErrors(diagnostics);
  });
});
