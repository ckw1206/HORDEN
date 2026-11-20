/**
 * `tests/browser/support/pad-stub` — a stub for `navigator.getGamepads` (R-33.2). Install it
 * with `page.addInitScript(installPadStub)`. It exposes `window.__pad` to drive the stub pad:
 *
 * - `connect(id, index = 0, mapping = "standard", axes = [0, 0, 0, 0], buttons = 17)` adds a
 *   pad; `axes` are its resting values (an unmapped XInput pad has eight, its triggers at -1);
 * - `axis(i, v)` and `press(i, value = 1)` / `release(i)` move its sticks and buttons;
 * - `disconnect(index = 0)` removes it.
 *
 * It honours the browsers' user-gesture rule: `getGamepads()` returns no pad until a button
 * goes down or an axis moves after the connect, so the "press any button" path is real. The
 * stub proves OUR use of the API; it cannot prove any real pad or browser behaves as the
 * spec says (`docs/design/research/gamepad-design.md` §8.5).
 *
 * The spec's side drives it with {@link pad}, {@link afterPolls} and {@link tap}.
 */

import type { Page } from "@playwright/test";

export interface PadStub {
  connect(id: string, index?: number, mapping?: string, axes?: number[], buttons?: number): void;
  disconnect(index?: number): void;
  axis(index: number, value: number, pad?: number): void;
  press(button: number, value?: number, pad?: number): void;
  release(button: number, pad?: number): void;
  /** How many times the page called `getGamepads()`: proves the page polls. */
  polls(): number;
}

export function installPadStub(): void {
  interface StubPad {
    id: string;
    index: number;
    mapping: string;
    exposed: boolean;
    axes: number[];
    buttons: { pressed: boolean; value: number }[];
  }
  const pads: (StubPad | null)[] = [null, null, null, null];
  let polls = 0;

  const expose = (pad: StubPad): void => {
    if (pad.exposed) return;
    pad.exposed = true;
    const event = new Event("gamepadconnected");
    Object.assign(event, { gamepad: snapshot(pad) });
    window.dispatchEvent(event);
  };
  const snapshot = (pad: StubPad): unknown => ({
    id: pad.id,
    index: pad.index,
    connected: true,
    mapping: pad.mapping,
    timestamp: 0,
    axes: pad.axes.slice(),
    buttons: pad.buttons.map((b) => ({ pressed: b.pressed, touched: b.pressed, value: b.value })),
  });
  const at = (index: number): StubPad => {
    const pad = pads[index];
    if (pad === null || pad === undefined) throw new Error(`pad-stub: no pad at ${index}`);
    return pad;
  };

  Object.defineProperty(navigator, "getGamepads", {
    configurable: true,
    value: (): unknown[] => {
      polls += 1;
      return pads.map((pad) => (pad !== null && pad.exposed ? snapshot(pad) : null));
    },
  });

  const api: PadStub = {
    connect(id, index = 0, mapping = "standard", axes = [0, 0, 0, 0], buttons = 17) {
      pads[index] = {
        id,
        index,
        mapping,
        exposed: false,
        axes: axes.slice(),
        buttons: Array.from({ length: buttons }, () => ({ pressed: false, value: 0 })),
      };
    },
    disconnect(index = 0) {
      const pad = pads[index];
      pads[index] = null;
      if (pad !== null && pad !== undefined && pad.exposed) {
        const event = new Event("gamepaddisconnected");
        Object.assign(event, { gamepad: snapshot(pad) });
        window.dispatchEvent(event);
      }
    },
    axis(index, value, padIndex = 0) {
      const pad = at(padIndex);
      pad.axes[index] = value;
      if (Math.abs(value) > 0.1) expose(pad);
    },
    press(button, value = 1, padIndex = 0) {
      const pad = at(padIndex);
      pad.buttons[button] = { pressed: value >= 0.5, value };
      expose(pad);
    },
    release(button, padIndex = 0) {
      at(padIndex).buttons[button] = { pressed: false, value: 0 };
    },
    polls: () => polls,
  };
  (window as unknown as { __pad: PadStub }).__pad = api;
}

/** Call the stub from the spec, e.g. `pad(page, "press(0)")`. */
export async function pad(page: Page, call: string): Promise<void> {
  await page.evaluate(`window.__pad.${call}`);
}

/** Wait until the page has polled the pad `count` more times. */
export async function afterPolls(page: Page, count: number): Promise<void> {
  const start = (await page.evaluate("window.__pad.polls()")) as number;
  await page.waitForFunction(
    ([from, more]) => (window as unknown as { __pad: PadStub }).__pad.polls() >= from! + more!,
    [start, count],
  );
}

/**
 * Press and release a button, each held until the page has polled it. The page sees a pad only
 * when a frame polls it (R-33.2), so a press timed by the wall clock can fall between two polls
 * of a page that draws slowly, and is then never seen.
 */
export async function tap(page: Page, button: number): Promise<void> {
  await pad(page, `press(${button})`);
  await afterPolls(page, 2);
  await pad(page, `release(${button})`);
  await afterPolls(page, 2);
}
