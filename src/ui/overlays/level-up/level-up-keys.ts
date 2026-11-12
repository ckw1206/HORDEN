/**
 * `ui/overlays/level-up/level-up-keys` — the overlay's keyboard dispatcher
 * (`08` §7.4, §10.1, §10.6, §10.8).
 *
 * - `1`..`9` select the card at that position; `←` / `→` move card focus; `R` rerolls,
 *   `B` banishes the focused card, `Esc` skips. `S` is not bound here: it is a movement key
 *   (`08` §10.2), so a player's hand on `W A S D` must never resolve an offer by accident.
 *   Skip is never disabled, so both its routes are always live (`08` §7.3, `R-9.10`).
 * - Bindings match `KeyboardEvent.code` — the physical position, the doctrine
 *   `services/input` states for the same reason (`08` §10.2) — never the printed label:
 *   on a non-QWERTY layout the hand still sits where the on-screen keycap points.
 * - Rising edge only: a repeated `keydown` is dropped before anything runs (`08` §10.6).
 * - A key with no binding here, or whose control is absent, falls through untouched. The
 *   dispatcher calls `preventDefault()` only inside a matched branch, and never for a
 *   chord with `Ctrl`, `Alt` or `Meta` held (`08` §10.8).
 * - `Esc` resolves the offer by skipping (`08` §7.3, §7.4). It is never routed to a "close":
 *   the overlay has no close action, and skip resolves it instead (`05` §3.4). In this phase
 *   `services/input` is not sampling (`08` §10.1) and the pointer lock is already gone, so the
 *   pointer-lock pause trigger cannot fire here too (`08` §10.3, `R-14.9`).
 * - `Tab`, `Enter` and `Space` are the browser's own focus and button activation on the card
 *   buttons.
 */

import type { LevelUpActions } from "./level-up-actions";
import type { LevelUpView } from "./level-up-view";

/** The slice of a `KeyboardEvent` the dispatcher reads. */
export interface KeyEventLike {
  readonly key: string;
  readonly code: string;
  readonly repeat: boolean;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
  readonly metaKey: boolean;
  preventDefault(): void;
}

/** What the dispatcher acts on. */
export interface LevelUpKeyContext {
  readonly view: LevelUpView;
  /** The card that has focus (the banish target). */
  readonly focusedIndex: number;
  readonly actions: LevelUpActions;
  /** Move focus to a card. */
  focusCard(index: number): void;
}

/** Clamp a card index into `[0, count - 1]`. */
export function clampIndex(index: number, count: number): number {
  if (count <= 0) return 0;
  return index < 0 ? 0 : index > count - 1 ? count - 1 : index;
}

/**
 * Handle one `keydown`. Returns `true` when the key matched a binding that is currently
 * available (and `preventDefault()` was called), `false` when it fell through.
 */
export function handleLevelUpKey(event: KeyEventLike, ctx: LevelUpKeyContext): boolean {
  if (event.repeat) return false;
  if (event.ctrlKey || event.altKey || event.metaKey) return false;
  const { view, actions } = ctx;
  const count = view.cards.length;
  const code = event.code;

  const digit = /^Digit([1-9])$/.exec(code);
  if (digit !== null) {
    const card = view.cards[Number(digit[1]) - 1];
    if (card === undefined) return false;
    event.preventDefault();
    actions.select(card.upgradeDefId);
    return true;
  }
  if (code === "ArrowLeft" || code === "ArrowRight") {
    if (count === 0) return false;
    event.preventDefault();
    ctx.focusCard(clampIndex(ctx.focusedIndex + (code === "ArrowLeft" ? -1 : 1), count));
    return true;
  }
  if (code === "Escape") {
    // Skip is a resolving action, never a close (`08` §7.3).
    event.preventDefault();
    actions.skip();
    return true;
  }
  if (code === "KeyR") {
    if (view.rerolls <= 0) return false;
    event.preventDefault();
    actions.reroll();
    return true;
  }
  if (code === "KeyB") {
    const target = view.cards[clampIndex(ctx.focusedIndex, count)];
    if (view.banishes <= 0 || target === undefined) return false;
    event.preventDefault();
    actions.banish(target.upgradeDefId);
    return true;
  }
  return false;
}
