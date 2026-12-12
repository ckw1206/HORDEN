/**
 * `ui/settings/controls-list` — the Controls panel (`08` §11.1, §10.4). Two columns,
 * keyboard and mouse beside controller, both always shown whatever method is active: a player
 * can read the controller's layout before touching a pad. It states the browser-owned `Esc`
 * fact; the "Change keys" block (D-670) is its only control. Below the status line, a read-only readout of each visible pad
 * (R-33.18) lets a player report what the browser exposes.
 */

import { memo } from "react";
import type { ActionId } from "@/services/input";
import { DEFAULT_LOCALE, fill, InputPrompt, type Locale } from "../root/kit";
import { useInput, usePadInfo, type PadInfo } from "../store";
import { controlBindings, controlsStrings } from "./controls-data";
import { KeyRebinder } from "./key-rebinder";

/**
 * The controller status line: the active pad's name, the secure-page line (browsers expose no pad
 * on an insecure page), the unsupported-layout line, or how to connect one.
 */
const PadLine = memo(function PadLine({ locale }: { readonly locale: Locale }) {
  const strings = controlsStrings(locale);
  const padName = useInput((s) => s.padName);
  const unsupported = useInput((s) => s.padUnsupported);
  const insecure = useInput((s) => s.padInsecure);
  const line =
    padName !== null
      ? fill(strings.padNamed, { name: padName })
      : insecure
        ? strings.padInsecure
        : unsupported
          ? strings.padUnsupported
          : strings.padHint;
  return (
    <p className="hz-help" data-testid="controls-pad-hint">
      {line}
    </p>
  );
});

/** The pressed raw buttons as a list of indices, or the "none" word. */
function pressedText(mask: number, none: string): string {
  const out: number[] = [];
  for (let i = 0; i < 32; i += 1) if ((mask >>> i) & 1) out.push(i);
  return out.length === 0 ? none : out.join(" ");
}

/** R-33.18: the read-only controller readout, one block per visible pad. */
const PadInfoBlock = memo(function PadInfoBlock({ locale }: { readonly locale: Locale }) {
  const strings = controlsStrings(locale);
  const pads = usePadInfo();
  const use: Record<PadInfo["layout"], string> = {
    standard: strings.padInfoStandard,
    xinput: strings.padInfoXInput,
    none: strings.padInfoUnsupported,
  };
  return (
    <div className="hz-pad-info" data-testid="controls-pad-info">
      <h4 className="hz-setting-heading">{strings.padInfoHeading}</h4>
      {pads.length === 0 ? (
        <p className="hz-help" data-testid="controls-pad-info-none">
          {strings.padInfoNone}
        </p>
      ) : (
        pads.map((pad) => (
          <dl
            key={pad.index}
            className="hz-controls-list"
            data-testid={`controls-pad-info-${pad.index}`}
          >
            <div className="hz-control-row">
              <dt>{strings.padInfoId}</dt>
              <dd data-testid={`controls-pad-info-${pad.index}-id`}>{pad.id}</dd>
            </div>
            <div className="hz-control-row">
              <dt>{strings.padInfoMapping}</dt>
              <dd data-testid={`controls-pad-info-${pad.index}-mapping`}>
                {pad.mapping === "" ? strings.padInfoNothing : pad.mapping}
              </dd>
            </div>
            <div className="hz-control-row">
              <dt>{strings.padInfoCounts}</dt>
              <dd data-testid={`controls-pad-info-${pad.index}-counts`}>
                {fill(strings.padInfoCountsValue, {
                  axes: String(pad.axisCount),
                  buttons: String(pad.buttonCount),
                })}
              </dd>
            </div>
            <div className="hz-control-row">
              <dt>{strings.padInfoUse}</dt>
              <dd data-testid={`controls-pad-info-${pad.index}-use`}>{use[pad.layout]}</dd>
            </div>
            <div className="hz-control-row">
              <dt>{strings.padInfoAxes}</dt>
              <dd data-testid={`controls-pad-info-${pad.index}-axes`}>
                {pad.axes.map((v) => v.toFixed(2)).join(" ")}
              </dd>
            </div>
            <div className="hz-control-row">
              <dt>{strings.padInfoPressed}</dt>
              <dd data-testid={`controls-pad-info-${pad.index}-pressed`}>
                {pressedText(pad.pressedMask, strings.padInfoNothing)}
              </dd>
            </div>
          </dl>
        ))
      )}
    </div>
  );
});

/**
 * The Controller cell of a row: a glyph per action drawn from the bindings table. The pad drives
 * every menu, in a run and out of one (D-669), so no row carries a "where" qualifier any more.
 */
const PadCell = memo(function PadCell(props: { readonly actions: readonly ActionId[] }) {
  return (
    <>
      {props.actions.map((action) => (
        <InputPrompt key={action} action={action} method="gamepad" />
      ))}
    </>
  );
});

export function ControlsList({
  locale = DEFAULT_LOCALE,
  keys,
  onKeys,
}: {
  readonly locale?: Locale;
  /** The saved key overrides; with `onKeys` they switch the "Change keys" block on (D-670). */
  readonly keys?: Readonly<Record<string, string>>;
  readonly onKeys?: (overrides: Record<string, string>) => void;
}) {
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
      <PadInfoBlock locale={locale} />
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
              {"actions" in binding.pad ? (
                <PadCell actions={binding.pad.actions} />
              ) : (
                binding.pad.text
              )}
            </dd>
          </div>
        ))}
      </dl>
      {keys !== undefined && onKeys !== undefined ? (
        <KeyRebinder locale={locale} keys={keys} onChange={onKeys} />
      ) : null}
      <p className="hz-help" data-testid="controls-esc-fact">
        {strings.escFact}
      </p>
    </section>
  );
}
