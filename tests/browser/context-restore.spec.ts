import { test, expect } from "@playwright/test";

/**
 * WebGL context loss and restore (`WEBGL_lose_context`): after the context comes back the run
 * renderer draws the same frame as before, with the post chain on and off, over several cycles,
 * and the page logs no error. three.js re-creates every program, texture, buffer and render target
 * on restore, so this pins that nothing in the renderer holds a GPU object it cannot rebuild.
 * The renderer is mounted alone in an empty document, as `m7-game-render.spec.ts` does.
 */

interface RunRenderer {
  readonly canvas: HTMLCanvasElement;
  draw(snapshot: unknown, dtSeconds: number, input: unknown): void;
}

for (const post of ["on", "off"]) {
  test(`@context-restore the renderer draws the same frame after a restore (post=${post})`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    await page.setViewportSize({ width: 640, height: 360 });
    await page.route("**/", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><title>renderer</title><body style='margin:0;background:#0d0f17'>",
      }),
    );
    await page.goto(`/?post=${post}`);

    const result = await page.evaluate(async () => {
      const moduleUrl = "/src/render/scene/index.ts";
      const mod = (await import(/* @vite-ignore */ moduleUrl)) as {
        createRunRenderer(host: HTMLElement): RunRenderer;
      };
      const host = document.createElement("div");
      host.style.cssText = "position:fixed;left:0;top:0;width:640px;height:360px;";
      document.body.appendChild(host);
      const renderer = mod.createRunRenderer(host);

      const rows = [{ x: 0, z: 0, kind: 4, tint: 0 }];
      for (let i = 1; i <= 30; i += 1) {
        rows.push({
          x: ((i % 8) - 4) * 3,
          z: 4 + Math.floor(i / 8) * 3,
          kind: i % 7 === 0 ? 2 : 1,
          tint: (i % 6) + 1,
        });
      }
      const snapshot = () => {
        const entities = new Float32Array(rows.length * 7);
        const handles = new Float64Array(rows.length);
        rows.forEach((r, i) => {
          entities.set([i + 1, r.x, 0, r.z, 0, r.kind, r.tint], i * 7);
          handles[i] = 2 ** 32 + i + 1;
        });
        return {
          tick: 1,
          alpha: 0,
          entities,
          entityHandles: handles,
          player: { handle: 2 ** 32 + 1, x: 0, y: 0, z: 0, rotY: 0, grounded: true },
          lockOnHandle: null,
          bosses: [],
        };
      };
      const probe = document.createElement("canvas");
      probe.width = renderer.canvas.width;
      probe.height = renderer.canvas.height;
      const ctx = probe.getContext("2d", { willReadFrequently: true })!;
      const settle = async (): Promise<void> => {
        for (let k = 0; k < 15; k += 1) {
          for (let i = 0; i < 5; i += 1) renderer.draw(snapshot(), 0.1, null);
          await new Promise((r) => setTimeout(r, 100));
        }
      };
      const read = (): { sum: number; lit: number } => {
        renderer.draw(snapshot(), 0, null);
        renderer.draw(snapshot(), 0, null);
        ctx.drawImage(renderer.canvas, 0, 0);
        const d = ctx.getImageData(0, 0, probe.width, probe.height).data;
        let sum = 0;
        let lit = 0;
        for (let i = 0; i < d.length; i += 4) {
          const v = d[i]! + d[i + 1]! + d[i + 2]!;
          sum += v;
          if (v > 120) lit += 1;
        }
        return { sum, lit };
      };

      await settle();
      const before = read();
      const ext = renderer.canvas.getContext("webgl2")!.getExtension("WEBGL_lose_context")!;
      const cycles: { sum: number; lit: number }[] = [];
      for (let c = 0; c < 3; c += 1) {
        ext.loseContext();
        await new Promise((r) => setTimeout(r, 150));
        renderer.draw(snapshot(), 0.1, null); // drawing while lost must not throw
        ext.restoreContext();
        await new Promise((r) => setTimeout(r, 300));
        await settle();
        cycles.push(read());
      }
      return { before, cycles };
    });

    expect(result.before.lit).toBeGreaterThan(100_000);
    for (const after of result.cycles) {
      expect(Math.abs(after.sum - result.before.sum) / result.before.sum).toBeLessThan(0.02);
      expect(Math.abs(after.lit - result.before.lit) / result.before.lit).toBeLessThan(0.02);
    }
    expect(errors).toEqual([]);
  });
}
