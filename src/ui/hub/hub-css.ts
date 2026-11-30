/**
 * `ui/hub/hub-css` — the screens' rules, read from the `--hz-*` properties of the run UI
 * stylesheet (`ui/root`); no colour literal. The shell appends this to that stylesheet and
 * marks its container `.hz-shell` to take pointer input back from the run layer. The button
 * rules skip `.hz-v2` subtrees, which take the kit's look (`ui/root/kit`).
 */

import { HUB_TOPBAR_HEIGHT_PX } from "../root";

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
.hz-v2.hz-hub:has(.hz-camp){background:linear-gradient(var(--hz-meadow),var(--hz-meadow)) left bottom/100% 220px no-repeat,var(--hz-ground)}
.hz-v2.hz-hub:has(.hz-collection){background:linear-gradient(var(--hz-meadow),var(--hz-meadow)) left bottom/100% 200px no-repeat,var(--hz-ground)}
.hz-v2 .hz-topbar{display:flex;align-items:center;gap:10px;height:${HUB_TOPBAR_HEIGHT_PX}px;box-sizing:border-box;padding:0 0 0 18px;background:var(--hz-cream);border-bottom:3px solid var(--hz-ink)}
.hz-v2 .hz-topbar-mark{font-family:var(--hz-font-label);font-size:18px;font-weight:700;letter-spacing:.08em;flex:none;text-shadow:2px 2px 0 var(--hz-gold)}
.hz-v2 .hz-topbar>.hz-key{flex:none}
.hz-v2 .hz-topbar-spacer{flex:1}
.hz-v2 .hz-tabs{display:flex;flex-wrap:nowrap;flex:0 1 auto;align-self:stretch;align-items:flex-end;min-width:0;overflow-x:auto;scrollbar-width:none}
.hz-v2 .hz-tabs::-webkit-scrollbar{display:none}
.hz-v2 .hz-tab-btn{flex:none;white-space:nowrap;height:47px;box-sizing:border-box;padding:8px 9px;font-family:var(--hz-font-label);font-size:var(--hz-fs-11);text-transform:var(--hz-label-case);letter-spacing:var(--hz-label-tracking);color:var(--hz-ink);background:transparent;border:0 solid var(--hz-ink);cursor:pointer}
.hz-v2 .hz-tab-btn:hover{background:var(--hz-sand)}
.hz-v2 .hz-tab-btn[aria-current="page"]{background:var(--hz-gold);border-color:var(--hz-ink);border-width:0 3px}
.hz-v2 .hz-tab-btn:focus-visible,.hz-v2 .hz-roster-card:focus-within,.hz-v2 .hz-seg-option:focus-within{outline:3px solid var(--hz-go);outline-offset:2px}
.hz-v2 .hz-topbar .hz-chip{flex:none;margin:0;padding:2px 8px 2px 4px;display:inline-flex;align-items:center;gap:6px;white-space:nowrap;font-family:var(--hz-font-label);font-size:var(--hz-fs-13);background:var(--hz-cream);border:2px solid var(--hz-ink);border-radius:0;font-variant-numeric:tabular-nums;letter-spacing:.04em}
.hz-v2 .hz-chip-tile{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;width:20px;height:20px;border:2px solid var(--hz-ink)}
.hz-v2 .hz-chip-tile[data-kind="essence"]{background:var(--hz-essence)}
.hz-v2 .hz-chip-tile[data-kind="gold"]{background:var(--hz-coin)}
.hz-v2 .hz-topbar .hz-locale-btn{height:47px;min-height:0;padding:0 14px;border:0;background:transparent;box-shadow:none}
.hz-v2 .hz-topbar .hz-flag{display:none}
.hz-v2 .hz-tab{flex:1;display:flex;flex-direction:column;gap:var(--hz-space-4);padding:var(--hz-space-5) var(--hz-safe)}
.hz-v2 .hz-panel{background:var(--hz-cream);border:3px solid var(--hz-ink);border-radius:0;box-shadow:var(--hz-shadow);padding:var(--hz-space-4)}
.hz-v2 .hz-subtitle{margin:0;font-family:var(--hz-font-label);font-size:var(--hz-fs-20);text-transform:var(--hz-label-case);letter-spacing:var(--hz-label-tracking)}
.hz-v2 .hz-help{margin:0;font-size:var(--hz-fs-13);color:var(--hz-ink-soft);text-align:left}
.hz-v2 .hz-bar{position:relative;height:12px;overflow:hidden;background:var(--hz-sand);border:2px solid var(--hz-ink);box-shadow:var(--hz-well-inset)}
.hz-v2 .hz-bar>i{position:absolute;top:0;bottom:0;left:0;display:block;background:var(--hz-ink)}
.hz-v2.hz-hub .hz-camp{flex:1;display:grid;grid-template-columns:minmax(0,520fr) minmax(0,624fr);grid-template-rows:auto 1fr;grid-template-areas:"roster detail" "launch launch";column-gap:40px;row-gap:14px;padding:24px 48px 18px}
.hz-v2 .hz-camp-roster{grid-area:roster;display:flex;flex-direction:column;gap:14px}
.hz-v2 .hz-camp .hz-detail{grid-area:detail;width:auto;align-self:start}
.hz-v2 .hz-portrait{display:flex;align-items:center;justify-content:center;height:232px;box-sizing:border-box;overflow:hidden;background:color-mix(in srgb,var(--hz-cream) 60%,transparent);border:3px dashed var(--hz-ink)}
.hz-v2 .hz-portrait .hz-silhouette{width:160px;height:160px}
.hz-v2 .hz-portrait-stack{position:relative;display:flex;align-items:center;justify-content:center;width:100%;height:100%}
.hz-v2 .hz-portrait-model{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none}
.hz-v2 .hz-portrait-locked{filter:grayscale(.85) brightness(.85)}
.hz-v2 .hz-silhouette.hz-has-icon{position:relative;background:none;border:0;overflow:visible}
.hz-v2 .hz-silhouette.hz-has-icon>span{display:none}
.hz-v2 .hz-silhouette.hz-has-icon>.hz-class-icon{display:block;width:100%;height:100%;object-fit:contain}
.hz-v2 .hz-roster{display:flex;flex-wrap:wrap;gap:16px;padding:6px;justify-content:flex-start}
.hz-v2 .hz-roster-card{position:relative;box-sizing:border-box;width:140px;display:flex;flex-direction:column;align-items:center;gap:6px;padding:10px;background:var(--hz-cream);border:3px solid var(--hz-ink);border-radius:0;cursor:pointer;font-family:var(--hz-font-label);font-size:12px;text-transform:var(--hz-label-case);letter-spacing:var(--hz-label-tracking)}
.hz-v2 .hz-roster-card[data-selected="true"]{background:var(--hz-gold);box-shadow:0 0 0 3px var(--hz-go),0 0 0 6px var(--hz-ink)}
.hz-v2 .hz-roster-card .hz-silhouette{width:56px;height:56px}
.hz-v2 .hz-roster-card .hz-tag{font-size:10px}
.hz-v2 .hz-roster-lock{position:absolute;right:6px;top:6px;display:flex}
.hz-v2 .hz-camp-roster{position:relative}
.hz-v2 .hz-roster-hint{position:absolute;left:12px;top:196px;display:flex;align-items:center;gap:6px;padding:2px 6px;background:var(--hz-panel)}
.hz-v2 .hz-detail{width:auto}
.hz-v2 .hz-detail-name{margin:0;font-family:var(--hz-font-label);font-size:var(--hz-fs-16);text-transform:var(--hz-label-case);letter-spacing:var(--hz-label-tracking)}
.hz-v2 .hz-detail .hz-window-body{padding:14px 16px;gap:12px}
.hz-v2 .hz-detail .hz-tag[data-state="unlocked"],.hz-v2 .hz-collection-chip .hz-tag[data-state="unlocked"]{background:var(--hz-go)}
.hz-v2 .hz-detail-readonly{margin-left:auto;font-size:var(--hz-fs-11)}
.hz-v2 .hz-detail-class{margin:0;font-size:var(--hz-fs-14)}
.hz-v2 .hz-detail-description{margin:0;font-family:var(--hz-font-flavour);font-style:italic;font-size:15px;color:var(--hz-ink-soft)}
.hz-v2 .hz-detail-label{font-family:var(--hz-font-label);font-size:var(--hz-fs-11);text-transform:var(--hz-label-case);letter-spacing:var(--hz-label-tracking);color:var(--hz-ink-soft)}
.hz-v2 .hz-stats{display:flex;flex-direction:column;gap:12px}
.hz-v2 .hz-detail-stat{display:grid;grid-template-columns:120px 1fr 56px;gap:8px;align-items:center}
.hz-v2 .hz-detail-stat-value{font-family:var(--hz-font-label);font-size:var(--hz-fs-13);font-variant-numeric:tabular-nums;letter-spacing:.04em}
.hz-v2 .hz-ability-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:4px}
.hz-v2 .hz-ability-tile{display:flex;align-items:center;gap:10px;min-width:0}
.hz-v2 .hz-slot{flex:none;display:flex;align-items:center;justify-content:center;box-sizing:border-box;width:52px;height:52px;color:var(--hz-ink);background:var(--hz-sand);border:3px solid var(--hz-ink);box-shadow:var(--hz-well-inset)}
.hz-v2 .hz-slot[data-featured="true"]{background:var(--hz-gold);box-shadow:0 0 0 3px var(--hz-gold),0 0 0 6px var(--hz-ink)}
.hz-v2 .hz-dash-mark{width:14px;height:14px;box-sizing:border-box;background:var(--hz-go);border:2px solid var(--hz-ink);transform:rotate(45deg)}
.hz-v2 .hz-ability-text{display:flex;flex-direction:column;min-width:0}
.hz-v2 .hz-ability-name{font-size:var(--hz-fs-16);font-weight:600}
.hz-v2 .hz-ability-sub{font-size:var(--hz-fs-13);color:var(--hz-ink-soft)}
.hz-v2 .hz-detail-passive{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:var(--hz-fs-14)}
.hz-v2 .hz-launch{grid-area:launch;align-self:end;display:flex;flex-direction:column;gap:10px;padding:12px 16px;background:var(--hz-panel);border:3px solid var(--hz-ink);box-shadow:var(--hz-shadow)}
.hz-v2 .hz-launch-row{display:flex;flex-wrap:nowrap;align-items:flex-end;gap:20px}
.hz-v2 .hz-launch-challenge{display:flex;flex-direction:column;align-items:flex-start;gap:6px;padding-top:8px;border-top:2px dashed color-mix(in srgb,var(--hz-ink) 35%,transparent)}
.hz-v2 .hz-chips{margin:0;padding:0;border:0;min-width:0}
.hz-v2 .hz-chips-track{display:flex;flex-wrap:wrap;gap:6px}
.hz-v2 .hz-chip-opt{display:inline-flex;align-items:center;box-sizing:border-box;height:32px;padding:0 10px;font-family:var(--hz-font-label);font-size:var(--hz-fs-11);text-transform:var(--hz-label-case);letter-spacing:var(--hz-label-tracking);background:var(--hz-cream);border:2px solid var(--hz-ink);cursor:pointer}
.hz-v2 .hz-chip-opt:focus-within{outline:3px solid var(--hz-go);outline-offset:2px}
.hz-v2 .hz-chip-opt[data-checked="true"]{color:var(--hz-cream);background:var(--hz-ink)}
.hz-v2 .hz-challenge-description{margin:0;font-family:var(--hz-font-flavour);font-style:italic;font-size:var(--hz-fs-14);color:var(--hz-ink-soft)}
.hz-v2 .hz-seg{margin:0;padding:0;border:0;min-width:0}
.hz-v2 .hz-seg-legend{padding:0 0 4px;font-family:var(--hz-font-label);font-size:var(--hz-fs-11);text-transform:var(--hz-label-case);letter-spacing:var(--hz-label-tracking);color:var(--hz-ink-soft)}
.hz-v2 .hz-chips .hz-seg-legend{padding:0 0 6px}
.hz-v2 .hz-seg-track{display:flex;background:var(--hz-cream);border:3px solid var(--hz-ink)}
.hz-v2 .hz-seg-option{display:inline-flex;align-items:center;box-sizing:border-box;height:36px;padding:0 10px;font-family:var(--hz-font-label);font-size:var(--hz-fs-11);text-transform:var(--hz-label-case);letter-spacing:var(--hz-label-tracking);border-left:2px solid var(--hz-ink);cursor:pointer}
.hz-v2 .hz-seg-option:first-child{border-left:0}
.hz-v2 .hz-seg-option[data-checked="true"]{color:var(--hz-cream);background:var(--hz-ink)}
.hz-v2 .hz-route{flex:1;min-width:0}
.hz-v2 .hz-route-caption{margin:0 0 4px;font-family:var(--hz-font-label);font-size:var(--hz-fs-11);text-transform:var(--hz-label-case);letter-spacing:var(--hz-label-tracking);color:var(--hz-ink-soft)}
.hz-v2 .hz-regions{display:flex;flex-wrap:wrap;gap:4px 8px;margin:0;padding:0;list-style:none;font-size:var(--hz-fs-14)}
.hz-v2 .hz-regions li+li::before{content:"→ "}
.hz-v2 .hz-launch .hz-btn[data-variant="primary"]{flex:none;margin-left:auto;width:220px;min-height:52px;font-size:15px}
.hz-v2.hz-hub .hz-collection{flex:1;display:grid;grid-template-columns:minmax(0,560fr) minmax(0,584fr);gap:40px;align-items:start;padding:30px 48px}
.hz-v2 .hz-collection-grid{display:flex;flex-direction:column}
.hz-v2 .hz-collection-grid .hz-window-bar{gap:8px}
.hz-v2 .hz-collection-progress{display:flex;align-items:center;gap:12px}
.hz-v2 .hz-collection-progress .hz-bar{flex:1;height:14px}
.hz-v2 .hz-collection-fill{background:var(--hz-go)}
.hz-v2 .hz-collection-count{font-family:var(--hz-font-label);font-size:var(--hz-fs-13);font-variant-numeric:tabular-nums;letter-spacing:.04em}
.hz-v2 .hz-collection-grid .hz-roster{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;padding:6px}
.hz-v2 .hz-collection-grid .hz-roster-card{width:auto;padding:16px 12px;gap:8px;font-size:var(--hz-fs-13)}
.hz-v2 .hz-collection-grid .hz-roster-card .hz-tag{font-size:var(--hz-fs-11)}
.hz-v2 .hz-collection-grid .hz-silhouette{width:96px;height:96px}
.hz-v2 .hz-collection-chip .hz-tag[data-state="unlocked"]::after{content:"✓"}
.hz-v2 .hz-collection-req{font-family:var(--hz-font-body);font-size:var(--hz-fs-13);text-transform:none;letter-spacing:0;color:var(--hz-ink-soft);text-align:center}
@media (max-width:900px){.hz-v2.hz-hub .hz-camp,.hz-v2.hz-hub .hz-collection{grid-template-columns:1fr;grid-template-areas:"roster" "detail" "launch";padding:var(--hz-space-4)}}
@media (max-width:480px){.hz-v2 .hz-topbar{gap:4px;padding-left:10px}}
`;
