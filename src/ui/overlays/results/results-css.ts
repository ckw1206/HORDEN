/**
 * `ui/overlays/results/results-css` — the results screen (UI v2 §5.7), read from the `--hz-*`
 * properties of `ui/root/ui-tokens`; no colour literal. An abandoned run draws its headline
 * on the warm token and a defeat on the pink one, so the outcomes differ by more than the
 * word.
 */

export const RESULTS_CSS = `
.hz-results.hz-v2{position:fixed;inset:0;display:grid;grid-template-columns:1fr auto;grid-template-rows:auto 1fr auto;gap:var(--hz-space-4);padding:2.6cqw 4cqw;background:var(--hz-scrim);color:var(--hz-ink);container-type:inline-size;overflow:auto}
.hz-results-head{color:var(--hz-cream)}
.hz-results-headline{margin:0;font-family:var(--hz-font-ui);font-size:var(--hz-fs-56);line-height:1;}
.hz-results[data-outcome="failure"] .hz-results-headline{color:var(--hz-hp)}
.hz-results[data-outcome="abandoned"] .hz-results-headline{color:var(--hz-warm)}
.hz-results[data-outcome="victory"] .hz-results-headline{color:var(--hz-gold)}
.hz-results-subline{margin:var(--hz-space-1) 0 0;font-family:var(--hz-font-ui);font-size:var(--hz-fs-16)}
.hz-results-rail{display:flex;gap:var(--hz-space-2);margin:0;padding:0;list-style:none;align-self:start;color:var(--hz-cream);font-family:var(--hz-font-ui);font-size:var(--hz-fs-11);}
.hz-results-rail li{opacity:.6}
.hz-results-rail li[data-state="current"],.hz-results-rail li[data-state="done"]{opacity:1}
.hz-results-rail li[data-state="current"] .hz-results-rail li[data-state="done"] .hz-results-rail-n{background:var(--hz-go);border-color:var(--hz-ink);color:var(--hz-ink)}
.hz-results-rail-n{background:var(--hz-gold);color:var(--hz-ink)}
.hz-results-rail li[data-state="done"] .hz-results-rail-n{background:var(--hz-go);border-color:var(--hz-ink);color:var(--hz-ink)}
.hz-results-rail-n{display:inline-block;min-width:18px;padding:1px 4px;text-align:center;border:2px solid var(--hz-cream)}
.hz-results-windows{grid-column:1 / -1;display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:2cqw;align-items:stretch}
.hz-results-windows>.hz-window{min-height:420px}
.hz-results-windows>.hz-window>.hz-window-body{flex:1}
.hz-results-windows .hz-ledger-total{margin-top:auto}
@container (max-width:760px){.hz-results-windows{grid-auto-flow:row;grid-auto-columns:1fr}}
.hz-results-cells{display:grid;grid-template-columns:repeat(2,1fr);gap:var(--hz-space-2);margin:0}
.hz-results .hz-stat{display:flex;flex-direction:column;justify-content:flex-start;gap:var(--hz-space-1);border:0;margin:0;padding:var(--hz-space-2);background:var(--hz-sand);box-shadow:var(--hz-well-inset)}
.hz-results .hz-stat dt,.hz-results-sub{margin:0;font-family:var(--hz-font-ui);font-size:var(--hz-fs-11);}
.hz-results .hz-stat dd{margin:0;font-family:var(--hz-font-ui);font-size:var(--hz-fs-20);font-variant-numeric:tabular-nums}
.hz-ledger{margin:0}
.hz-ledger-row{display:flex;justify-content:space-between;gap:var(--hz-space-2);padding:var(--hz-space-1) 0;border-bottom:2px dotted var(--hz-ink)}
.hz-ledger-row dt{font-size:var(--hz-fs-14)}
.hz-ledger-row dd{margin:0;font-family:var(--hz-font-ui);font-variant-numeric:tabular-nums}
.hz-ledger-zero{opacity:.6}
.hz-ledger-total{border-bottom:0;border-top:3px solid var(--hz-ink);font-weight:800}
.hz-results-details summary{cursor:pointer;min-height:44px;display:flex;align-items:center;font-family:var(--hz-font-ui);text-decoration:underline}
.hz-results-loot-items,.hz-results-loot-notes{display:flex;flex-direction:column;gap:var(--hz-space-1);margin:0;padding:0;list-style:none}
.hz-results-loot-item{display:flex;align-items:center;gap:var(--hz-space-2);padding:2px var(--hz-space-2);border-left:10px solid var(--hz-ink)}
.hz-results-loot-item[data-rarity="common"]{border-left-color:var(--hz-rarity-common)}
.hz-results-loot-item[data-rarity="rare"]{border-left-color:var(--hz-rarity-rare)}
.hz-results-loot-item[data-rarity="epic"]{border-left-color:var(--hz-rarity-epic)}
.hz-results-loot-item[data-rarity="ultimate"]{border-left-color:var(--hz-rarity-ultimate)}
.hz-results-window .hz-coin,.hz-results .hz-coin{display:inline-block;width:12px;height:12px;border-radius:50%;background:var(--hz-coin);border:2px solid var(--hz-ink)}
.hz-results-none{margin:0;font-family:var(--hz-font-ui)}
.hz-results-cards{display:flex;flex-direction:column;gap:var(--hz-space-2);margin:0;padding:0;list-style:none}
.hz-results-card{display:flex;justify-content:space-between;align-items:center;gap:var(--hz-space-2);padding:var(--hz-space-2);background:var(--hz-gold-pale);border:3px solid var(--hz-ink)}
.hz-results-card[data-state="unkept"]{border-style:dashed}
.hz-results-notes .hz-notice[data-tone="neutral"]{border-left:8px solid var(--hz-ink)}
.hz-results-recap{display:grid;gap:var(--hz-space-1);margin:var(--hz-space-1) 0 0;padding:0 var(--hz-space-1) 0 0;list-style:none;max-height:min(46vh,340px);overflow-y:auto}
.hz-results-recap li{display:grid;grid-template-columns:3.2ch auto 1fr auto;align-items:center;gap:var(--hz-space-2);padding:2px var(--hz-space-1);background:var(--hz-sand);box-shadow:var(--hz-well-inset)}
.hz-results-n{font-family:var(--hz-font-ui);font-size:var(--hz-fs-11);font-variant-numeric:tabular-nums;text-align:right;opacity:.7}
.hz-results-pick-name{font-size:var(--hz-fs-14);overflow-wrap:anywhere}
.hz-results-sub-count{font-weight:400;opacity:.7}
.hz-results-mark{display:inline-grid;place-items:center;min-width:32px;height:32px;white-space:nowrap;padding:0 4px;font-family:var(--hz-font-ui);font-size:var(--hz-fs-11);background:var(--hz-cream);border:3px solid var(--hz-ink)}
.hz-visually-hidden{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.hz-results-actions{grid-column:1 / -1;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:var(--hz-space-3)}
.hz-results-notes{display:flex;flex-direction:column;gap:var(--hz-space-1);flex:1 1 320px}
.hz-results-chip{margin:0;padding:var(--hz-space-1) var(--hz-space-3);font-family:var(--hz-font-ui);font-size:var(--hz-fs-13);color:var(--hz-cream);background:var(--hz-ink)}
.hz-results-buttons{display:flex;flex-wrap:wrap;gap:var(--hz-space-2);margin-left:auto}
@media (prefers-reduced-motion:no-preference){.hz-results .hz-window{animation:hz-results-in 160ms steps(4) both}}
@keyframes hz-results-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
`;
