/**
 * `ui/hub/history/history-css` — the History tab's run list (`08` §4.4a), read from the `--hz-*`
 * properties; no colour literal. One sand row per run, like the Statistics cells (UI v2 C12);
 * figures are set with tabular numbers. Each row is a button that opens the run's results screen
 * over the tab.
 */

export const HISTORY_CSS = `
.hz-v2.hz-history-tab{align-items:stretch;padding:var(--hz-space-5) max(8cqw,var(--hz-space-4))}
.hz-v2 .hz-history-window{width:100%;max-width:806px;margin:0 auto;min-height:0}
.hz-v2 .hz-history-window .hz-window-caption{margin-left:auto;font-size:var(--hz-fs-11)}
.hz-v2 .hz-history-window .hz-window-body{padding:var(--hz-space-4);overflow-y:auto}
.hz-v2 .hz-history-list{display:flex;flex-direction:column;gap:var(--hz-space-2);margin:0;padding:0;list-style:none}
.hz-v2 .hz-history-row{width:100%;box-sizing:border-box;margin:0;cursor:pointer;text-align:left;font:inherit;color:inherit;display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"who stats" "when stats";align-items:center;column-gap:var(--hz-space-4);row-gap:2px;padding:10px 16px;background:var(--hz-sand);border:3px solid var(--hz-ink);box-shadow:var(--hz-well-inset)}
.hz-v2 .hz-history-row:hover{background:var(--hz-hover)}
.hz-v2 .hz-history-row:focus-visible{outline:4px solid var(--hz-accent);outline-offset:2px}
.hz-v2 .hz-history-who{grid-area:who;display:flex;flex-wrap:wrap;align-items:baseline;gap:6px 10px;font-family:var(--hz-font-ui)}
.hz-v2 .hz-history-hero{font-size:var(--hz-fs-16);font-weight:900}
.hz-v2 .hz-history-outcome{font-size:var(--hz-fs-13);font-weight:800;color:var(--hz-ink-soft)}
.hz-v2 .hz-history-outcome[data-outcome="victory"]{color:var(--hz-ink)}
.hz-v2 .hz-history-when{grid-area:when;font-family:var(--hz-font-ui);font-size:var(--hz-fs-11);color:var(--hz-ink-soft)}
.hz-v2 .hz-history-stats{grid-area:stats;display:flex;gap:var(--hz-space-4)}
.hz-v2 .hz-history-stat{display:flex;flex-direction:column;align-items:flex-end;min-width:48px}
.hz-v2 .hz-history-stat-label{font-family:var(--hz-font-ui);font-size:var(--hz-fs-11);color:var(--hz-ink-soft)}
.hz-v2 .hz-history-stat-value{font-family:var(--hz-font-ui);font-size:var(--hz-fs-18);font-variant-numeric:tabular-nums}
.hz-history-detail .hz-overlay{position:fixed;z-index:10}
@media (max-width:720px){.hz-v2 .hz-history-row{grid-template-columns:1fr;grid-template-areas:"who" "when" "stats"}.hz-v2 .hz-history-stat{align-items:flex-start}}
`;
