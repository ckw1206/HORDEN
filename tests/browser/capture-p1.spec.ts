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
  page.on("console", (m) => { if (["error", "warning"].includes(m.type())) console.log("CONSOLE", m.text().slice(0, 600)); });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.addInitScript(() => localStorage.clear());
  await page.goto("/");
  await beginRun(page, { creature: "emberling" });
  await page.waitForFunction(() => (window as unknown as { __hordenAdmin?: unknown }).__hordenAdmin);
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
    if (await page.getByText("Choose an upgrade").count()) await page.keyboard.press("Escape");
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
      for (let i = 0; i < d.length; i += 4) if (d[i]! > 200 && d[i + 1]! > 90 && d[i + 1]! < 200 && d[i + 2]! < 80) n += 1;
      return n;
    }, png.toString("base64"));
  };
  for (let i = 0; i < 120; i += 1) {
    if ((await orange()) > 250) break;
    await skipLevelUp();
    await page.waitForTimeout(150);
  }
  for (let i = 0; i < 14; i += 1) {
    await page.screenshot({ path: `${OUT}/nova-${String(i).padStart(2, "0")}.png` });
    await page.waitForTimeout(220);
  }
});
