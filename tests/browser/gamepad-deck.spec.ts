/**
 * `@Gamepad-Deck` — an Xbox 360-shaped stub pad, once with the standard mapping and once
 * unmapped in the Linux XInput order (R-33.16, the Steam Input virtual pad's shape), switches a
 * hub tab, the pause's inspector tab and the pause's Settings sections with a bumper (R-33.17,
 * the hub's Settings tab giving them to the hub's top bar), shows in the Controls readout
 * (R-33.18), flips the HUD to pad glyphs on stick motion alone (R-33.1) and moves the player
 * with the left stick (R-33.3). The unmapped run reports a Linux platform, since R-33.16 reads
 * the evdev order only there. The stub proves OUR use of the API, not a real Deck
 * (`./support/pad-stub`). Run:
 *
 *   CI=1 pnpm exec playwright test tests/browser/gamepad-deck.spec.ts --project=chromium --workers=1 --trace off
 */

import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { ENEMY_INSTANCE_CAPACITY, PLAYER_INSTANCE_CAPACITY } from "@/render/scene";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";
import { installProbe, readPositions } from "./p15-probe";
import { beginRunFromCamp, openCamp } from "./p2-flow";
import { installPadStub } from "./support/pad-stub";

const ARTIFACTS = resolve("artifacts/gamepad-deck");
const ENEMY_FLOATS = ENEMY_INSTANCE_CAPACITY * 16;

const VARIANTS = [
  {
    name: "standard",
    id: "Microsoft X-Box 360 pad 0 (STANDARD GAMEPAD Vendor: 28de Product: 11ff)",
    mapping: "standard",
    axes: [0, 0, 0, 0],
    buttons: 17,
    start: 9,
    use: "standard",
    shownAxes: "0.50 0.00 0.00 0.00",
  },
  {
    name: "unmapped",
    id: "28de-11ff-Microsoft X-Box 360 pad 0",
    mapping: "",
    axes: [0, 0, -1, 0, 0, -1, 0, 0],
    buttons: 11,
    start: 7,
    use: "XInput layout",
    shownAxes: "0.50 0.00 -1.00 0.00",
  },
] as const;
/** The bumpers and the bottom face button sit at the same index in both layouts. */
const BOTTOM = 0;
const LB = 4;
const RB = 5;

async function pad(page: Page, call: string): Promise<void> {
  await page.evaluate(`window.__pad.${call}`);
}

/** Press and release across enough frames for the polling page to see both edges. */
async function tap(page: Page, button: number): Promise<void> {
  await pad(page, `press(${button})`);
  await page.waitForTimeout(200);
  await pad(page, `release(${button})`);
  await page.waitForTimeout(200);
}

for (const v of VARIANTS) {
  test(`@Gamepad-Deck ${v.name} mapping: bumpers switch tabs, the stick flips the HUD and moves the player`, async ({
    page,
  }) => {
    test.setTimeout(240_000);
    mkdirSync(ARTIFACTS, { recursive: true });
    const diagnostics = collectErrors(page);
    await page.addInitScript(installPadStub);
    if (v.mapping === "") {
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "platform", { get: () => "Linux x86_64" });
        Object.defineProperty(navigator, "userAgentData", { get: () => ({ platform: "Linux" }) });
      });
    }
    await page.addInitScript(installProbe, {
      seed: 0xd3c4,
      matrixFloats: [PLAYER_INSTANCE_CAPACITY * 16, ENEMY_FLOATS],
      positionFloats: [16, ENEMY_FLOATS],
    });
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto("/");
    await openCamp(page);
    await pad(
      page,
      `connect(${JSON.stringify(v.id)}, 0, ${JSON.stringify(v.mapping)}, ${JSON.stringify(v.axes)}, ${v.buttons})`,
    );

    // The first press only wakes the pad (a button down at connect is held, not pressed, R-33.8).
    await tap(page, BOTTOM);
    const shell = page.getByTestId("hub-shell");
    await expect(shell).toHaveAttribute("data-input-method", "gamepad");
    await expect(page.getByTestId("tab-key-next")).toHaveAttribute("data-glyph", "rb");

    // R-33.17: the right bumper is the next hub tab, the left the previous.
    await expect(page.getByTestId("tab-camp")).toHaveAttribute("aria-current", "page");
    await tap(page, RB);
    await expect(page.getByTestId("tab-camp")).not.toHaveAttribute("aria-current", "page");
    await page.screenshot({ path: resolve(ARTIFACTS, `hub-next-tab-${v.name}.png`) });
    await tap(page, LB);
    await expect(page.getByTestId("tab-camp")).toHaveAttribute("aria-current", "page");

    // R-33.18: the Controls readout names the pad and shows its raw values live.
    await page.getByTestId("tab-settings").click();
    await expect(page.getByTestId("settings-section-controls")).toHaveAttribute(
      "aria-current",
      "true",
    );
    const info = "controls-pad-info-0";
    await expect(page.getByTestId(`${info}-id`)).toHaveText(v.id);
    await expect(page.getByTestId(`${info}-mapping`)).toHaveText(
      v.mapping === "" ? "none" : v.mapping,
    );
    await expect(page.getByTestId(`${info}-counts`)).toHaveText(
      `${v.axes.length} axes, ${v.buttons} buttons`,
    );
    await expect(page.getByTestId(`${info}-use`)).toHaveText(v.use);
    await pad(page, "axis(0, 0.5)");
    await expect(page.getByTestId(`${info}-axes`)).toHaveText(v.shownAxes);
    await pad(page, "axis(0, 0)");
    await expect(page.getByTestId(`${info}-pressed`)).toHaveText("none");
    await page.screenshot({ path: resolve(ARTIFACTS, `controls-pad-info-${v.name}.png`) });

    // R-33.17: on the hub's Settings tab the bumpers move the hub's top bar (Settings is the last
    // tab, so the next wraps to Camp), not the inner Settings sections.
    await tap(page, RB);
    await expect(page.getByTestId("tab-camp")).toHaveAttribute("aria-current", "page");

    // A run: begun by clicks, so the method goes back to keyboard-mouse.
    await beginRunFromCamp(page);
    await expect(page.getByTestId("hud")).toBeVisible({ timeout: 60_000 });
    await page.keyboard.press("KeyW");
    const runUi = page.getByTestId("run-ui");
    await expect(runUi).toHaveAttribute("data-input-method", "keyboard-mouse", { timeout: 15_000 });
    await expect(page.getByTestId("hud-ultimate-key")).toHaveText("R");

    // R-33.1 and R-33.3: the left stick alone flips the HUD to glyphs and moves the player.
    const before = (await readPositions(page, ENEMY_FLOATS)).player;
    await pad(page, "axis(1, -1)");
    await expect(runUi).toHaveAttribute("data-input-method", "gamepad", { timeout: 15_000 });
    await expect(page.getByTestId("hud-ultimate-key")).toHaveAttribute("data-glyph", "rt");
    await page.waitForTimeout(1500);
    const after = (await readPositions(page, ENEMY_FLOATS)).player;
    await pad(page, "axis(1, 0)");
    expect(before).not.toBeNull();
    const travelled = Math.hypot(after!.x - before!.x, after!.z - before!.z);
    expect(travelled, "the left stick moved the player").toBeGreaterThan(0.5);
    await page.screenshot({ path: resolve(ARTIFACTS, `hud-gamepad-${v.name}.png`) });

    // R-33.17 in a run: Start pauses, a bumper switches the inspector's tab.
    if ((await page.getByTestId("level-up-overlay").count()) > 0) {
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("level-up-overlay")).toHaveCount(0);
    }
    await tap(page, v.start);
    await expect(page.getByTestId("pause-menu")).toBeVisible();
    await expect(page.getByTestId("pause-tab-build")).toHaveAttribute("aria-selected", "true");
    await tap(page, RB);
    await expect(page.getByTestId("pause-tab-run")).toHaveAttribute("aria-selected", "true");
    await page.screenshot({ path: resolve(ARTIFACTS, `pause-run-tab-${v.name}.png`) });

    // R-33.17 in the pause's Settings step: the bumpers step the Settings sections, wrapping.
    await page.getByTestId("pause-settings").click();
    await expect(page.getByTestId("settings-section-controls")).toHaveAttribute(
      "aria-current",
      "true",
    );
    await tap(page, RB);
    await expect(page.getByTestId("settings-section-display")).toHaveAttribute(
      "aria-current",
      "true",
    );
    await tap(page, LB);
    await tap(page, LB);
    await expect(page.getByTestId("settings-section-progress")).toHaveAttribute(
      "aria-current",
      "true",
    );
    await page.screenshot({ path: resolve(ARTIFACTS, `pause-settings-section-${v.name}.png`) });

    assertNoErrors(diagnostics);
  });
}
