/**
 * `ui/root/kit/hint` — a catalog string with prompt tokens (R-33.11, `08` §10.4). A token is
 * `{key:<actionId>}`, which follows the active input method, or `{keyboard:<actionId>#<n>}` and
 * `{gamepad:<actionId>}`, which name a device (and, for the keyboard, which of the action's keys,
 * counted from 0) for a line that must say both, such as what resumes a pause. {@link Hint}
 * renders the text around it and an `InputPrompt` in its place, so every locale reuses the
 * mechanism.
 */

import type { ReactNode } from "react";
import { ACTION_BINDINGS, isActionId, keyLabel, type ActionId } from "@/services/input";
import { InputPrompt } from "./input-prompt";

const TOKEN = /\{(key|keyboard|gamepad):(\w+)(?:#(\d+))?\}/g;

/** The action ids a string names, in order. A token that names no action is not returned. */
export function hintActionIds(text: string): readonly string[] {
  return [...text.matchAll(TOKEN)].map((m) => m[2]!);
}

export function Hint({ text }: { readonly text: string }) {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(TOKEN)) {
    const at = match.index;
    if (at > last) parts.push(text.slice(last, at));
    const id = match[2]!;
    const method =
      match[1] === "keyboard" ? "keyboard-mouse" : match[1] === "gamepad" ? "gamepad" : undefined;
    const slot = match[3] === undefined ? undefined : Number(match[3]);
    parts.push(
      isActionId(id) ? (
        <InputPrompt
          key={at}
          action={id as ActionId}
          {...(method === undefined ? {} : { method })}
          {...(slot === undefined ? {} : { slot })}
        />
      ) : (
        match[0]
      ),
    );
    last = at + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}

/** The string with each token replaced by its keyboard label, for an attribute that cannot hold a component. */
export function hintPlain(text: string): string {
  return text.replace(TOKEN, (match, kind: string, id: string, slot: string | undefined) =>
    !isActionId(id)
      ? match
      : kind === "gamepad"
        ? ""
        : keyLabel(ACTION_BINDINGS[id].keyboard[slot === undefined ? 0 : Number(slot)] ?? ""),
  );
}
