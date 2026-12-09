/**
 * `@Gamepad-P1` — a stub pad plays a short run, and the HUD follows the active input method
 * (R-33.1, R-33.2, R-33.4, R-33.6, R-33.9, R-33.11). `navigator.getGamepads` is stubbed
 * (`./support/pad-stub`), so this proves OUR use of the API and not any real pad
 * (`artifacts/gamepad-p1/HARDWARE-CHECKLIST.md` is the real-hardware half).
 *
 * Flow: keyboard HUD (ultimate keycap `R`) → a stub Xbox-layout pad appears on a button press
 * and the keycap becomes the right-trigger glyph → the stick moves the player → the trigger
 * fires the ultimate → Start pauses (no pointer lock is held) → resume, then a disconnect
 * pauses and the pause menu says so → a key press returns the HUD to keys. Screenshots of
 * both HUD states at desktop and phone width go to `artifacts/gamepad-p1/`. Run:
 *
 *   CI=1 pnpm exec playwright test tests/browser/gamepad-p1.spec.ts --project=chromium --workers=1 --trace off
 */

import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import {
  ENEMY_INSTANCE_CAPACITY,
  PLAYER_INSTANCE_CAPACITY,
  POOL_ORB_CAPACITY,
  PROJECTILE_INSTANCE_CAPACITY,
} from "@/render/scene";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";
import { offerGone, openOffer } from "./p15-bot";
import { installProbe, readPositions } from "./p15-probe";
import { beginRun } from "./p2-flow";
import { throttleCpu } from "./support/cpu-throttle";
import { afterPolls, installPadStub, pad, tap } from "./support/pad-stub";
import { untilRun, wallBackstopMs } from "./support/run-clock";

const ARTIFACTS = resolve("artifacts/gamepad-p1");
const PINNED_SEED = 0xc1a5_51c0;
const ENEMY_FLOATS = ENEMY_INSTANCE_CAPACITY * 16;
const MATRIX_FLOATS = [
  PLAYER_INSTANCE_CAPACITY * 16,
  ENEMY_FLOATS,
  PROJECTILE_INSTANCE_CAPACITY * 16,
  POOL_ORB_CAPACITY * 16,
];
const XBOX = "Xbox 360 Controller (XInput STANDARD GAMEPAD)";
const SONY = "054c-09cc-Wireless Controller";
/** More polled frames than the R-33.1 lockout: the lockout counts frames, and a software-GL page runs far under 60 Hz. */
const LOCKOUT_POLLS = 45;

/**
 * How long the left stick is given to move the player, in seconds of the run. The HUD's timer
 * reads whole seconds, so the check (`withinRunSeconds`) gives it more than 1 s and at most 2 s.
 */
const STICK_TRAVEL_S = 1.5;
/**
 * How long a pad action (the ultimate, Start, a disconnect) is given to land, in seconds of the
 * run. The HUD's timer reads whole seconds, so the check gives it more than 5 s and at most 6 s.
 */
const ACTION_LAND_S = 5;

const BUTTON = { bottom: 0, right: 1, leftBumper: 4, rightTrigger: 7, start: 9 } as const;

/** Wait until the page has polled the pad more often than the R-33.1 lockout. */
const pastLockout = (page: Page): Promise<void> => afterPolls(page, LOCKOUT_POLLS);

/**
 * Skip every open choice offer with the pad's own skip button (R-33.10): a key would hand the
 * input method back to the keyboard. The run can earn a level, or clear a round, while the test
 * waits, and an offer is not a live phase.
 */
async function clearLevelUp(page: Page): Promise<void> {
  for (let open = await openOffer(page); open !== null; open = await openOffer(page)) {
    await tap(page, BUTTON.right);
    await offerGone(page, open, "skipping a choice offer");
  }
}

/**
 * Do a pad action that only a live phase answers (`act`) until `landed` matches an element.
 * A level reached or a round cleared ends the live phase at once, but its offer shows only
 * after its grace ticks and its beat (R-9.8, R-14.4, R-19.10, R-28.9), so no read of the page
 * can rule one out before the action; and a button pressed then is not gameplay input and,
 * still held when play resumes, stays out until released (R-33.8). An action that met an offer
 * instead of landing is undone (`undo`), the offer skipped, and the action done again. An
 * action that neither lands nor meets an offer within {@link ACTION_LAND_S} seconds of the run
 * fails the wait, named by `what`.
 */
async function whileLive(
  page: Page,
  what: string,
  landed: string,
  act: () => Promise<void>,
  undo: () => Promise<void>,
): Promise<void> {
  for (;;) {
    await clearLevelUp(page);
    await act();
    const met = await untilRun(page, ACTION_LAND_S, what, () =>
      page.evaluate(
        (selector) =>
          document.querySelector(selector) !== null
            ? "landed"
            : document.querySelector('[data-testid="level-up-overlay"]') !== null
              ? "offer"
              : null,
        landed,
      ),
    );
    if (met === "landed") return;
    await undo();
  }
}

const method = (page: Page): Promise<string | null> =>
  page.getByTestId("run-ui").getAttribute("data-input-method");

async function dockBox(page: Page) {
  const box = await page.getByTestId("hud-dock").boundingBox();
  expect(box, "the dock has a box").not.toBeNull();
  return box!;
}

async function settleAnimations(page: Page): Promise<void> {
  await page.waitForFunction(() =>
    document
      .getAnimations()
      .every(
        (a) =>
          a.playState !== "running" ||
          a.effect === null ||
          !Number.isFinite(a.effect.getTiming().iterations ?? 1),
      ),
  );
}

test("@Gamepad-P1 a stub pad plays a run and the HUD follows the input method", async ({
  page,
}) => {
  test.setTimeout(300_000);
  mkdirSync(ARTIFACTS, { recursive: true });
  const diagnostics = collectErrors(page);
  await page.addInitScript(installPadStub);
  await page.addInitScript(installProbe, {
    seed: PINNED_SEED,
    matrixFloats: MATRIX_FLOATS,
    positionFloats: [16, ENEMY_FLOATS],
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await throttleCpu(page);
  await page.goto("/");

  // The gesture rule: a connected pad is invisible until its first press.
  await pad(page, `connect(${JSON.stringify(XBOX)})`);
  expect(await page.evaluate("navigator.getGamepads().filter(Boolean).length")).toBe(0);

  await beginRun(page);
  await expect(page.getByTestId("hud-ultimate-key")).toHaveText("R");
  expect(await method(page)).toBe("keyboard-mouse");
  const keyboardDock = await dockBox(page);
  await settleAnimations(page);
  await page.screenshot({ path: resolve(ARTIFACTS, "hud-keyboard-1280x720.png") });

  // 1. A button press connects the pad and the keycap becomes the trigger glyph.
  await tap(page, BUTTON.bottom);
  await expect(page.getByTestId("run-ui")).toHaveAttribute("data-input-method", "gamepad");
  const ultimate = page.getByTestId("hud-ultimate-key");
  await expect(ultimate).toHaveAttribute("data-glyph", "rt");
  await expect(ultimate).toHaveAttribute("data-family", "letters");
  await expect(ultimate).toBeVisible();
  // The sprite the glyph points at parses as XML in the browser and holds the symbol it names.
  const spriteOk = await page.evaluate(
    async (url) => {
      const doc = new DOMParser().parseFromString(await (await fetch(url)).text(), "image/svg+xml");
      return doc.querySelector("parsererror") === null && doc.getElementById("rt") !== null;
    },
    new URL((await ultimate.locator("use").getAttribute("href")) as string, page.url()).href.split(
      "#",
    )[0]!,
  );
  expect(spriteOk, "the glyph sprite is well-formed and holds #rt").toBe(true);
  const glyphBox = await ultimate.boundingBox();
  expect(glyphBox!.width, "the glyph has a drawn box").toBeGreaterThan(12);
  expect(glyphBox!.height, "the glyph has a drawn box").toBeGreaterThan(12);
  const padDock = await dockBox(page);
  // A long key name widens its slot's column (D-621), so the glyph may only narrow the dock.
  expect(padDock.width - keyboardDock.width, "the glyph never widens the dock").toBeLessThanOrEqual(
    1,
  );
  expect(
    Math.abs(padDock.height - keyboardDock.height),
    "dock height is stable",
  ).toBeLessThanOrEqual(1);
  expect(Math.abs(padDock.y - keyboardDock.y), "dock position is stable").toBeLessThanOrEqual(1);
  await settleAnimations(page);
  await page.screenshot({ path: resolve(ARTIFACTS, "hud-gamepad-1280x720.png") });

  await clearLevelUp(page);
  // 2. The left stick moves the player (R-33.3, R-33.7); at rest it does not (control).
  const read = (): ReturnType<typeof readPositions> => readPositions(page, ENEMY_FLOATS);
  await page.waitForTimeout(400);
  const rest0 = (await read()).player;
  await page.waitForTimeout(600);
  const rest1 = (await read()).player;
  expect(rest0).not.toBeNull();
  expect(
    Math.hypot(rest1!.x - rest0!.x, rest1!.z - rest0!.z),
    "no stick, no movement",
  ).toBeLessThan(0.05);
  // The stick is held until the player has covered the distance, within a budget counted on the
  // run's clock: the run falls behind the wall clock on a page that draws slowly
  // (`./support/run-clock`), and an offer that opens meanwhile holds the player still.
  await pad(page, "axis(1, -1)");
  await untilRun(page, STICK_TRAVEL_S, "the stick moved the player", async () => {
    await clearLevelUp(page);
    const moved = (await read()).player;
    return moved !== null && Math.hypot(moved.x - rest1!.x, moved.z - rest1!.z) > 0.5 ? true : null;
  });
  await pad(page, "axis(1, 0)");

  // 3. The right stick turns the camera: the view's yaw changes the player's heading target.
  // (The yaw reaches the sim as aimYaw; the unit and tape tests prove the number.)
  await pad(page, "axis(2, 1)");
  await page.waitForTimeout(600);
  await pad(page, "axis(2, 0)");

  // 4. The right trigger fires the ultimate.
  await expect(page.getByTestId("hud-ultimate")).toHaveAttribute("data-ready", "true");
  const release = (button: number) => async (): Promise<void> => {
    await pad(page, `release(${button})`);
    await afterPolls(page, 1);
  };
  await whileLive(
    page,
    "the right trigger fired the ultimate",
    '[data-testid="hud-ultimate"][data-ready="false"]',
    () => pad(page, `press(${BUTTON.rightTrigger})`),
    release(BUTTON.rightTrigger),
  );
  await release(BUTTON.rightTrigger)();

  // 5. Start pauses with no pointer lock held, and Resume shows the start glyph.
  await whileLive(
    page,
    "Start paused the run",
    '[data-testid="pause-menu"]',
    () => pad(page, `press(${BUTTON.start})`),
    release(BUTTON.start),
  );
  await release(BUTTON.start)();
  await expect(page.getByTestId("pause-menu")).toBeVisible();
  await expect(page.getByTestId("pause-resume").locator("[data-glyph='start']")).toHaveCount(1);
  await settleAnimations(page);
  await page.screenshot({ path: resolve(ARTIFACTS, "pause-gamepad-1280x720.png") });
  await page.getByTestId("pause-resume").click();
  await expect(page.getByTestId("pause-menu")).toHaveCount(0);

  // 6. A key press after the lockout returns the HUD to keys, with no layout shift.
  await pastLockout(page);
  await page.keyboard.press("KeyW");
  await expect(page.getByTestId("run-ui")).toHaveAttribute("data-input-method", "keyboard-mouse");
  await expect(page.getByTestId("hud-ultimate-key")).toHaveText("R");
  const backDock = await dockBox(page);
  expect(Math.abs(backDock.width - keyboardDock.width)).toBeLessThanOrEqual(1);
  expect(Math.abs(backDock.height - keyboardDock.height)).toBeLessThanOrEqual(1);

  // 7. Sub-threshold noise switches nothing: a 0.3 stick for a second, a hand on the pad.
  await pad(page, "axis(1, 0.3)");
  await page.waitForTimeout(1000);
  await pad(page, "axis(1, 0)");
  expect(await method(page)).toBe("keyboard-mouse");

  // 8. Back to the pad, then a disconnect pauses once and the menu says so.
  await clearLevelUp(page);
  await pastLockout(page);
  await tap(page, BUTTON.bottom);
  await expect(page.getByTestId("run-ui")).toHaveAttribute("data-input-method", "gamepad");
  await whileLive(
    page,
    "the pad's disconnect paused the run",
    '[data-testid="pause-menu"]',
    () => pad(page, "disconnect()"),
    async () => {
      // The pad comes back unseen until a button goes down, and that press makes no edge.
      await pad(page, `connect(${JSON.stringify(XBOX)})`);
      await tap(page, BUTTON.leftBumper);
    },
  );
  await expect(page.getByTestId("pause-menu")).toBeVisible();
  await expect(page.getByTestId("pause-pad-lost")).toBeVisible();
  await settleAnimations(page);
  await page.screenshot({ path: resolve(ARTIFACTS, "pause-disconnected-1280x720.png") });

  // 9. The pad family follows the id: a Sony-vendor pad draws the plain dots (D-555).
  await pad(page, `connect(${JSON.stringify(SONY)})`);
  // The bottom face button would activate Resume in the pause (R-33.10); the bumper only wakes the pad.
  await tap(page, BUTTON.leftBumper);
  await expect(page.getByTestId("pause-resume").locator("[data-glyph='start']")).toHaveCount(1);
  await expect(page.getByTestId("pause-pad-lost")).toHaveCount(0);
  await page.getByTestId("pause-resume").click(); // a click is mouse use: it may switch the method back
  await expect(page.getByTestId("pause-menu")).toHaveCount(0);
  await pastLockout(page);
  await tap(page, BUTTON.bottom);
  await expect(page.getByTestId("run-ui")).toHaveAttribute("data-input-method", "gamepad");
  const sonyUltimate = page.getByTestId("hud-ultimate-key");
  await expect(sonyUltimate).toHaveAttribute("data-glyph", "rt");
  await expect(sonyUltimate).toHaveAttribute("data-family", "plain");

  await clearLevelUp(page);
  // 10. The same two HUD states at phone width.
  await page.setViewportSize({ width: 390, height: 844 });
  await settleAnimations(page);
  await expect(page.getByTestId("hud-ultimate-key")).toBeVisible();
  await page.screenshot({ path: resolve(ARTIFACTS, "hud-gamepad-390x844.png") });
  await pastLockout(page);
  await page.keyboard.press("KeyW");
  await expect(page.getByTestId("hud-ultimate-key")).toHaveText("R");
  await settleAnimations(page);
  await page.screenshot({ path: resolve(ARTIFACTS, "hud-keyboard-390x844.png") });
  const noScroll = await page.evaluate(
    () => document.documentElement.scrollWidth <= window.innerWidth + 1,
  );
  expect(noScroll, "no horizontal scroll at phone width").toBe(true);

  assertNoErrors(diagnostics);
});

/**
 * Installed before any page script: keeps the camera three.js last uploaded, column-major. The
 * projection is the latest perspective `projectionMatrix` (element 11 is -1; a full-screen pass
 * is orthographic). The view is the latest `modelViewMatrix` sent to a program that draws
 * instances (it has an `instanceMatrix` attribute): the instanced lanes sit at the world origin,
 * so their model-view matrix is the camera's view matrix.
 */
function installCameraProbe(): void {
  const state = { view: null as number[] | null, proj: null as number[] | null };
  (window as unknown as { __cameraProbe: typeof state }).__cameraProbe = state;
  const proto = WebGL2RenderingContext.prototype;
  const instanced = new WeakSet<object>();
  const uniforms = new WeakMap<object, { name: string; program: object }>();
  const realAttrib = proto.getAttribLocation;
  proto.getAttribLocation = function wrappedAttrib(
    this: WebGL2RenderingContext,
    program: WebGLProgram,
    name: string,
  ): number {
    if (name === "instanceMatrix") instanced.add(program);
    return realAttrib.call(this, program, name);
  };
  const realLocation = proto.getUniformLocation;
  proto.getUniformLocation = function wrappedLocation(
    this: WebGL2RenderingContext,
    program: WebGLProgram,
    name: string,
  ): WebGLUniformLocation | null {
    const location = realLocation.call(this, program, name);
    if (location !== null) uniforms.set(location, { name, program });
    return location;
  };
  const realMatrix = proto.uniformMatrix4fv as (...a: unknown[]) => void;
  (proto as unknown as Record<string, unknown>).uniformMatrix4fv = function wrappedMatrix(
    this: WebGL2RenderingContext,
    ...a: unknown[]
  ): void {
    const uniform = a[0] === null ? undefined : uniforms.get(a[0] as object);
    if (uniform !== undefined) {
      const m = Array.from(a[2] as Float32Array).slice(0, 16);
      if (uniform.name === "projectionMatrix" && m[11] === -1) state.proj = m;
      if (uniform.name === "modelViewMatrix" && instanced.has(uniform.program)) state.view = m;
    }
    realMatrix.apply(this, a);
  };
}

interface Camera {
  readonly view: readonly number[];
  readonly proj: readonly number[];
}

/** Normalised device x of the world point `(x, 0.9, z)`, the player's centre, seen by `camera`. */
function screenX(camera: Camera, x: number, z: number): number {
  const mul = (m: readonly number[], v: readonly number[]): number[] =>
    [0, 1, 2, 3].map(
      (r) => m[r]! * v[0]! + m[4 + r]! * v[1]! + m[8 + r]! * v[2]! + m[12 + r]! * v[3]!,
    );
  const clip = mul(camera.proj, mul(camera.view, [x, 0.9, z, 1]));
  return clip[0]! / clip[3]!;
}

test("@Gamepad-P1 D and the stick's right move the player towards screen-right, A and the stick's left towards screen-left (R-3.3)", async ({
  page,
}) => {
  test.setTimeout(240_000);
  const diagnostics = collectErrors(page);
  await page.addInitScript(installPadStub);
  await page.addInitScript(installCameraProbe);
  await page.addInitScript(installProbe, {
    seed: PINNED_SEED,
    matrixFloats: MATRIX_FLOATS,
    positionFloats: [16, ENEMY_FLOATS],
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await throttleCpu(page);
  await page.goto("/");
  await pad(page, `connect(${JSON.stringify(XBOX)})`);
  await beginRun(page);

  const read = (): ReturnType<typeof readPositions> => readPositions(page, ENEMY_FLOATS);
  const camera = async (): Promise<Camera> => {
    const c = (await page.evaluate("window.__cameraProbe")) as {
      view: number[] | null;
      proj: number[] | null;
    };
    expect(c.view, "a perspective view matrix was uploaded").not.toBeNull();
    expect(c.proj, "a perspective projection matrix was uploaded").not.toBeNull();
    return { view: c.view!, proj: c.proj! };
  };

  /**
   * Hold an input until the player has moved, release it, and return the change of the player's
   * screen x, both positions projected through the camera as it stood before the hold. The
   * camera turns only on look input, so its orientation is the one the player steered by.
   */
  const screenShift = async (
    hold: () => Promise<void>,
    letGo: () => Promise<void>,
  ): Promise<number> => {
    await clearLevelUp(page);
    await page.waitForTimeout(400);
    const view = await camera();
    const before = (await read()).player;
    expect(before, "the player is drawn").not.toBeNull();
    expect(
      Math.abs(screenX(view, before!.x, before!.z)),
      "the captured camera is the one framing the player",
    ).toBeLessThan(0.5);
    await hold();
    await expect
      .poll(
        async () => {
          await clearLevelUp(page);
          const at = (await read()).player ?? before!;
          return Math.hypot(at.x - before!.x, at.z - before!.z);
        },
        { timeout: wallBackstopMs(STICK_TRAVEL_S), message: "the input moved the player" },
      )
      .toBeGreaterThan(0.5);
    await letGo();
    const after = (await read()).player ?? before!;
    return screenX(view, after.x, after.z) - screenX(view, before!.x, before!.z);
  };

  const key = (code: string): [() => Promise<void>, () => Promise<void>] => [
    () => page.keyboard.down(code),
    () => page.keyboard.up(code),
  ];
  const rightKey = await screenShift(...key("KeyD"));
  expect(rightKey, "D moves the player towards screen-right").toBeGreaterThan(0.02);
  const leftKey = await screenShift(...key("KeyA"));
  expect(leftKey, "A moves the player towards screen-left").toBeLessThan(-0.02);

  await tap(page, BUTTON.leftBumper);
  await expect(page.getByTestId("run-ui")).toHaveAttribute("data-input-method", "gamepad");
  const axis = (x: number): [() => Promise<void>, () => Promise<void>] => [
    () => pad(page, `axis(0, ${x})`),
    () => pad(page, "axis(0, 0)"),
  ];
  const rightStick = await screenShift(...axis(1));
  expect(rightStick, "the stick's right moves the player towards screen-right").toBeGreaterThan(
    0.02,
  );
  const leftStick = await screenShift(...axis(-1));
  expect(leftStick, "the stick's left moves the player towards screen-left").toBeLessThan(-0.02);

  assertNoErrors(diagnostics);
});

/**
 * How far the view turned towards the earlier view's screen-right: the camera's forward axis
 * now (the view matrix's third row, negated) against its screen-right before (the first row),
 * both read column-major. Positive is a turn to the right, negative to the left.
 */
function turnedRight(from: Camera, now: Camera): number {
  const a = from.view;
  const b = now.view;
  return -(b[2]! * a[0]! + b[6]! * a[4]! + b[10]! * a[8]!);
}

test("@Gamepad-P1 the right stick turns the view the way it is pushed (09 §5.3, R-33.4)", async ({
  page,
}) => {
  test.setTimeout(240_000);
  const diagnostics = collectErrors(page);
  await page.addInitScript(installPadStub);
  await page.addInitScript(installCameraProbe);
  await page.setViewportSize({ width: 1280, height: 720 });
  await throttleCpu(page);
  await page.goto("/");
  await pad(page, `connect(${JSON.stringify(XBOX)})`);
  await beginRun(page);

  const camera = async (): Promise<Camera> => {
    const c = (await page.evaluate("window.__cameraProbe")) as {
      view: number[] | null;
      proj: number[] | null;
    };
    expect(c.view, "a view matrix was uploaded").not.toBeNull();
    expect(c.proj, "a perspective projection matrix was uploaded").not.toBeNull();
    return { view: c.view!, proj: c.proj! };
  };
  /** Do `turn`, let the rig settle, and return how far the view turned to the right. */
  const turned = async (turn: () => Promise<void>): Promise<number> => {
    await clearLevelUp(page);
    await page.waitForTimeout(400);
    const before = await camera();
    await turn();
    await page.waitForTimeout(800);
    return turnedRight(before, await camera());
  };

  await tap(page, BUTTON.leftBumper);
  const stickTurn = (x: number) => async (): Promise<void> => {
    await pad(page, `axis(2, ${x})`);
    await afterPolls(page, 4);
    await pad(page, "axis(2, 0)");
  };
  expect(await turned(stickTurn(1)), "right stick RIGHT turns the view right").toBeGreaterThan(
    0.05,
  );
  expect(await turned(stickTurn(-1)), "right stick LEFT turns the view left").toBeLessThan(-0.05);
  // Control: a stick at rest turns nothing, so the reading is the stick's and not drift.
  expect(Math.abs(await turned(stickTurn(0))), "a stick at rest turns nothing").toBeLessThan(0.01);

  assertNoErrors(diagnostics);
});
