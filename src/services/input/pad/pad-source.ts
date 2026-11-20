/**
 * `services/input/pad/pad-source` — where pad state comes from (R-33.2). The only file that
 * touches `navigator`. A source is polled once per rendered frame, never from events: the
 * W3C spec returns a snapshot and asks for a sample just before the animation callbacks.
 */

import { PAD_SLOTS } from "../constants";
import { clearPadState, readGamepad, type GamepadLike, type PadState } from "./pad-state";

/** A pad source. */
export interface PadSource {
  /**
   * Fill `slots` (length `PAD_SLOTS`, index order) from the devices now. A slot with no pad
   * is cleared (`connected: false`).
   */
  poll(slots: PadState[]): void;
}

/** The slice of `navigator` the source reads. */
export interface PadNavigator {
  getGamepads(): ArrayLike<GamepadLike | null>;
  readonly platform?: string;
  readonly userAgent?: string;
  readonly userAgentData?: { readonly platform?: string } | undefined;
}

/** Desktop Linux (Android reports a Linux `platform` but has its own pad backend), R-33.16. */
export function isLinuxNavigator(nav: PadNavigator): boolean {
  const platform = nav.userAgentData?.platform ?? nav.platform ?? "";
  return /linux/i.test(platform) && !/android/i.test(nav.userAgent ?? "");
}

/** The browser source over `navigator.getGamepads()`. The platform is read once, here. */
export function createBrowserPadSource(nav: PadNavigator): PadSource {
  const linux = isLinuxNavigator(nav);
  return {
    poll(slots) {
      for (let i = 0; i < slots.length; i += 1) clearPadState(slots[i]!);
      let list: ArrayLike<GamepadLike | null>;
      try {
        list = nav.getGamepads();
      } catch {
        return; // a `gamepad` permissions-policy refusal: no pads
      }
      // MDN says the first entry may be null; the spec's index is what counts.
      for (let i = 0; i < list.length; i += 1) {
        const gamepad = list[i];
        if (gamepad === null || gamepad === undefined) continue;
        if (gamepad.index < 0 || gamepad.index >= PAD_SLOTS || gamepad.index >= slots.length)
          continue;
        readGamepad(gamepad, slots[gamepad.index]!, linux);
      }
    },
  };
}
