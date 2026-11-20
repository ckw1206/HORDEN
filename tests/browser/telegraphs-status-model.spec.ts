import { test, expect } from "@playwright/test";
import { ENEMY_CLIP_INDEX } from "@/render/models";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";

/**
 * `@P29-telegraphs-model` — attack tells and status looks reach a rigged horde model (`01` §30,
 * R-27.17 to R-27.19).
 *
 * `telegraphs-status.spec.ts` serves the enemy models empty so its decal pixel counts are measured
 * against the recipe body. This spec runs the same renderer WITH the models loaded and reads the
 * instanced meshes themselves (the scene is observed through three's devtools hook): the lane's
 * body mesh must carry the baked skin, and the instance's colour and act rows must change with
 * the tell (R-30.6), the statuses (R-30.7) and the wind-up (R-27.19).
 */

interface Renderer {
  draw(snapshot: unknown, dtSeconds: number, input: unknown): void;
  statusChanged(info: { handle: number; statusKind: string; applied: boolean }): void;
  dispose(): void;
}

test.describe("[P29] telegraph tells and status looks on a rigged model", () => {
  test("@P29-telegraphs-model the baked instance takes the tell tint, the status tints and the attack act", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const diagnostics = collectErrors(page);
    await page.addInitScript(() => {
      const scenes: unknown[] = [];
      const hook = new EventTarget();
      hook.addEventListener("observe", (event) => {
        const detail = (event as CustomEvent).detail as { isScene?: boolean };
        if (detail?.isScene === true) scenes.push(detail);
      });
      (window as unknown as Record<string, unknown>).__THREE_DEVTOOLS__ = hook;
      (window as unknown as Record<string, unknown>).__scenes = scenes;
    });
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.route("**/", (route) => {
      void route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><title>telegraphs</title><body style='margin:0;background:#0d0f17'>",
      });
    });
    await page.goto("/");

    const result = await page.evaluate(async () => {
      const moduleUrl = "/src/render/scene/index.ts";
      const mod = (await import(/* @vite-ignore */ moduleUrl)) as {
        createRunRenderer(host: HTMLElement): Renderer;
      };
      const host = document.createElement("div");
      host.style.cssText = "position:fixed;left:0;top:0;width:1280px;height:720px;";
      document.body.appendChild(host);
      const renderer = mod.createRunRenderer(host);
      const LANES = 7;
      const handleOf = (id: number): number => 2 ** 32 + id + 1;
      const TICK = 100;
      const SPAN = 40;
      const snapshot = (progress: number | null) => {
        const entities = new Float32Array(2 * LANES);
        entities.set([1, 0, 0, 0, 0, 4, 0], 0);
        entities.set([3, 0, 0, 9, Math.PI, 1, 0], LANES);
        const start = TICK - (progress ?? 0) * SPAN;
        return {
          tick: TICK,
          alpha: 0,
          entities,
          entityHandles: Float64Array.of(handleOf(0), handleOf(2)),
          player: { handle: handleOf(0), x: 0, y: 0, z: 0, rotY: 0, grounded: true },
          lockOnHandle: null,
          bosses: [],
          attackRows: Float32Array.of(1, start, start + SPAN, 0, 9, Math.PI, 3, 0),
          attackKeys: ["tlg_melee_slam"],
          attackCount: progress === null ? 0 : 1,
        };
      };
      interface Mesh {
        isInstancedMesh?: boolean;
        count: number;
        geometry: { getAttribute(n: string): { array: Float32Array } | undefined };
        instanceColor: { array: Float32Array };
        material: { customProgramCacheKey?: () => string };
      }
      const bodyMesh = (): Mesh | undefined => {
        const scenes = (window as unknown as { __scenes: { children: unknown[] }[] }).__scenes;
        let found: Mesh | undefined;
        for (const scene of scenes) {
          (scene as unknown as { traverse(visit: (o: Mesh) => void): void }).traverse((m) => {
            if (
              found === undefined &&
              m.isInstancedMesh === true &&
              m.count > 0 &&
              m.geometry.getAttribute("bakeBones") !== undefined &&
              m.material.customProgramCacheKey?.() === "horden-toon-baked-skin"
            ) {
              found = m;
            }
          });
        }
        if (found !== undefined) return found;
        return undefined;
      };
      // Draw until the lane's model has loaded and its rows show (a lane draws nothing before).
      let mesh: Mesh | undefined;
      for (let wait = 0; wait < 200 && mesh === undefined; wait += 1) {
        await new Promise((done) => setTimeout(done, 100));
        for (let i = 0; i < 4; i += 1) renderer.draw(snapshot(null), 1 / 60, null);
        mesh = bodyMesh();
      }
      if (mesh === undefined) return { loaded: false } as const;
      // Let the spawn pop finish, then read the instance's colour and act after each draw.
      for (let i = 0; i < 40; i += 1) renderer.draw(snapshot(null), 1 / 60, null);
      const read = (snap: unknown) => {
        renderer.draw(snap, 1 / 60, null);
        const colour = Array.from(mesh!.instanceColor.array.slice(0, 3));
        const act = Array.from(mesh!.geometry.getAttribute("instanceAct")!.array.slice(0, 3));
        return { colour, act };
      };
      const base = read(snapshot(null));
      const tell = read(snapshot(0.9));
      const after = read(snapshot(null));
      const status: Record<string, number[]> = {};
      for (const kind of ["Burn", "Freeze"]) {
        renderer.statusChanged({ handle: handleOf(2), statusKind: kind, applied: true });
        status[kind] = read(snapshot(null)).colour;
        renderer.statusChanged({ handle: handleOf(2), statusKind: kind, applied: false });
      }
      const cleared = read(snapshot(null)).colour;
      renderer.dispose();
      return { loaded: true, base, tell, after, status, cleared } as const;
    });

    expect(result.loaded, "the lane's rigged model loaded and is drawn as a baked instance").toBe(
      true,
    );
    if (!result.loaded) return;
    const dist = (a: number[], b: number[]): number =>
      Math.max(...a.map((v, i) => Math.abs(v - b[i]!)));
    // R-30.6 on the model: the tell changes the instance colour while the wind-up fills, and the
    // colour returns when it ends; R-27.19: the same row carries the attack act scrubbed by the fill.
    expect(
      dist(result.tell.colour, result.base.colour),
      "the tell tints the model",
    ).toBeGreaterThan(0.02);
    expect(
      dist(result.after.colour, result.base.colour),
      "the tint ends with the wind-up",
    ).toBeLessThan(0.005);
    expect(result.tell.act[0], "the attack clip").toBe(ENEMY_CLIP_INDEX.attack);
    expect(result.tell.act[1]!, "scrubbed by the fill").toBeCloseTo(0.9, 1);
    expect(result.tell.act[2], "at full weight").toBe(1);
    expect(result.base.act, "no act outside a wind-up").toEqual([0, 0, 0]);
    // R-30.7 on the model: burn reads red, freeze reads blue, and clearing restores the colour.
    const redMinusBlue = (c: number[]): number => c[0]! - c[2]!;
    expect(redMinusBlue(result.status.Burn!)).toBeGreaterThan(
      redMinusBlue(result.base.colour) + 0.02,
    );
    expect(redMinusBlue(result.status.Freeze!)).toBeLessThan(
      redMinusBlue(result.base.colour) - 0.02,
    );
    expect(
      dist(result.cleared, result.base.colour),
      "the colour returns when statuses expire",
    ).toBeLessThan(0.005);
    assertNoErrors(diagnostics);
  });
});
