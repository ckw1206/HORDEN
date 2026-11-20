/**
 * `ui/settings/controls-list` — the read-only Controls panel (`08` §11.1, §10.4). Two columns,
 * keyboard and mouse beside controller, both always shown whatever method is active: a player
 * can read the controller's layout before touching a pad. It states the browser-owned `Esc`
 * fact and has no control.
 */

import { memo } from "react";
import { DEFAULT_LOCALE, fill, InputPrompt, type Locale } from "../root/kit";
import { useInput } from "../store";
import { controlBindings, controlsStrings } from "./controls-data";

/** The controller status line: the active pad's name, the unsupported-layout line, or how to connect one. */
const PadLine = memo(function PadLine({ locale }: { readonly locale: Locale }) {
  const strings = controlsStrings(locale);
  const padName = useInput((s) => s.padName);
  const unsupported = useInput((s) => s.padUnsupported);
  const line =
    padName !== null
      ? fill(strings.padNamed, { name: padName })
      : unsupported
        ? strings.padUnsupported
        : strings.padHint;
  return (
    <p className="hz-help" data-testid="controls-pad-hint">
      {line}
    </p>
  );
});

export function ControlsList({ locale = DEFAULT_LOCALE }: { readonly locale?: Locale }) {
  const strings = controlsStrings(locale);
  return (
    <section
      className="hz-controls"
      aria-labelledby="hz-controls-title"
      data-testid="controls-list"
    >
      <h3 id="hz-controls-title" className="hz-setting-heading">
        {strings.heading}
      </h3>
      <p className="hz-help">{strings.note}</p>
      <PadLine locale={locale} />
      <dl className="hz-controls-list">
        <div className="hz-control-row hz-control-head" aria-hidden="true">
          <dt />
          <dd>{strings.colKeyboard}</dd>
          <dd>{strings.colController}</dd>
        </div>
        {controlBindings(locale).map((binding) => (
          <div className="hz-control-row" key={binding.id} data-testid={`control-${binding.id}`}>
            <dt>{binding.action}</dt>
            <dd data-testid={`control-${binding.id}-keys`}>
              {binding.keys.map((part, at) =>
                "text" in part ? (
                  <span key={at} className="hz-control-word">
                    {part.text}
                  </span>
                ) : (
                  <InputPrompt
                    key={at}
                    action={part.action}
                    method="keyboard-mouse"
                    {...(part.index === undefined ? {} : { index: part.index })}
                    {...(part.slot === undefined ? {} : { slot: part.slot })}
                  />
                ),
              )}
            </dd>
            <dd data-testid={`control-${binding.id}-pad`}>
              {"actions" in binding.pad
                ? binding.pad.actions.map((action) => (
                    <InputPrompt key={action} action={action} method="gamepad" />
                  ))
                : binding.pad.text}
            </dd>
          </div>
        ))}
      </dl>
      <p className="hz-help" data-testid="controls-esc-fact">
        {strings.escFact}
      </p>
    </section>
  );
}
