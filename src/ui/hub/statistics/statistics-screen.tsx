/**
 * `ui/hub/statistics/statistics-screen` — the `Statistics` screen (N6, `08` §4.4). It draws the
 * nine persisted counters and a Back control. It has no clear or reset control: nothing in the
 * rulebook grants one (`08` §4.4).
 */

import type { StatisticsReadModel } from "@/core/contracts";
import { HUB_STRINGS } from "../hub-strings";
import { buildStatisticsRows } from "./statistics-view";

export interface StatisticsScreenProps {
  readonly statistics: StatisticsReadModel;
  readonly onBack: () => void;
}

export function StatisticsScreen({ statistics, onBack }: StatisticsScreenProps) {
  const rows = buildStatisticsRows(statistics);
  return (
    <main className="hz-screen" data-testid="statistics-screen" aria-labelledby="hz-stats-title">
      <h1 id="hz-stats-title" className="hz-wordmark" tabIndex={-1}>
        Statistics
      </h1>
      <section className="hz-panel">
        <dl data-testid="statistics-rows" style={{ margin: 0 }}>
          {rows.map((row) => (
            <div
              key={row.key}
              data-testid={`statistics-row-${row.key}`}
              style={{ display: "flex", justifyContent: "space-between", gap: 12 }}
            >
              <dt>{row.label}</dt>
              <dd
                data-testid={`statistics-value-${row.key}`}
                style={{ margin: 0, fontWeight: 800 }}
              >
                {row.value}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <div className="hz-row">
        <button
          type="button"
          className="hz-btn"
          data-variant="secondary"
          data-autofocus="true"
          data-testid="statistics-back"
          onClick={onBack}
        >
          {HUB_STRINGS.back}
        </button>
      </div>
    </main>
  );
}
