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
 * - `R-10.9`: a card that needs a replace target opens the replace step instead of resolving.
 *   There, `back` (`Esc`) returns to the cards rather than skipping, the digits take slot 1..3,
 *   the arrows move slot focus and `confirm` (`Enter`) takes the slot button that holds real
 *   focus. With focus on Skip or Back, `Enter` falls through to that button's own activation.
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
  /** `R-10.9` — the card being placed in the replace step, or `null`/absent on the cards. */
  readonly replacing?: number | null;
  /** The slot index that has focus in the replace step. */
  readonly slotFocus?: number;
  /** Open the replace step for a card that needs a target. */
  beginReplace?(cardIndex: number): void;
  /** Leave the replace step for the cards (Back). */
  endReplace?(): void;
  /** Move focus to a slot in the replace step. */
  focusSlot?(slotIndex: number): void;
  /** The slot index of the replace-step slot button holding real focus, or `undefined`. */
  focusedSlotButton?(): number | undefined;
}

/** The slot indices the replace step can target, in slot order (`R-5.1`: never slot 0). */
function targetSlots(view: LevelUpView): number[] {
  const out: number[] = [];
  for (const slot of view.replace.slots) if (!slot.locked) out.push(slot.slotIndex);
  return out;
}

/** The focused target slot, clamped onto a real target. */
function focusedSlot(ctx: LevelUpKeyContext, targets: readonly number[]): number | undefined {
  return targets.includes(ctx.slotFocus ?? -1) ? ctx.slotFocus : targets[0];
}

/** Move slot focus one step left or right, without wrapping. */
function moveSlot(ctx: LevelUpKeyContext, targets: readonly number[], step: number): boolean {
  if (targets.length === 0) return false;
  const at = targets.indexOf(focusedSlot(ctx, targets)!);
  ctx.focusSlot?.(targets[clampIndex(at + step, targets.length)]!);
  return true;
}

/** Pick a card: select it, or open the replace step when it needs a target (`R-10.9`). */
function pickCard(ctx: LevelUpKeyContext, index: number): boolean {
  const card = ctx.view.cards[index];
  if (card === undefined) return false;
  if (!card.needsReplace) {
    ctx.actions.select(card.upgradeDefId);
    return true;
  }
  if (ctx.beginReplace === undefined) return false;
  ctx.beginReplace(index);
  return true;
}

/** The card the replace step is placing, or `undefined` on the cards. */
function replacingCard(ctx: LevelUpKeyContext) {
  return ctx.replacing == null ? undefined : ctx.view.cards[ctx.replacing];
}

/**
 * `R-10.9` — a key in the replace step: `back` returns to the cards (it shares `Esc` with skip,
 * and wins here), the `cardPick` digits take slot 1..3 by position, `navLeft`/`navRight` move
 * slot focus and `confirm` takes the slot button holding real focus. With focus anywhere else
 * (Skip, Back) `confirm` falls through, so the focused button's own activation runs.
 */
function handleReplaceKey(
  event: KeyEventLike,
  ctx: LevelUpKeyContext,
  upgradeDefId: LevelUpView["cards"][number]["upgradeDefId"],
): boolean {
  const code = event.code;
  const targets = targetSlots(ctx.view);
  if (keyBinds("back", code)) {
    event.preventDefault();
    ctx.endReplace?.();
    return true;
  }
  const pick = ACTION_BINDINGS.cardPick.keyboard.indexOf(code);
  if (pick >= 0) {
    if (!targets.includes(pick + 1)) return false;
    event.preventDefault();
    ctx.actions.replace(upgradeDefId, pick + 1);
    return true;
  }
  const left = keyBinds("navLeft", code);
  if (left || keyBinds("navRight", code)) {
    if (!moveSlot(ctx, targets, left ? -1 : 1)) return false;
    event.preventDefault();
    return true;
  }
  if (keyBinds("confirm", code)) {
    const slot = ctx.focusedSlotButton?.();
    if (slot === undefined || !targets.includes(slot)) return false;
    event.preventDefault();
    ctx.actions.replace(upgradeDefId, slot);
    return true;
  }
  return false;
}

/** `R-10.9` — a pad press in the replace step: move, confirm the focused slot, or Back. */
function handleReplacePad(
  button: number,
  ctx: LevelUpKeyContext,
  upgradeDefId: LevelUpView["cards"][number]["upgradeDefId"],
): boolean {
  const targets = targetSlots(ctx.view);
  if (padBinds("back", button)) {
    ctx.endReplace?.();
    return true;
  }
  const left = padBinds("navLeft", button);
  if (left || padBinds("navRight", button)) return moveSlot(ctx, targets, left ? -1 : 1);
  if (padBinds("confirm", button) || padBinds("cardPick", button)) {
    const slot = focusedSlot(ctx, targets);
    if (slot === undefined) return false;
    ctx.actions.replace(upgradeDefId, slot);
    return true;
  }
  return false;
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
  const replacing = replacingCard(ctx);
  if (replacing !== undefined) return handleReplaceKey(event, ctx, replacing.upgradeDefId);

  const pick = ACTION_BINDINGS.cardPick.keyboard.indexOf(code);
  if (pick >= 0) {
    if (view.cards[pick] === undefined) return false;
    event.preventDefault();
    return pickCard(ctx, pick);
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
  const replacing = replacingCard(ctx);
  if (replacing !== undefined) return handleReplacePad(button, ctx, replacing.upgradeDefId);
  const left = padBinds("navLeft", button);
  if (left || padBinds("navRight", button)) {
    if (count === 0) return false;
    ctx.focusCard(clampIndex(ctx.focusedIndex + (left ? -1 : 1), count));
    return true;
  }
  if (padBinds("cardPick", button)) {
    if (count === 0) return false;
    return pickCard(ctx, clampIndex(ctx.focusedIndex, count));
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
