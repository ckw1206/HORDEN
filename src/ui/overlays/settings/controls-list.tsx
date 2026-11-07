/**
 * `ui/overlays/settings/controls-list` — the read-only Controls panel (`08` §11.1, §10.4).
 * It lists the fixed bindings and states the browser-owned `Esc` fact. It has no control.
 */

import { CONTROL_BINDINGS, CONTROLS_STRINGS } from "./controls-data";

export function ControlsList() {
  return (
    <section
      className="hz-controls"
      aria-labelledby="hz-controls-title"
      data-testid="controls-list"
    >
      <h3 id="hz-controls-title" className="hz-subtitle">
        {CONTROLS_STRINGS.heading}
      </h3>
      <p className="hz-help">{CONTROLS_STRINGS.note}</p>
      <dl className="hz-stats">
        {CONTROL_BINDINGS.map((binding) => (
          <div className="hz-stat" key={binding.id} data-testid={`control-${binding.id}`}>
            <dt>{binding.action}</dt>
            <dd>
              <kbd>{binding.keys}</kbd>
            </dd>
          </div>
        ))}
      </dl>
      <p className="hz-help" data-testid="controls-esc-fact">
        {CONTROLS_STRINGS.escFact}
      </p>
    </section>
  );
}
