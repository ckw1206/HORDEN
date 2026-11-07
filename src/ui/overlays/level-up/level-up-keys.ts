/**
 * `ui/overlays/level-up/level-up-keys` — the overlay's keyboard dispatcher
 * (`08` §7.4, §10.1, §10.6, §10.8).
 *
 * - `1`..`9` select the card at that position; `←` / `→` move card focus; `R` rerolls,
 *   `B` banishes the focused card, `S` skips.
 * - Rising edge only: a repeated `keydown` is dropped before anything runs (`08` §10.6).
 * - A key with no binding here, or whose control is absent, falls through untouched. The
 *   dispatcher calls `preventDefault()` only inside a matched branch, and never for a
 *   chord with `Ctrl`, `Alt` or `Meta` held (`08` §10.8).
 * - `Esc` is inert (`08` §7.4). `Tab`, `Enter` and `Space` are the browser's own focus and
 *   button activation on the card buttons.
 */

import type { LevelUpActions } from "./level-up-actions";
import type { LevelUpView } from "./level-up-view";

/** The slice of a `KeyboardEvent` the dispatcher reads. */
export interface KeyEventLike {
  readonly key: string;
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
  const key = event.key;

  if (key.length === 1 && key >= "1" && key <= "9") {
    const card = view.cards[Number(key) - 1];
    if (card === undefined) return false;
    event.preventDefault();
    actions.select(card.upgradeDefId);
    return true;
  }
  if (key === "ArrowLeft" || key === "ArrowRight") {
    if (count === 0) return false;
    event.preventDefault();
    ctx.focusCard(clampIndex(ctx.focusedIndex + (key === "ArrowLeft" ? -1 : 1), count));
    return true;
  }
  const letter = key.toLowerCase();
  if (letter === "s") {
    event.preventDefault();
    actions.skip();
    return true;
  }
  if (letter === "r") {
    if (view.rerolls <= 0) return false;
    event.preventDefault();
    actions.reroll();
    return true;
  }
  if (letter === "b") {
    const target = view.cards[clampIndex(ctx.focusedIndex, count)];
    if (view.banishes <= 0 || target === undefined) return false;
    event.preventDefault();
    actions.banish(target.upgradeDefId);
    return true;
  }
  return false;
}
