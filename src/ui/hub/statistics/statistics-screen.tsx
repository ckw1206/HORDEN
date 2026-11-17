/**
 * `ui/hub/statistics/statistics-screen` — the `Statistics` screen (N6, `08` §4.4), the
 * Statistics tab of UI v2 §5.3: a 3×3 grid of C12 stat cells holding exactly the nine
 * persisted counters. It has no clear or reset control: nothing in the rulebook grants one
 * (`08` §4.4).
 */

import type { StatisticsReadModel } from "@/core/contracts";
import { DEFAULT_LOCALE, Glyph, type Locale } from "../../root/kit";
import { statisticsStrings } from "./statistics-strings";
import { buildStatisticsRows } from "./statistics-view";

export interface StatisticsScreenProps {
  readonly statistics: StatisticsReadModel;
  readonly locale?: Locale;
  /** The tab has no history (UI v2 §5.3); a Back control renders only when a host asks. */
  readonly onBack?: () => void;
}

export function StatisticsScreen({
  statistics,
  locale = DEFAULT_LOCALE,
  onBack,
}: StatisticsScreenProps) {
  const strings = statisticsStrings(locale);
  const rows = buildStatisticsRows(statistics, locale);
  return (
    <main
      className="hz-screen hz-v2 hz-stats-tab"
      lang={locale}
      data-testid="statistics-screen"
      aria-labelledby="hz-stats-title"
    >
      <section className="hz-window hz-stats-window">
        <header className="hz-window-bar">
          <Glyph name="chart" size={16} />
          <h1 id="hz-stats-title" className="hz-window-title" tabIndex={-1}>
            {strings.heading}
          </h1>
          <span className="hz-window-caption" data-testid="statistics-caption">
            {strings.caption}
          </span>
        </header>
        <dl className="hz-window-body hz-stat-grid" data-testid="statistics-rows">
          {rows.map((row) => (
            <div key={row.key} className="hz-stat-cell" data-testid={`statistics-row-${row.key}`}>
              <span className="hz-stat-tile" data-glyph={row.glyph} aria-hidden="true">
                <Glyph name={row.glyph} size={24} />
              </span>
              <dt className="hz-stat-label">{row.label}</dt>
              <dd className="hz-stat-value" data-testid={`statistics-value-${row.key}`}>
                {row.value}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      {onBack === undefined ? null : (
        <div className="hz-row">
          <button
            type="button"
            className="hz-btn"
            data-variant="secondary"
            data-autofocus="true"
            data-testid="statistics-back"
            onClick={onBack}
          >
            {strings.back}
          </button>
        </div>
      )}
    </main>
  );
}
