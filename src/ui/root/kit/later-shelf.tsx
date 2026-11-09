/**
 * `ui/root/kit/later-shelf` — the Later shelf (UI v2 C16), the one home on a screen for the
 * `08` §2.4 surfaces whose service is not in this phase. Each entry is a `<button disabled>`
 * with no handler of any kind and its exact label as visible text. A screen places the shelf
 * last, so it is last in focus order. When a service ships, its entry leaves the shelf in the
 * same change that binds the control.
 */

import { DEFAULT_LOCALE, resolveStrings, type Locale } from "./i18n";
import { KIT_CATALOG } from "./kit-strings";

export interface LaterItem {
  /** The exact `08` §2.4 label, e.g. "Sign in — not in this phase". */
  readonly label: string;
  readonly testId?: string;
}

export interface LaterShelfProps {
  readonly items: readonly LaterItem[];
  readonly locale?: Locale;
  readonly testId?: string;
}

export function LaterShelf({ items, locale = DEFAULT_LOCALE, testId }: LaterShelfProps) {
  const strings = resolveStrings(KIT_CATALOG, locale);
  const titleId = `${testId ?? "hz-later"}-title`;
  return (
    <section className="hz-later" aria-labelledby={titleId} data-testid={testId}>
      <h3 id={titleId} className="hz-later-title">
        {strings.laterTitle}
      </h3>
      <ul className="hz-later-list">
        {items.map((item) => (
          <li key={item.label}>
            <button type="button" className="hz-later-item" disabled data-testid={item.testId}>
              {item.label}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
