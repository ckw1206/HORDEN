/**
 * `ui/hub/statistics/statistics-css` — the Statistics tab's C12 stat cells (UI v2 §4 C12,
 * §5.3), read from the `--hz-*` properties; no colour literal. Numbers are set in the label
 * face with tabular figures.
 */

export const STATISTICS_CSS = `
.hz-v2.hz-stats-tab{align-items:stretch;padding:var(--hz-space-5) max(8cqw,var(--hz-space-4))}
.hz-v2 .hz-stats-window{width:100%;max-width:806px;margin:0 auto}
.hz-v2 .hz-stat-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--hz-space-3);margin:0}
.hz-v2 .hz-stats-window .hz-window-caption{margin-left:auto;font-size:var(--hz-fs-11)}
.hz-v2 .hz-stats-window .hz-window-body{padding:var(--hz-space-4)}
.hz-v2 .hz-stat-cell{display:grid;grid-template-columns:40px minmax(0,1fr);grid-template-areas:"tile label" "tile value";align-items:center;column-gap:14px;row-gap:2px;padding:14px 16px;background:var(--hz-sand);border:3px solid var(--hz-ink);box-shadow:var(--hz-well-inset)}
.hz-v2 .hz-stat-tile{grid-area:tile;display:grid;place-items:center;width:40px;height:40px;box-sizing:border-box;background:var(--hz-cream);border:3px solid var(--hz-ink)}
.hz-v2 .hz-stat-label{grid-area:label;font-family:var(--hz-font-label);font-size:var(--hz-fs-11);text-transform:var(--hz-label-case);letter-spacing:var(--hz-label-tracking);color:var(--hz-ink-soft)}
.hz-v2 .hz-stat-value{grid-area:value;margin:0;font-family:var(--hz-font-label);font-size:26px;font-variant-numeric:tabular-nums}
@media (max-width:720px){.hz-v2 .hz-stat-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
`;
