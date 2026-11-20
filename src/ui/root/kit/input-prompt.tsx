/**
 * `ui/root/kit/input-prompt` — the one place a key or a button name is drawn (R-33.11,
 * `08` §10.4). `InputPrompt` takes an action id and draws the keycap under the keyboard-mouse
 * method or the glyph under the gamepad method, from the current bindings table. No screen
 * writes a key name itself; `tests/architecture/no-literal-keycaps.test.ts` holds the line.
 *
 * A glyph is `aria-hidden` and followed by a visually hidden name, so a screen reader hears
 * "right trigger", never an icon. A glyph and a keycap share a height and a fixed width per
 * family, so a method switch does not reflow the dock or the cards.
 */

import { memo } from "react";
import { PAD_BUTTON, type ActionId, type InputMethod, type PadGlyphFamily } from "@/services/input";
import { activeFamily, useInput } from "../../store";
import { keyName, promptStrings, type PromptStrings } from "./prompt-strings";

/** The sprite the glyphs are drawn from (`tools/glyphs/build-glyphs.mjs`). */
export function glyphSpriteUrl(): string {
  return `${import.meta.env.BASE_URL}assets/input/glyphs.svg`;
}

const FACE = ["bottom", "right", "left", "top"] as const;
const SHARED = [
  "lb",
  "rb",
  "lt",
  "rt",
  "back",
  "start",
  "ls-press",
  "rs-press",
  "dpad-up",
  "dpad-down",
  "dpad-left",
  "dpad-right",
] as const;

/** The sprite symbol id for a standard-mapping button index in a family; `null` for an unknown index. */
export function glyphId(family: PadGlyphFamily, index: number): string | null {
  if (index >= PAD_BUTTON.BOTTOM && index <= PAD_BUTTON.TOP) return `${family}-${FACE[index]!}`;
  const shared = SHARED[index - PAD_BUTTON.LEFT_BUMPER];
  return shared === undefined ? null : shared;
}

const NAME_KEY: Readonly<Record<string, keyof PromptStrings>> = {
  bottom: "bottom",
  right: "right",
  left: "left",
  top: "top",
  lb: "lb",
  rb: "rb",
  lt: "lt",
  rt: "rt",
  back: "back",
  start: "start",
  "ls-press": "lsPress",
  "rs-press": "rsPress",
  "dpad-up": "dpadUp",
  "dpad-down": "dpadDown",
  "dpad-left": "dpadLeft",
  "dpad-right": "dpadRight",
};

/** The spoken name of a glyph id (`letters-bottom` and `plain-bottom` are both "bottom face button"). */
export function glyphName(id: string, strings: PromptStrings): string {
  const key = NAME_KEY[id.replace(/^(letters|swapped|plain)-/, "")];
  return key === undefined ? id : strings[key];
}

export interface InputPromptProps {
  readonly action: ActionId;
  /** The card's position for `cardPick` (the `1 2 3` shortcuts); ignored for every other action. */
  readonly index?: number;
  readonly className?: string;
  readonly testId?: string;
  /** Hide the prompt from assistive technology (the control's own name already says it). */
  readonly hidden?: boolean;
  /**
   * Draw this method regardless of the active one (the Controls list shows both columns). A
   * forced `gamepad` prompt for an action the pad does not drive yet draws the "not bound" dash.
   */
  readonly method?: InputMethod;
  /** Which entry of the action's keyboard list to draw (0, the primary binding, by default). */
  readonly slot?: number;
  /** The prompt is drawn inside a run's overlay, where an `"in-run"` action is pad-driven (R-33.6). */
  readonly inRun?: boolean;
  /** Draw nothing under the gamepad method (a level-up card that is not the focused one). */
  readonly padHidden?: boolean;
}

function InputPromptView(props: InputPromptProps) {
  const { action, index = 0, slot = 0, className, testId, hidden } = props;
  const activeMethod = useInput((s) => s.method);
  const method = props.method ?? activeMethod;
  const family = useInput(activeFamily);
  const bindings = useInput((s) => s.bindings);
  const locale = useInput((s) => s.locale);
  const strings = promptStrings(locale);
  const binding = bindings[action];
  const extra = className === undefined ? "" : ` ${className}`;
  const ariaHidden = hidden === true ? true : undefined;

  // R-33.6: a glyph promises a button that works. An action the pad does not drive here draws
  // its keycap under the active gamepad method (`"in-run"` actions outside a run too), or the
  // dash / glyph when the pad column is asked for by name.
  const named = props.method !== undefined;
  const driven =
    binding.padDriven === "all" ||
    (binding.padDriven === "in-run" && (props.inRun === true || named));
  if (method === "gamepad" && props.padHidden === true) return null;
  if (method === "gamepad" && (driven || named)) {
    const button = driven ? binding.pad[0] : undefined;
    const id = button === undefined ? null : glyphId(family, button);
    if (id === null) {
      return (
        <span
          className={`hz-glyph hz-glyph-unbound${extra}`}
          data-testid={testId}
          data-prompt="gamepad"
          aria-hidden={ariaHidden}
        >
          <span aria-hidden="true">—</span>
          {hidden === true ? null : <span className="hz-visually-hidden">{strings.notBound}</span>}
        </span>
      );
    }
    return (
      <span
        className={`hz-glyph${extra}`}
        data-testid={testId}
        data-prompt="gamepad"
        data-glyph={id}
        data-family={family}
        aria-hidden={ariaHidden}
      >
        <svg viewBox="0 0 32 32" aria-hidden="true" focusable="false">
          <use href={`${glyphSpriteUrl()}#${id}`} />
        </svg>
        {hidden === true ? null : (
          <span className="hz-visually-hidden">{glyphName(id, strings)}</span>
        )}
      </span>
    );
  }

  const code = action === "cardPick" ? binding.keyboard[index] : binding.keyboard[slot];
  if (code === undefined) {
    return action === "cardPick" ? null : (
      <kbd
        className={`hz-key${extra}`}
        data-testid={testId}
        data-prompt="keyboard-mouse"
        aria-hidden={ariaHidden}
      >
        —<span className="hz-visually-hidden">{strings.notBound}</span>
      </kbd>
    );
  }
  return (
    <kbd
      className={`hz-key${extra}`}
      data-testid={testId}
      data-prompt="keyboard-mouse"
      aria-hidden={ariaHidden}
    >
      {keyName(code, strings)}
    </kbd>
  );
}

/**
 * The prompt. It is a memo component on purpose: the screens are hook-free trees (their tests
 * expand function components), and a memo is the one boundary where a hook may live without
 * changing that.
 */
export const InputPrompt = memo(InputPromptView);
