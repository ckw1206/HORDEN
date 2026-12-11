import { test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { beginRun } from "./p2-flow";

/**
 * Not a gate: frames of the P1 gameplay pass from a real run (D-651). Runs only when
 * `P1_CAPTURE` names an output folder: `P1_CAPTURE=/tmp/p1 pnpm exec playwright test p1-capture`.
 */
const OUT = process.env["P1_CAPTURE"];

interface Admin {
  actions: Record<string, (...args: unknown[]) => unknown>;
  state(): { readout: { tick: number } };
}
const admin = (page: import("@playwright/test").Page) =>
  page.evaluate(() => typeof (window as unknown as { __hordenAdmin?: Admin }).__hordenAdmin);

test("@p1-capture flames and Mage projectile origin in a real run", async ({ page }) => {
  test.skip(OUT === undefined, "capture only");
  test.setTimeout(240_000);
  mkdirSync(OUT!, { recursive: true });
  page.on("console", (m) => {
    if (["error", "warning"].includes(m.type())) console.log("CONSOLE", m.text().slice(0, 600));
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.addInitScript(() => localStorage.clear());
  await page.goto("/");
  await beginRun(page, { creature: "emberling" });
  await page.waitForFunction(
    () => (window as unknown as { __hordenAdmin?: unknown }).__hordenAdmin,
  );
  void admin;
  const act = (name: string, ...args: unknown[]) =>
    page.evaluate(
      ([n, a]) =>
        (window as unknown as { __hordenAdmin: Admin }).__hordenAdmin.actions[n as string]!(
          ...(a as unknown[]),
        ),
      [name, args] as const,
    );
  const skipLevelUp = async (): Promise<void> => {
    const skip = page.getByText("Skip", { exact: false }).first();
    if ((await page.getByText(/Choose an upgrade|choose a reward/).count()) > 0)
      await page.keyboard.press("Escape");
    void skip;
  };
  await act("grantSkill", "flame_nova");
  await act("setFlag", "godMode", true);
  await act("spawn", "basic_crawler", 10, 3);
  // Wait for the nova's ring (a large orange sweep), then take the aftermath frame by frame.
  const orange = async (): Promise<number> => {
    const png = await page.screenshot({ type: "jpeg", quality: 40, scale: "css" });
    return page.evaluate(async (b64) => {
      const img = new Image();
      img.src = `data:image/jpeg;base64,${b64}`;
      await img.decode();
      const c = document.createElement("canvas");
      c.width = 160;
      c.height = 90;
      const g = c.getContext("2d")!;
      g.drawImage(img, 0, 0, 160, 90);
      const d = g.getImageData(0, 0, 160, 90).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4)
        if (d[i]! > 200 && d[i + 1]! > 90 && d[i + 1]! < 200 && d[i + 2]! < 80) n += 1;
      return n;
    }, png.toString("base64"));
  };
  for (let i = 0; i < 70; i += 1) {
    await skipLevelUp();
    if (i % 10 === 2) await act("spawn", "basic_crawler", 5, 4);
    await page.screenshot({ path: `${OUT}/seq-${String(i).padStart(2, "0")}.png` });
  }
});

test("@p1-capture flame nova ground flames over time (run renderer, frozen frames)", async ({
  page,
}) => {
  test.skip(OUT === undefined, "capture only");
  test.setTimeout(120_000);
  page.on("console", (m) => console.log("PAGE", m.type(), m.text().slice(0, 600)));
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.route("**/", (route) => {
    void route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><title>nova</title><body style='margin:0;background:#0d0f17'>",
    });
  });
  await page.goto("/");
  await page.evaluate(async () => {
    const url = "/src/render/scene/index.ts";
    const mod = (await import(/* @vite-ignore */ url)) as {
      createRunRenderer(host: HTMLElement): {
        draw(s: unknown, dt: number, i: unknown): void;
        skillCast(i: Record<string, unknown>): void;
      };
    };
    const host = document.createElement("div");
    host.style.cssText = "position:fixed;left:0;top:0;width:1280px;height:720px;";
    document.body.appendChild(host);
    const renderer = mod.createRunRenderer(host);
    const handleOf = (id: number): number => 2 ** 32 + id + 1;
    const entities = new Float32Array(7);
    entities.set([1, 0, 0, 0, Math.PI, 4, 0]);
    const snap = (tick: number) => ({
      tick,
      alpha: 1,
      entities,
      entityHandles: new Float64Array([handleOf(0)]),
      orbValues: new Float32Array(1),
      player: { handle: handleOf(0), x: 0, y: 0, z: 0, rotY: 0, grounded: true },
      lockOnHandle: null,
      bosses: [],
    });
    (window as unknown as Record<string, unknown>)["__nova"] = {
      start: async () => {
        const stats = (renderer as unknown as { skills: { ready: boolean } }).skills;
        for (let i = 0; i < 400 && !stats.ready; i += 1) {
          renderer.draw(snap(1), 0.016, null);
          await new Promise((done) => setTimeout(done, 50));
        }
        console.log("skills ready", stats.ready);
        renderer.draw(snap(1), 0.016, null);
        renderer.skillCast({ skillId: "flame_nova", x: 0, y: 0, z: 0, targetHandle: 0 });
      },
      advance: (s: number, tick: number) => {
        let left = s;
        while (left > 0.0001) {
          const d = Math.min(left, 0.05);
          renderer.draw(snap(tick), d, null);
          left -= d;
        }
      },
    };
  });
  await page.evaluate(() =>
    (window as unknown as { __nova: { start(): Promise<void> } }).__nova.start(),
  );
  let tick = 2;
  for (const t of [0.15, 0.5, 1.0, 2.0, 2.8, 3.4]) {
    await page.evaluate(
      ([s, k]) =>
        (window as unknown as { __nova: { advance(a: number, b: number): void } }).__nova.advance(
          s as number,
          k as number,
        ),
      [
        t === 0.15 ? 0.15 : t - [0.15, 0.5, 1.0, 2.0, 2.8][[0.5, 1.0, 2.0, 2.8, 3.4].indexOf(t)]!,
        tick,
      ] as const,
    );
    tick += 1;
    await page.screenshot({ path: `${OUT}/nova-t${String(t).replace(".", "_")}.png` });
  }
});
