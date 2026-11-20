import { test, expect } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { collectErrors, assertNoErrors } from "./m0-canvas.assert";

/**
 * `@ModelDetail` — R-27.16 on the three player classes in the game's own character renderer
 * (toon material, outline hull). Each view is drawn twice, bare and with the outline, and
 * screenshots go to `artifacts/player-model-detail/<tag>/<class>-<view>.png` (`<tag>` is
 * `MODEL_DETAIL_TAG`, `before` or `after` the detail pass). The test fails when the outline
 * is missing beyond the silhouette (the hull is not drawn), or when ink falls over the eyes
 * (the hull pokes through the surface, or the depth shift is lost). It does not catch an outline
 * on an eye or eyebrow vertex: the hull sits behind the surface there and `EYE_STRIP` does not
 * cover every brow top and end. `characters-detail.test.ts` guards that headlessly (`_outline`
 * all zero on the eye and brow slots).
 *
 * Command: `MODEL_DETAIL_TAG=after pnpm exec playwright test tests/browser/model-detail.spec.ts --project=chromium`.
 */

const TAG = process.env.MODEL_DETAIL_TAG ?? "after";
const OUT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../artifacts/player-model-detail",
  TAG,
);

type Cam = { pos: number[]; look: number[]; fov: number };
const rad = (d: number): number => (d * Math.PI) / 180;
/** A camera `dist` m from `look`, turned `yaw` degrees about the model (0 = in front, 90 = its left side, +X). */
const orbit = (look: number[], dist: number, yaw: number, fov: number, rise = 0): Cam => ({
  pos: [
    look[0]! + dist * Math.sin(rad(yaw)),
    look[1]! + rise,
    look[2]! + dist * Math.cos(rad(yaw)),
  ],
  look,
  fov,
});

const HEROES = ["warrior", "archer", "mage"];
const VIEWS: [string, Cam][] = [
  ["front", orbit([0, 0.9, 0], 5.2, 0, 30, 0.2)],
  ["three-quarter", orbit([0, 0.9, 0], 5.2, 40, 30, 0.2)],
  ["face", orbit([0, 1.62, 0.05], 0.9, 25, 30)],
  ["hands", orbit([0, 0.95, 0.1], 2.0, 0, 30)],
  // the game's camera: 7 m behind the player, 25 degrees up, a 60 degree field (R-4.1)
  [
    "gameplay",
    { pos: [0, 1 + 7 * Math.sin(rad(25)), -7 * Math.cos(rad(25))], look: [0, 1, 0], fov: 60 },
  ],
  ["left-arm", orbit([0.4, 1.15, 0.1], 1.5, 60, 30)],
];

/**
 * The eyes and eyebrows of each class in the `face` view, in screenshot pixels (x0, y0, x1, y1).
 * The rule's zero-outline vertices (R-27.16) must leave this strip free of ink; the rest of the
 * face keeps ink only where a crease or a silhouette really is.
 */
const EYE_STRIP: Record<string, readonly number[]> = {
  warrior: [125, 264, 250, 310],
  archer: [125, 264, 250, 310],
  mage: [128, 318, 255, 372],
};
/** The outline drawn beyond a silhouette in the `front` view is thousands of pixels (about 8,000 to 10,000 measured); a hull that is not drawn leaves none. */
const OUTSIDE_INK_MIN = 2000;

/** Ink pixels the outline adds outside the bare silhouette (`outside`) and inside `EYE_STRIP` (`eyes`). */
interface InkCount {
  outside: number;
  eyes: number;
}

test.describe("@ModelDetail", () => {
  test("every class, every detail view: an outline beyond the silhouette and no ink over the eyes", async ({
    page,
  }) => {
    test.setTimeout(300_000);
    const diagnostics = collectErrors(page);
    await page.setViewportSize({ width: 480, height: 640 });
    await page.route("**/", (route) => {
      void route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><title>views</title><body style='margin:0'><div id='host' style='width:480px;height:640px'></div>",
      });
    });
    await page.goto("/");
    mkdirSync(OUT, { recursive: true });
    const draw = async (h: string, camera: Cam, outline: boolean): Promise<Buffer> => {
      await page.evaluate(
        async (req) => {
          const url = "/tests/browser/support/model-view.ts";
          const mod = (await import(/* @vite-ignore */ url)) as {
            showModel(host: HTMLElement, r: unknown): Promise<void>;
          };
          await mod.showModel(document.getElementById("host")!, req);
        },
        {
          url: `/assets/models/characters/${h}.glb`,
          role: "hero",
          clip: "idle",
          time: 0,
          side: "front",
          camera,
          outline,
        },
      );
      return page.locator("#host").screenshot();
    };
    const count = (h: string, bare: Buffer, full: Buffer): Promise<InkCount> =>
      page.evaluate(
        async ({ a, b, box }) => {
          const read = async (b64: string): Promise<Uint8ClampedArray> => {
            const bitmap = await createImageBitmap(
              await (await fetch(`data:image/png;base64,${b64}`)).blob(),
            );
            const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
            const ctx = canvas.getContext("2d")!;
            ctx.drawImage(bitmap, 0, 0);
            return ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
          };
          const bare = await read(a);
          const full = await read(b);
          const w = 480;
          const dist = (p: Uint8ClampedArray, q: Uint8ClampedArray, i: number, j: number): number =>
            Math.abs(p[i]! - q[j]!) +
            Math.abs(p[i + 1]! - q[j + 1]!) +
            Math.abs(p[i + 2]! - q[j + 2]!);
          let outside = 0;
          let eyes = 0;
          for (let i = 0; i < bare.length; i += 4) {
            const luma = 0.2126 * full[i]! + 0.7152 * full[i + 1]! + 0.0722 * full[i + 2]!;
            // ink: a dark pixel the outline drew over what the bare render showed
            if (luma >= 75 || dist(bare, full, i, i) <= 60) continue;
            const onModel = dist(bare, bare, i, 0) > 30; // the bare render's corner is the background
            const x = (i / 4) % w;
            const y = Math.floor(i / 4 / w);
            if (!onModel) outside += 1;
            else if (x >= box[0]! && x < box[2]! && y >= box[1]! && y < box[3]!) eyes += 1;
          }
          return { outside, eyes };
        },
        { a: bare.toString("base64"), b: full.toString("base64"), box: [...EYE_STRIP[h]!] },
      );
    for (const h of HEROES)
      for (const [view, camera] of VIEWS) {
        const bare = await draw(h, camera, false);
        const full = await draw(h, camera, true);
        writeFileSync(resolve(OUT, `${h}-${view}.png`), full);
        if (view === "front") {
          const { outside } = await count(h, bare, full);
          expect(outside, `${h} front: ink beyond the silhouette`).toBeGreaterThan(OUTSIDE_INK_MIN);
        }
        if (view === "face") {
          const { eyes } = await count(h, bare, full);
          expect(eyes, `${h} face: ink over the eyes and eyebrows`).toBe(0);
        }
      }
    assertNoErrors(diagnostics);
  });
});
