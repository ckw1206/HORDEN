/**
 * `ui/hub/hub-css` — the screens' rules, read from the `--hz-*` properties of the run UI
 * stylesheet (`ui/root`); no colour literal. The shell appends this to that stylesheet and
 * marks its container `.hz-shell` to take pointer input back from the run layer. The button
 * rules skip `.hz-v2` subtrees, which take the kit's look (`ui/root/kit`).
 */

export const HUB_CSS = `
.hz-shell{pointer-events:auto;overflow:auto;background:var(--hz-hover)}
.hz-screen{display:flex;flex-direction:column;align-items:center;gap:16px;min-height:100%;padding:32px 20px}
.hz-wordmark{margin:0;font-size:3rem;letter-spacing:.2em;color:var(--hz-ink)}
.hz-title{margin:0;font-size:1.8rem}
.hz-subtitle{margin:0;font-size:1.25rem}
.hz-stack{display:flex;flex-direction:column;gap:12px;width:min(420px,100%)}
.hz-row{display:flex;flex-wrap:wrap;align-items:center;gap:12px}
.hz-panel{padding:16px 20px;background:var(--hz-panel);border:3px solid var(--hz-edge);border-radius:16px;width:min(720px,100%)}
.hz-shell .hz-btn:not(.hz-v2 *){font:inherit;font-weight:800;padding:12px 20px;color:var(--hz-ink);background:var(--hz-white);border:3px solid var(--hz-edge);border-radius:14px;cursor:pointer}
.hz-shell .hz-btn[data-variant="primary"]:not(.hz-v2 *){background:var(--hz-gold-pale)}
.hz-shell .hz-btn:hover:not(:disabled):not(.hz-v2 *){background:var(--hz-hover)}
.hz-shell .hz-btn:disabled:not(.hz-v2 *){opacity:.55;cursor:not-allowed}
.hz-shell .hz-btn:focus-visible:not(.hz-v2 *),.hz-roster-card:focus-within,.hz-choice input:focus-visible{outline:3px solid var(--hz-accent);outline-offset:2px}
.hz-chip{margin:0;padding:4px 14px;background:var(--hz-panel);border:3px solid var(--hz-edge);border-radius:16px;font-weight:800}
.hz-help{margin:0;font-size:.85em;color:var(--hz-ink-soft);max-width:42em;text-align:center}
.hz-roster{display:flex;flex-wrap:wrap;justify-content:center;gap:12px}
.hz-roster-card{display:flex;align-items:center;gap:10px;padding:10px 14px;background:var(--hz-panel);border:3px solid var(--hz-edge);border-radius:16px;cursor:pointer}
.hz-roster-card[data-highlighted="true"]{background:var(--hz-gold-pale)}
.hz-roster-card[data-locked="true"] .hz-chip-art{filter:grayscale(1);opacity:.6}
.hz-chip-art{display:inline-flex;align-items:center;justify-content:center;width:48px;height:48px;font-weight:800;font-size:1.4rem;color:var(--hz-cream);background:var(--hz-accent);border:3px solid var(--hz-edge);border-radius:50%}
.hz-detail{display:flex;flex-direction:column;gap:10px}
.hz-detail-row{display:flex;flex-wrap:wrap;gap:6px 14px}
.hz-detail-label{font-weight:800;min-width:9em}
.hz-banner{margin:0;padding:6px 12px;font-weight:800;background:var(--hz-gold-pale);border:3px solid var(--hz-edge);border-radius:12px}
.hz-regions{margin:0;padding-left:1.4em}
.hz-visually-hidden{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}
.hz-v2.hz-hub{display:flex;flex-direction:column;min-height:100%;background:var(--hz-ground);color:var(--hz-ink)}
.hz-v2 .hz-topbar{display:flex;align-items:center;gap:var(--hz-space-2);padding:var(--hz-space-2) var(--hz-space-4);background:var(--hz-cream);border-bottom:3px solid var(--hz-ink)}
.hz-v2 .hz-topbar-mark{font-family:var(--hz-font-label);font-size:18px;font-weight:700;letter-spacing:.08em;flex:none}
.hz-v2 .hz-topbar>.hz-key{flex:none}
.hz-v2 .hz-tabs{display:flex;flex-wrap:nowrap;gap:var(--hz-space-1);flex:1;min-width:0;overflow-x:auto;scrollbar-width:none}
.hz-v2 .hz-tabs::-webkit-scrollbar{display:none}
.hz-v2 .hz-tab-btn{flex:none;white-space:nowrap;min-height:44px;padding:8px 9px;font-family:var(--hz-font-label);font-size:var(--hz-fs-11);text-transform:var(--hz-label-case);letter-spacing:var(--hz-label-tracking);color:var(--hz-ink);background:transparent;border:0 solid var(--hz-ink);border-width:0 3px;border-color:transparent;cursor:pointer}
.hz-v2 .hz-tab-btn:hover{background:var(--hz-sand)}
.hz-v2 .hz-tab-btn[aria-current="page"]{background:var(--hz-gold);border-color:var(--hz-ink)}
.hz-v2 .hz-tab-btn:focus-visible,.hz-v2 .hz-roster-card:focus-within,.hz-v2 .hz-seg-option:focus-within{outline:3px solid var(--hz-go);outline-offset:2px}
.hz-v2 .hz-topbar .hz-chip{flex:none;margin:0;padding:0 8px 0 0;display:inline-flex;align-items:center;gap:6px;white-space:nowrap;font-family:var(--hz-font-label);font-size:var(--hz-fs-13);background:var(--hz-sand);border:3px solid var(--hz-ink);border-radius:0;font-variant-numeric:tabular-nums}
.hz-v2 .hz-chip-tile{display:inline-flex;align-items:center;justify-content:center;align-self:stretch;width:26px;border-right:3px solid var(--hz-ink)}
.hz-v2 .hz-chip-tile[data-kind="essence"]{background:var(--hz-essence)}
.hz-v2 .hz-chip-tile[data-kind="gold"]{background:var(--hz-coin)}
.hz-v2 .hz-tab{flex:1;display:flex;flex-direction:column;gap:var(--hz-space-4);padding:var(--hz-space-5) var(--hz-safe)}
.hz-v2 .hz-panel{background:var(--hz-cream);border:3px solid var(--hz-ink);border-radius:0;box-shadow:var(--hz-shadow);padding:var(--hz-space-4)}
.hz-v2 .hz-subtitle{margin:0;font-family:var(--hz-font-label);font-size:var(--hz-fs-20);text-transform:var(--hz-label-case);letter-spacing:var(--hz-label-tracking)}
.hz-v2 .hz-help{margin:0;font-size:var(--hz-fs-13);color:var(--hz-ink-soft);text-align:left}
.hz-v2.hz-hub .hz-camp{display:grid;grid-template-columns:minmax(0,40fr) minmax(0,48fr);grid-template-areas:"roster detail" "launch launch";align-content:start;gap:var(--hz-space-4)}
.hz-v2 .hz-camp-roster{grid-area:roster;display:flex;flex-direction:column;gap:var(--hz-space-3)}
.hz-v2 .hz-camp .hz-detail{grid-area:detail;width:auto}
.hz-v2 .hz-portrait{display:flex;align-items:center;justify-content:center;min-height:200px;background:var(--hz-sand);border:3px dashed var(--hz-ink)}
.hz-v2 .hz-portrait .hz-silhouette{width:160px;height:160px}
.hz-v2 .hz-portrait-stack{position:relative;display:flex;align-items:center;justify-content:center;width:100%;min-height:240px}
.hz-v2 .hz-portrait-model{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none}
.hz-v2 .hz-portrait-locked{filter:grayscale(.85) brightness(.85)}
.hz-v2 .hz-silhouette.hz-has-icon{position:relative;background:none;border:0;overflow:visible}
.hz-v2 .hz-silhouette.hz-has-icon>span{display:none}
.hz-v2 .hz-silhouette.hz-has-icon>.hz-class-icon{display:block;width:100%;height:100%;object-fit:contain}
.hz-v2 .hz-roster{display:flex;flex-wrap:wrap;gap:var(--hz-space-2);justify-content:flex-start}
.hz-v2 .hz-roster-card{display:flex;align-items:center;gap:var(--hz-space-2);min-height:44px;padding:6px 10px;background:var(--hz-cream);border:3px solid var(--hz-ink);border-radius:0;cursor:pointer;font-family:var(--hz-font-label);font-size:var(--hz-fs-13);text-transform:var(--hz-label-case)}
.hz-v2 .hz-roster-card[data-selected="true"]{background:var(--hz-gold);box-shadow:0 0 0 3px var(--hz-cream),0 0 0 6px var(--hz-ink)}
.hz-v2 .hz-roster-card .hz-silhouette{width:40px;height:40px}
.hz-v2 .hz-detail{display:flex;flex-direction:column;gap:var(--hz-space-3)}
.hz-v2 .hz-detail-class{margin:0;font-size:var(--hz-fs-16)}
.hz-v2 .hz-detail-description{margin:0;font-family:var(--hz-font-flavour);font-style:italic;font-size:var(--hz-fs-16)}
.hz-v2 .hz-detail-row{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:var(--hz-fs-14)}
.hz-v2 .hz-detail-label{min-width:9em;font-family:var(--hz-font-label);font-size:var(--hz-fs-11);text-transform:var(--hz-label-case);letter-spacing:var(--hz-label-tracking)}
.hz-v2 .hz-launch{grid-area:launch;display:flex;flex-direction:column;gap:var(--hz-space-3);padding:var(--hz-space-3) var(--hz-space-4);background:var(--hz-cream);border:3px solid var(--hz-ink);box-shadow:var(--hz-shadow)}
.hz-v2 .hz-launch-row{display:flex;flex-wrap:wrap;align-items:flex-end;gap:var(--hz-space-4)}
.hz-v2 .hz-launch-challenge{display:flex;flex-direction:column;align-items:flex-start;gap:var(--hz-space-2);padding-top:var(--hz-space-3);border-top:2px dashed var(--hz-ink)}
.hz-v2 .hz-chips{display:flex;flex-wrap:wrap;gap:var(--hz-space-2);margin:0;padding:0;border:0}
.hz-v2 .hz-chip-opt{display:inline-flex;align-items:center;min-height:44px;padding:8px 12px;font-family:var(--hz-font-label);font-size:var(--hz-fs-13);text-transform:var(--hz-label-case);background:var(--hz-cream);border:3px solid var(--hz-ink);cursor:pointer}
.hz-v2 .hz-chip-opt:focus-within{outline:3px solid var(--hz-go);outline-offset:2px}
.hz-v2 .hz-chip-opt[data-checked="true"]{color:var(--hz-cream);background:var(--hz-ink)}
.hz-v2 .hz-challenge-description{margin:0;font-family:var(--hz-font-flavour);font-style:italic;font-size:var(--hz-fs-16)}
.hz-v2 .hz-seg{margin:0;padding:0}
.hz-v2 .hz-seg-legend{padding:0 0 4px;font-family:var(--hz-font-label);font-size:var(--hz-fs-11);text-transform:var(--hz-label-case);letter-spacing:var(--hz-label-tracking)}
.hz-v2 .hz-seg-option{display:inline-flex;align-items:center;min-height:44px;padding:8px 14px;font-family:var(--hz-font-label);font-size:var(--hz-fs-13);text-transform:var(--hz-label-case);border-right:2px solid var(--hz-ink);cursor:pointer}
.hz-v2 .hz-seg-option:last-of-type{border-right:0}
.hz-v2 .hz-seg-option[data-checked="true"]{color:var(--hz-cream);background:var(--hz-ink)}
.hz-v2 .hz-route{flex:1;min-width:16em}
.hz-v2 .hz-route-caption{margin:0 0 4px;font-family:var(--hz-font-label);font-size:var(--hz-fs-11);text-transform:var(--hz-label-case);letter-spacing:var(--hz-label-tracking)}
.hz-v2 .hz-regions{display:flex;flex-wrap:wrap;gap:4px 8px;margin:0;padding:0;list-style:none;font-size:var(--hz-fs-14)}
.hz-v2 .hz-regions li+li::before{content:"→ "}
.hz-v2 .hz-launch .hz-btn[data-variant="primary"]{margin-left:auto}
.hz-v2.hz-hub .hz-collection{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:var(--hz-space-4);align-items:start}
.hz-v2 .hz-collection .hz-later{grid-column:1/-1}
.hz-v2 .hz-collection-grid{display:flex;flex-direction:column;gap:var(--hz-space-2)}
.hz-v2 .hz-collection-grid .hz-roster{display:grid;grid-template-columns:repeat(3,minmax(0,1fr))}
.hz-v2 .hz-collection-grid .hz-roster-card{flex-direction:column;padding:var(--hz-space-3)}
.hz-v2 .hz-collection-grid .hz-silhouette{width:72px;height:72px}
@media (max-width:900px){.hz-v2.hz-hub .hz-camp,.hz-v2.hz-hub .hz-collection{grid-template-columns:1fr;grid-template-areas:"roster" "detail" "launch"}}
`;
