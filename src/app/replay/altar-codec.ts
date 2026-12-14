/**
 * `app/replay/altar-codec` — the altar's commands of a goddess defense run as tape commands (D-685).
 *
 * The UI command and its tape form are two spellings of one thing: a command code and one byte of
 * operand. A vow's operand is its index plus one, so declining (index -1) is 0.
 */

import type { DefenseUiCommand } from "@/core/contracts";

type Kind = DefenseUiCommand["kind"];
type Coded = { readonly code: number; readonly arg: number };

const CODE_OF: Readonly<Record<Kind, number>> = {
  buy: 0,
  kindling: 1,
  skipPrep: 2,
  vow: 3,
  kindle: 4,
  revive: 5,
};

const OPERAND: Readonly<Record<Kind, (c: never) => number>> = {
  buy: (c: { branch: number }) => c.branch,
  kindling: () => 0,
  skipPrep: () => 0,
  vow: (c: { index: number }) => c.index + 1,
  kindle: (c: { endless: boolean }) => (c.endless ? 1 : 0),
  revive: () => 0,
};

const BUILD: ReadonlyArray<(arg: number) => DefenseUiCommand> = [
  (arg) => ({ kind: "buy", branch: arg }),
  () => ({ kind: "kindling" }),
  () => ({ kind: "skipPrep" }),
  (arg) => ({ kind: "vow", index: arg - 1 }),
  (arg) => ({ kind: "kindle", endless: arg === 1 }),
  () => ({ kind: "revive" }),
];

export function altarToTape(command: DefenseUiCommand): Coded {
  return {
    code: CODE_OF[command.kind],
    arg: (OPERAND[command.kind] as (c: unknown) => number)(command),
  };
}

/** The command a tape entry stands for, or `null` for a code no build writes. */
export function tapeToAltar(code: number, arg: number): DefenseUiCommand | null {
  return BUILD[code]?.(arg) ?? null;
}
