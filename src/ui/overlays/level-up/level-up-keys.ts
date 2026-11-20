/**
 * `ui/overlays/level-up/level-up-keys` — the overlay's keyboard dispatcher
 * (`08` §7.4, §10.1, §10.6, §10.8).
 *
 * - Every key is read from the one bindings table (`services/input/action-bindings`, R-33.6),
 *   never hard-coded here: the `cardPick` keys select the card at that position, the `navLeft`
 *   and `navRight` keys move card focus, `reroll` rerolls, `banish` banishes the focused card and
 *   `skip` skips (by default `1`..`9`, `←` / `→`, `R`, `B` and `Esc`). `S` is not bound here: it is a movement key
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

import { ACTION_BINDINGS, keyBinds, padBinds } from "@/services/input";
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

  const pick = ACTION_BINDINGS.cardPick.keyboard.indexOf(code);
  if (pick >= 0) {
    const card = view.cards[pick];
    if (card === undefined) return false;
    event.preventDefault();
    actions.select(card.upgradeDefId);
    return true;
  }
  const left = keyBinds("navLeft", code);
  if (left || keyBinds("navRight", code)) {
    if (count === 0) return false;
    event.preventDefault();
    ctx.focusCard(clampIndex(ctx.focusedIndex + (left ? -1 : 1), count));
    return true;
  }
  if (keyBinds("skip", code)) {
    // Skip is a resolving action, never a close (`08` §7.3).
    event.preventDefault();
    actions.skip();
    return true;
  }
  if (keyBinds("reroll", code)) {
    if (view.rerolls <= 0) return false;
    event.preventDefault();
    actions.reroll();
    return true;
  }
  if (keyBinds("banish", code)) {
    const target = view.cards[clampIndex(ctx.focusedIndex, count)];
    if (view.banishes <= 0 || target === undefined) return false;
    event.preventDefault();
    actions.banish(target.upgradeDefId);
    return true;
  }
  return false;
}

/**
 * Handle one pad press (a standard-mapping button index, R-33.10). The d-pad and the left stick
 * move card focus, the `cardPick` button picks the focused card, and `reroll`, `banish` and
 * `skip` are on the buttons the table gives them (`08` §7.4, §10.2). Returns whether it matched
 * an action that is currently available.
 */
export function handleLevelUpPad(button: number, ctx: LevelUpKeyContext): boolean {
  const { view, actions } = ctx;
  const count = view.cards.length;
  const left = padBinds("navLeft", button);
  if (left || padBinds("navRight", button)) {
    if (count === 0) return false;
    ctx.focusCard(clampIndex(ctx.focusedIndex + (left ? -1 : 1), count));
    return true;
  }
  if (padBinds("cardPick", button)) {
    const card = view.cards[clampIndex(ctx.focusedIndex, count)];
    if (card === undefined) return false;
    actions.select(card.upgradeDefId);
    return true;
  }
  if (padBinds("skip", button)) {
    actions.skip();
    return true;
  }
  if (padBinds("reroll", button)) {
    if (view.rerolls <= 0) return false;
    actions.reroll();
    return true;
  }
  if (padBinds("banish", button)) {
    const target = view.cards[clampIndex(ctx.focusedIndex, count)];
    if (view.banishes <= 0 || target === undefined) return false;
    actions.banish(target.upgradeDefId);
    return true;
  }
  return false;
}
