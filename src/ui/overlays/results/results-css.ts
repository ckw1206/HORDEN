/**
 * `ui/overlays/results/results-css` — the results screen's rules, read from the `--hz-*`
 * properties of `ui/root/ui-tokens`; no colour literal. An abandoned run draws on the warm
 * token and a defeat on the pink one, so the two are told apart by more than the headline.
 */

export const RESULTS_CSS = `
.hz-results .hz-panel[data-outcome="abandoned"]{background:var(--hz-warm)}
.hz-results .hz-panel[data-outcome="failure"]{border-color:var(--hz-hp)}
.hz-results .hz-panel[data-outcome="victory"]{border-color:var(--hz-gold)}
.hz-results-heading{margin:16px 0 0;font-size:1.05em;font-weight:800;letter-spacing:.04em;color:var(--hz-ink-soft)}
.hz-results-total{margin-top:8px;font-size:1.15em}
.hz-results-cards{display:flex;flex-wrap:wrap;gap:10px;margin:8px 0 0;padding:0;list-style:none}
.hz-results-card{display:flex;flex-direction:column;gap:2px;padding:10px 14px;background:var(--hz-gold-pale);border:3px solid var(--hz-edge);border-radius:16px}
.hz-results-notes{margin-top:12px}
.hz-results-chip{display:inline-block;margin:12px 0 0;padding:4px 12px;background:var(--hz-hover);border:2px solid var(--hz-edge);border-radius:999px;font-weight:800}
@media (prefers-reduced-motion:no-preference){.hz-results .hz-panel{animation:hz-results-in .25s ease-out}}
@keyframes hz-results-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
`;
