import { test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { beginRun } from "./p2-flow";

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/white-attack-body");
const TAG = process.env.SHOT_TAG ?? "BEFORE";
const SKILLS = (process.env.SKILLS ?? "").split(",").filter((s) => s !== "");

interface Admin {
  actions: {
    setNextRun(n: { creatureId: string | null }): void;
    restart(): void;
    grantSkill(id: string): void;
    setTimeScale(s: number): void;
    setFlag(f: string, on: boolean): void;
    spawn(id: string, n: number, d: number): void;
  };
}
const admin =
  (page: Page) =>
  (fn: string, ...args: unknown[]) =>
    page.evaluate(
      ([f, a]) => {
        const w = window as unknown as { __hordenAdmin: Admin };
        (w.__hordenAdmin.actions as unknown as Record<string, (...x: unknown[]) => void>)[
          f as string
        ]!(...(a as unknown[]));
      },
      [fn, args] as const,
    );

async function shots(page: Page, name: string, n: number): Promise<void> {
  for (let i = 0; i < n; i += 1) {
    await page.screenshot({ path: `${OUT}/${TAG}-${name}-${String(i).padStart(2, "0")}.png` });
  }
}

for (const creature of ["emberling", "aquafin", "thornback"]) {
  test(`@white-body ${TAG} ${creature}: basic attack and skills in a real run`, async ({
    page,
  }) => {
    test.setTimeout(400_000);
    mkdirSync(OUT, { recursive: true });
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("/");
    await beginRun(page, { creature: "emberling" });
    await page.waitForFunction(
      () => (window as unknown as { __hordenAdmin?: unknown }).__hordenAdmin !== undefined,
    );
    const a = admin(page);
    await a("setNextRun", { creatureId: creature });
    await a("restart");
    await page.waitForTimeout(2500);
    await a("setFlag", "godMode", true);
    await a("setTimeScale", 0.35);
    await a("spawn", process.env.ENEMY ?? "basic_crawler", 5, 14);
    await shots(page, `${creature}-basic`, 30);
    for (const skill of SKILLS) {
      // A fresh run per skill, so a level-up offer from the earlier kills never covers the frame.
      await a("setNextRun", { creatureId: creature });
      await a("restart");
      await page.waitForTimeout(2000);
      await a("setFlag", "godMode", true);
      await a("setTimeScale", 0.35);
      await a("grantSkill", skill);
      await a("spawn", process.env.ENEMY ?? "basic_crawler", 5, 12);
      await shots(page, `${creature}-${skill}`, 10);
    }
  });
}
