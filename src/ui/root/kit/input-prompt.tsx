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
import {
  cardKeyboardCode,
  keyLabel,
  PAD_BUTTON,
  type ActionId,
  type InputMethod,
  type PadGlyphFamily,
} from "@/services/input";
import { activeFamily, useInput } from "../../store/input-store";
import { promptStrings, type PromptStrings } from "./prompt-strings";

/** The sprite the glyphs are drawn from (`tools/glyphs/build-glyphs.mjs`). */
export const GLYPH_SPRITE_URL = `${import.meta.env.BASE_URL}assets/input/glyphs.svg`;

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
  /** Draw this method regardless of the active one (the Controls list shows both columns). */
  readonly method?: InputMethod;
}

function InputPromptView(props: InputPromptProps) {
  const { action, index = 0, className, testId, hidden } = props;
  const activeMethod = useInput((s) => s.method);
  const method = props.method ?? activeMethod;
  const family = useInput(activeFamily);
  const bindings = useInput((s) => s.bindings);
  const locale = useInput((s) => s.locale);
  const strings = promptStrings(locale);
  const binding = bindings[action];
  const extra = className === undefined ? "" : ` ${className}`;
  const ariaHidden = hidden === true ? true : undefined;

  if (method === "gamepad") {
    const button = binding.pad[0];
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
          <use href={`${GLYPH_SPRITE_URL}#${id}`} />
        </svg>
        {hidden === true ? null : (
          <span className="hz-visually-hidden">{glyphName(id, strings)}</span>
        )}
      </span>
    );
  }

  const code =
    action === "cardPick" ? (index < 9 ? cardKeyboardCode(index) : undefined) : binding.keyboard[0];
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
      {keyLabel(code)}
    </kbd>
  );
}

/**
 * The prompt. It is a memo component on purpose: the screens are hook-free trees (their tests
 * expand function components), and a memo is the one boundary where a hook may live without
 * changing that.
 */
export const InputPrompt = memo(InputPromptView);

/** A fixed keycap for words that are not an action's binding (the Controls list's "W A S D"). */
export function KeyCap({
  children,
  testId,
}: {
  readonly children: string;
  readonly testId?: string;
}) {
  return (
    <kbd className="hz-key" data-testid={testId}>
      {children}
    </kbd>
  );
}
