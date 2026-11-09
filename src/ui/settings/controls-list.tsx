/**
 * `ui/settings/controls-list` — the read-only Controls panel (`08` §11.1, §10.4). It lists
 * the fixed bindings as C4 keycaps and states the browser-owned `Esc` fact. It has no control.
 */

import { DEFAULT_LOCALE, type Locale } from "../root/kit";
import { controlBindings, controlsStrings } from "./controls-data";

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
      <dl className="hz-controls-list">
        {controlBindings(locale).map((binding) => (
          <div className="hz-control-row" key={binding.id} data-testid={`control-${binding.id}`}>
            <dt>{binding.action}</dt>
            <dd>
              <kbd className="hz-key">{binding.keys}</kbd>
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
