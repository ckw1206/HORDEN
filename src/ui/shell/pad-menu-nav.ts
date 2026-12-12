/**
 * `ui/shell/pad-menu-nav` — the pad drives the menus outside a run (R-33.10, D-669). The
 * d-pad and the left stick move focus to the nearest control in that direction, the confirm
 * button presses the focused control (or steps a slider), and the back button sends Esc, which
 * the hub's own key handling already reads. A dialog (`role="dialog"` with `aria-modal`) traps
 * the move: only its controls count while one is open.
 *
 * The geometry is pure (`nearestInDirection`); the DOM part reads rects at the press, so a
 * zoomed hub (`--hz-hub-scale`) needs no correction. Hook-free: `padMenuPress` is one press.
 */

import { forEachMenuAction } from "../store";

export type FocusDirection = "up" | "down" | "left" | "right";

/** A control's box in viewport pixels. */
export interface FocusBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const CONTROLS =
  'button, a[href], input, select, textarea, [role="radio"], [role="tab"], [role="switch"], [tabindex]:not([tabindex="-1"])';

/** How strongly an off-axis offset counts against a candidate against its distance along the move. */
const CROSS_WEIGHT = 2;

/**
 * The index of the box nearest `from` in `direction`, or `-1` when none lies that way. A box
 * qualifies when its centre is past `from`'s centre along the move; its score is the distance
 * along the move plus {@link CROSS_WEIGHT} times the offset across it, so a control in line wins
 * over a nearer one off to the side.
 */
export function nearestInDirection(
  from: FocusBox,
  boxes: readonly FocusBox[],
  direction: FocusDirection,
): number {
  const fx = from.x + from.width / 2;
  const fy = from.y + from.height / 2;
  const vertical = direction === "up" || direction === "down";
  const sign = direction === "up" || direction === "left" ? -1 : 1;
  let best = -1;
  let bestScore = Infinity;
  for (let i = 0; i < boxes.length; i += 1) {
    const box = boxes[i]!;
    const dx = box.x + box.width / 2 - fx;
    const dy = box.y + box.height / 2 - fy;
    const along = (vertical ? dy : dx) * sign;
    if (along <= 1) continue;
    const across = Math.abs(vertical ? dx : dy);
    const score = along + CROSS_WEIGHT * across;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}

function boxOf(element: Element): FocusBox {
  const r = element.getBoundingClientRect();
  return { x: r.left, y: r.top, width: r.width, height: r.height };
}

/** True for a control that can take focus now: enabled, drawn and not inside a hidden branch. */
function usable(element: HTMLElement): boolean {
  if ((element as { disabled?: boolean }).disabled === true) return false;
  if (element.closest('[hidden], [aria-hidden="true"], [inert]') !== null) return false;
  const r = element.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
}

/** The part of `root` the pad may move in: the topmost modal dialog, else `root`. */
export function menuScope(root: HTMLElement): HTMLElement {
  const dialogs = root.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]');
  return dialogs.length > 0 ? dialogs[dialogs.length - 1]! : root;
}

/** Every usable control in `scope`, in document order. */
export function menuControls(scope: HTMLElement): HTMLElement[] {
  return Array.from(scope.querySelectorAll<HTMLElement>(CONTROLS)).filter(usable);
}

/** Move focus one control in `direction` (or to the first control when focus is outside `scope`). */
export function moveMenuFocus(root: HTMLElement, direction: FocusDirection): void {
  const scope = menuScope(root);
  const controls = menuControls(scope);
  if (controls.length === 0) return;
  const active = root.ownerDocument.activeElement as HTMLElement | null;
  if (active === null || !scope.contains(active) || !controls.includes(active)) {
    (scope.querySelector<HTMLElement>('[data-autofocus="true"]') ?? controls[0]!).focus();
    return;
  }
  const others = controls.filter((control) => control !== active);
  const target = others[nearestInDirection(boxOf(active), others.map(boxOf), direction)];
  target?.focus();
}

/** True for a slider, the one input the pad's left and right adjust. */
function isRange(element: Element | null): element is HTMLInputElement {
  return element instanceof HTMLInputElement && RANGE_TYPES.has(element.type);
}

const TEXT_TYPES: ReadonlySet<string> = new Set(["text", "search", "number"]);
const RANGE_TYPES: ReadonlySet<string> = new Set(["range"]);

/** Step a slider by its own step in `direction`, firing the events a drag would. */
function stepRange(input: HTMLInputElement, sign: -1 | 1): void {
  const step = Number(input.step) > 0 ? Number(input.step) : 1;
  const min = input.min === "" ? 0 : Number(input.min);
  const max = input.max === "" ? 100 : Number(input.max);
  const next = Math.min(max, Math.max(min, Number(input.value) + sign * step));
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(input, String(next));
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

/** Press the focused control: click a button, radio, checkbox or tab. */
function confirmFocused(root: HTMLElement): void {
  const active = root.ownerDocument.activeElement as HTMLElement | null;
  if (active === null || !root.contains(active)) {
    moveMenuFocus(root, "down");
    return;
  }
  const tag = active.tagName;
  if (tag === "SELECT" || tag === "TEXTAREA" || active === root) return;
  if (isRange(active) || (tag === "INPUT" && TEXT_TYPES.has((active as HTMLInputElement).type))) {
    return;
  }
  active.click();
}

/** Send Esc to the focused control (or the shell), as the keyboard's back does. */
function sendBack(root: HTMLElement): void {
  const doc = root.ownerDocument;
  const target =
    doc.activeElement !== null && root.contains(doc.activeElement) ? doc.activeElement : root;
  target.dispatchEvent(
    new KeyboardEvent("keydown", {
      key: "Escape",
      code: "Escape",
      bubbles: true,
      cancelable: true,
    }),
  );
}

/** One menu press mask (bit = standard button index) acting on the menu under `root`. */
export function padMenuPress(root: HTMLElement, buttons: number): void {
  forEachMenuAction(buttons, (action) => {
    if (action === "confirm") confirmFocused(root);
    else if (action === "back") sendBack(root);
    else {
      const active = root.ownerDocument.activeElement;
      if (isRange(active) && (action === "left" || action === "right")) {
        stepRange(active, action === "left" ? -1 : 1);
      } else {
        moveMenuFocus(root, action);
      }
    }
  });
}
