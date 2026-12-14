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
.hz-v2.hz-hub{zoom:var(--hz-hub-scale,1);display:flex;flex-direction:column;min-height:100%;background:var(--hz-ground);color:var(--hz-ink)}
.hz-v2.hz-hub:has(.hz-camp){background:var(--hz-warm)}
.hz-v2.hz-hub:has(.hz-collection){background:linear-gradient(var(--hz-meadow),var(--hz-meadow)) left bottom/100% 200px no-repeat,var(--hz-ground)}
.hz-v2 .hz-topbar{display:flex;align-items:flex-end;gap:10px;height:${HUB_TOPBAR_HEIGHT_PX}px;box-sizing:border-box;padding:0 var(--hz-space-4);background:var(--hz-cream);border-bottom:var(--hz-line-2) solid var(--hz-ink)}
.hz-v2 .hz-topbar-mark{align-self:center;display:flex;align-items:center;gap:10px;flex:none;margin-right:var(--hz-space-3);font:700 var(--hz-fs-26)/32px var(--hz-font-display);letter-spacing:.32em}
.hz-v2 .hz-topbar-mark i{display:grid;place-items:center;width:24px;height:24px;background:var(--hz-ink);border-radius:var(--hz-radius-xs)}
.hz-v2 .hz-topbar-mark i::after{content:"";width:8px;height:8px;border:2px solid var(--hz-cream);transform:rotate(45deg)}
.hz-v2 .hz-topbar>.hz-key,.hz-v2 .hz-topbar>.hz-glyph{flex:none;align-self:center}
.hz-v2 .hz-topbar-spacer{flex:1}
.hz-v2 .hz-tabs{display:flex;flex-wrap:nowrap;gap:2px;flex:0 1 auto;align-items:flex-end;min-width:0;overflow-x:auto;scrollbar-width:none}
.hz-v2 .hz-tabs::-webkit-scrollbar{display:none}
.hz-v2 .hz-tab-btn{flex:none;white-space:nowrap;min-width:72px;height:44px;box-sizing:border-box;padding:0 14px;font:700 var(--hz-fs-16)/20px var(--hz-font-ui);color:var(--hz-ink);background:transparent;border:var(--hz-line-2) solid transparent;border-bottom:0;border-radius:var(--hz-radius-sm) var(--hz-radius-sm) 0 0;cursor:pointer}
.hz-v2 .hz-tab-btn{position:relative}
.hz-v2 .hz-tab-dot{position:absolute;top:5px;right:5px;width:12px;height:12px;box-sizing:border-box;background:var(--hz-hp);border:2px solid var(--hz-ink);border-radius:50%}
.hz-v2 .hz-tab-btn:hover{background:var(--hz-warm)}
.hz-v2 .hz-tab-btn[aria-current="page"]{background:linear-gradient(var(--hz-gold-light),var(--hz-gold));border-color:var(--hz-ink);box-shadow:inset 0 2px 0 var(--hz-gold-light)}
.hz-v2 .hz-tab-btn:focus-visible,.hz-v2 .hz-roster-card:focus-within,.hz-v2 .hz-seg-option:focus-within,.hz-v2 .hz-round-btn:focus-visible{outline:3px solid var(--hz-focus);outline-offset:2px}
.hz-v2 .hz-tab-btn:focus-visible{outline-offset:-3px}
/* D-669: under the pad, focus is always drawn (a programmatic focus is not always :focus-visible). */
.hz-shell[data-input-method="gamepad"] :is(button,input,select,textarea,a[href],[role="radio"],[role="tab"],[tabindex]):focus:not([data-testid="hub-shell"]){outline:3px solid var(--hz-focus);outline-offset:2px}
.hz-v2 .hz-topbar .hz-chip{flex:none;align-self:center;display:inline-flex;align-items:center;gap:6px;height:32px;margin:0;padding:0 12px 0 4px;white-space:nowrap;font:900 var(--hz-fs-18)/20px var(--hz-font-ui);font-variant-numeric:tabular-nums;letter-spacing:.04em;background:var(--hz-warm);border:var(--hz-line-2) solid var(--hz-ink);border-radius:var(--hz-radius-sm);box-shadow:var(--hz-bevel-raised)}
.hz-v2 .hz-chip-hint{position:relative;cursor:help}
.hz-v2 .hz-chip-hint>.hz-tooltip{display:none;font:700 var(--hz-fs-14)/1.35 var(--hz-font-ui);letter-spacing:normal;white-space:normal;color:var(--hz-ink)}
.hz-v2 .hz-chip-hint:hover>.hz-tooltip,.hz-v2 .hz-chip-hint:focus-visible>.hz-tooltip{display:block}
.hz-v2 .hz-chip-tile{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;width:24px;height:24px;border:var(--hz-line-2) solid var(--hz-ink);border-radius:var(--hz-radius-xs)}
.hz-v2 .hz-chip-tile[data-kind="essence"]{background:var(--hz-essence)}
.hz-v2 .hz-chip-tile[data-kind="gold"]{background:var(--hz-coin);border-radius:var(--hz-radius-round)}
.hz-v2 .hz-topbar .hz-locale{align-self:center}
.hz-v2 .hz-topbar .hz-locale-btn{min-height:44px;white-space:nowrap;padding:0 10px;border:0;background:transparent;box-shadow:none}
.hz-v2 .hz-topbar .hz-flag{display:none}
.hz-v2 .hz-tab{flex:1;display:flex;flex-direction:column;gap:var(--hz-space-4);padding:var(--hz-space-5) var(--hz-safe)}
.hz-v2 .hz-panel{background:var(--hz-cream);border:3px solid var(--hz-ink);border-radius:0;box-shadow:var(--hz-shadow);padding:var(--hz-space-4)}
.hz-v2 .hz-subtitle{margin:0;font-family:var(--hz-font-ui);font-size:var(--hz-fs-20);}
.hz-v2 .hz-help{margin:0;font-size:var(--hz-fs-13);color:var(--hz-ink-soft);text-align:left}
.hz-v2 .hz-bar{position:relative;height:12px;overflow:hidden;background:var(--hz-sand);border:2px solid var(--hz-ink);box-shadow:var(--hz-well-inset)}
.hz-v2 .hz-bar>i{position:absolute;top:0;bottom:0;left:0;display:block;background:var(--hz-ink)}
.hz-v2.hz-hub .hz-camp{flex:1;min-height:0;display:grid;grid-template-columns:340px minmax(0,1fr) 420px;grid-template-rows:minmax(0,1fr) auto;grid-template-areas:"roster stage detail" "launch launch launch";column-gap:var(--hz-space-5);row-gap:var(--hz-space-4);align-items:stretch;padding:var(--hz-space-4) var(--hz-space-5) 20px}
.hz-v2 .hz-camp-panel,.hz-v2 .hz-camp .hz-detail{box-sizing:border-box;background:var(--hz-cream);border:var(--hz-line-2) solid var(--hz-ink);border-radius:var(--hz-radius-md);box-shadow:var(--hz-shadow-panel)}
.hz-v2 .hz-camp-roster{grid-area:roster;min-height:0;display:flex;flex-direction:column;gap:var(--hz-space-2);padding:0 0 var(--hz-space-2)}
.hz-v2 .hz-camp-panel-head{display:flex;align-items:baseline;gap:var(--hz-space-2);padding:var(--hz-space-2) var(--hz-space-3);border-bottom:var(--hz-line-1) solid var(--hz-earth)}
.hz-v2 .hz-camp-panel-head h2{margin:0;font:900 var(--hz-fs-18)/24px var(--hz-font-ui)}
.hz-v2 .hz-camp-panel-count{font:700 var(--hz-fs-14)/20px var(--hz-font-ui);color:var(--hz-ink-soft);font-variant-numeric:tabular-nums}
.hz-v2 .hz-camp .hz-detail{grid-area:detail;width:auto;min-height:0;display:flex;flex-direction:column;overflow:hidden}
.hz-v2 .hz-camp .hz-detail .hz-window-body{flex:1;min-height:0;overflow:auto}
.hz-v2 .hz-camp-roster .hz-roster{flex:1;min-height:0;overflow:auto;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-content:start;gap:var(--hz-space-3);padding:var(--hz-space-3)}
.hz-v2 .hz-roster-hint{display:flex;align-items:center;justify-content:center;gap:6px;margin:0;text-align:center}
.hz-v2 .hz-stage{--feet:18%;--fig:66%;grid-area:stage;position:relative;container-type:size;min-height:0;overflow:hidden;border:var(--hz-line-2) solid var(--hz-ink);border-radius:var(--hz-radius-lg);background:linear-gradient(var(--hz-sky-top),var(--hz-sky-mid) 46%,var(--hz-sky-horizon) 74%);box-shadow:var(--hz-shadow-panel)}
.hz-v2 .hz-stage-ridge{position:absolute;left:0;right:0;bottom:24%;width:100%;height:36%;display:block;overflow:visible;fill:var(--hz-ridge);stroke:var(--hz-ink);stroke-width:var(--hz-line-2);stroke-linejoin:round;opacity:.95}
.hz-v2 .hz-stage-ridge[data-far="true"]{bottom:30%;height:30%;fill:color-mix(in srgb,var(--hz-ridge) 55%,var(--hz-sky-mid));opacity:1}
.hz-v2 .hz-stage-ground{position:absolute;left:0;right:0;bottom:0;height:26%;background:linear-gradient(var(--hz-meadow),var(--hz-go));border-top:var(--hz-line-2) solid var(--hz-ink)}
.hz-v2 .hz-stage-disc{position:absolute;left:50%;bottom:calc(var(--feet) - 4.6cqh);width:46cqh;height:9.2cqh;transform:translateX(-50%);box-sizing:border-box;border-radius:50%;border:3px solid var(--hz-ink);background:radial-gradient(var(--hz-warm),var(--hz-sand));box-shadow:0 .8cqh 0 var(--hz-earth)}
.hz-v2 .hz-portrait{position:absolute;inset:0;z-index:1;overflow:hidden}
.hz-v2 .hz-portrait-model canvas{display:block;width:100%;height:100%}
.hz-v2 .hz-stage-ctrl{position:absolute;z-index:2;left:50%;bottom:var(--feet);width:84cqh;transform:translate(-50%,50%);display:flex;justify-content:space-between;pointer-events:none}
.hz-v2 .hz-round-btn{pointer-events:auto;flex:none;display:grid;place-items:center;width:max(44px,9cqh);height:max(44px,9cqh);padding:0;font:900 var(--hz-fs-20)/1 var(--hz-font-ui);color:var(--hz-ink);background:linear-gradient(var(--hz-cream),var(--hz-warm));border:var(--hz-line-2) solid var(--hz-ink);border-radius:var(--hz-radius-round);box-shadow:var(--hz-bevel-raised);cursor:pointer}
.hz-v2 .hz-stage-plate{position:absolute;z-index:2;left:50%;bottom:max(8px,3cqh);transform:translateX(-50%);display:flex;align-items:center;gap:var(--hz-space-2);max-width:calc(100% - 24px);padding:4px 14px 4px 6px;white-space:nowrap;background:var(--hz-cream);border:var(--hz-line-2) solid var(--hz-ink);border-radius:var(--hz-radius-round);box-shadow:var(--hz-shadow-panel)}
.hz-v2 .hz-stage-plate img{flex:none;width:32px;height:32px}
.hz-v2 .hz-stage-plate b{font:900 var(--hz-fs-18)/24px var(--hz-font-ui)}
.hz-v2 .hz-stage-plate small{font:700 var(--hz-fs-14)/20px var(--hz-font-ui);color:var(--hz-ink-soft)}
.hz-v2 .hz-portrait .hz-silhouette{width:160px;height:160px}
.hz-v2 .hz-portrait-stack{position:absolute;inset:0;display:flex;align-items:center;justify-content:center}
.hz-v2 .hz-portrait-model{position:absolute;inset:0;display:block;pointer-events:none}
.hz-v2 .hz-portrait-locked{filter:grayscale(.85) brightness(.85)}
.hz-v2 .hz-silhouette.hz-has-icon{position:relative;background:none;border:0;overflow:visible}
.hz-v2 .hz-silhouette.hz-has-icon>span{display:none}
.hz-v2 .hz-silhouette.hz-has-icon>.hz-class-icon{display:block;width:100%;height:100%;object-fit:contain}
.hz-v2 .hz-roster{display:flex;flex-wrap:wrap;gap:16px;padding:6px;justify-content:flex-start}
.hz-v2 .hz-roster-card{position:relative;box-sizing:border-box;width:132px;display:flex;flex-direction:column;align-items:center;gap:6px;padding:10px 8px;font:700 var(--hz-fs-14)/18px var(--hz-font-ui);text-align:center;background:linear-gradient(var(--hz-cream),var(--hz-warm));border:var(--hz-line-2) solid var(--hz-ink);border-radius:var(--hz-radius-md);box-shadow:var(--hz-bevel-raised),var(--hz-shadow-panel);cursor:pointer}
.hz-v2 .hz-roster-card[data-locked="true"]{background:var(--hz-sand)}
.hz-v2 .hz-roster-card[data-selected="true"]{background:linear-gradient(var(--hz-meadow),color-mix(in srgb,var(--hz-meadow) 60%,var(--hz-cream)));border-color:var(--hz-meadow-edge);box-shadow:var(--hz-glow-green)}
.hz-v2 .hz-roster-card .hz-silhouette{width:72px;height:72px}
.hz-v2 .hz-roster-card .hz-tag{font-size:var(--hz-fs-12)}
.hz-v2 .hz-roster-lock{position:absolute;right:6px;top:6px;display:flex}
.hz-v2 .hz-charcard{width:100%;height:auto;padding:6px 6px 8px;gap:6px;text-align:center}
.hz-v2 .hz-charcard-art{--hero:var(--hz-ink-faint);position:relative;box-sizing:border-box;display:grid;place-items:center;width:100%;aspect-ratio:1;overflow:hidden;border:var(--hz-line-2) solid var(--hz-ink);border-radius:var(--hz-radius-sm);background:color-mix(in srgb,var(--hero) 20%,var(--hz-cream))}
.hz-v2 .hz-charcard-art::after{content:"";position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 0 3px var(--hero);pointer-events:none}
.hz-v2 .hz-charcard-portrait{display:block;width:100%;height:100%;object-fit:cover}
.hz-v2 .hz-charcard-emblem{position:absolute;left:10px;top:10px;z-index:1;width:30px;height:30px}
.hz-v2 .hz-charcard .hz-roster-lock{z-index:1;left:auto;right:10px;top:10px;padding:2px;background:var(--hz-cream);border:var(--hz-line-2) solid var(--hz-ink);border-radius:var(--hz-radius-xs)}
.hz-v2 .hz-charcard-name{display:flex;align-items:baseline;justify-content:center;flex-wrap:wrap;gap:0 6px;font:900 var(--hz-fs-16)/22px var(--hz-font-ui)}
.hz-v2 .hz-charcard-name small{font:700 var(--hz-fs-12)/16px var(--hz-font-ui);color:var(--hz-ink-soft)}
.hz-v2 .hz-charcard-tag{min-height:20px}
.hz-v2 .hz-charcard .hz-charcard-tag[data-state="selected"]{background:var(--hz-go);color:var(--hz-ink)}
.hz-v2 .hz-charcard .hz-charcard-tag[data-state="locked"]{background:var(--hz-sand);color:var(--hz-ink-soft)}
.hz-v2 .hz-charcard[data-locked="true"] .hz-charcard-art{--hero:var(--hz-ink-faint)}
.hz-v2 .hz-charcard[data-locked="true"] .hz-charcard-portrait,.hz-v2 .hz-charcard[data-locked="true"] .hz-charcard-emblem{filter:grayscale(1)}
.hz-v2 .hz-detail{width:auto}
.hz-v2 .hz-detail .hz-window-bar{flex-wrap:wrap}
.hz-v2 .hz-detail-name{margin:0;font:900 var(--hz-fs-18)/24px var(--hz-font-ui)}
.hz-v2 .hz-detail .hz-window-body{padding:var(--hz-space-3) var(--hz-space-4);gap:var(--hz-space-2)}
.hz-v2 .hz-detail .hz-tag[data-state="unlocked"],.hz-v2 .hz-collection-chip .hz-tag[data-state="unlocked"]{background:var(--hz-go)}
.hz-v2 .hz-detail-readonly{margin-left:auto;font-size:var(--hz-fs-12)}
.hz-v2 .hz-detail-class{margin:0;font-size:var(--hz-fs-14)}
.hz-v2 .hz-detail-description{margin:0;padding-bottom:var(--hz-space-2);font-size:var(--hz-fs-14);line-height:22px;border-bottom:var(--hz-line-1) solid var(--hz-earth)}
.hz-v2 .hz-detail-label{font:700 var(--hz-fs-12)/16px var(--hz-font-ui);color:var(--hz-ink-soft)}
.hz-v2 .hz-detail-columns{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:var(--hz-space-4)}
.hz-v2 .hz-stats{display:flex;flex-direction:column;gap:6px;padding-right:var(--hz-space-3);border-right:var(--hz-line-1) solid var(--hz-earth)}
.hz-v2 .hz-detail-stat{display:flex;justify-content:space-between;align-items:baseline;gap:var(--hz-space-2)}
.hz-v2 .hz-detail-stat-value{font:700 var(--hz-fs-14)/20px var(--hz-font-ui);font-variant-numeric:tabular-nums}
.hz-v2 .hz-detail-range{margin:0;font:700 var(--hz-fs-14)/20px var(--hz-font-ui)}
.hz-v2 .hz-ability-grid{display:flex;flex-direction:column;gap:6px;min-width:0}
.hz-v2 .hz-ability-tile{display:flex;align-items:center;gap:var(--hz-space-2);min-width:0}
.hz-v2 .hz-slot{flex:none;display:flex;align-items:center;justify-content:center;box-sizing:border-box;width:44px;height:44px;color:var(--hz-ink);background:var(--hz-sand);border:var(--hz-line-2) solid var(--hz-ink);border-radius:var(--hz-radius-xs)}
.hz-v2 .hz-slot img,.hz-v2 .hz-slot svg{max-width:100%;max-height:100%}
.hz-v2 .hz-slot[data-icon="card"]{padding:2px;background:var(--hz-navy-900)}
.hz-v2 .hz-slot .hz-slot-icon{display:block;width:100%;height:100%;object-fit:contain;border-radius:3px}
.hz-v2 .hz-slot[data-featured="true"]{background:var(--hz-gold);box-shadow:var(--hz-glow-gold)}
.hz-v2 .hz-dash-mark{width:14px;height:14px;box-sizing:border-box;background:var(--hz-go);border:2px solid var(--hz-ink);transform:rotate(45deg)}
.hz-v2 .hz-ability-text{display:flex;flex-direction:column;min-width:0}
.hz-v2 .hz-ability-name{font:700 var(--hz-fs-14)/18px var(--hz-font-ui)}
.hz-v2 .hz-ability-sub{font-size:var(--hz-fs-12);color:var(--hz-ink-soft)}
.hz-v2 .hz-traits{display:flex;flex-direction:column;gap:6px;padding-top:var(--hz-space-2);border-top:var(--hz-line-1) solid var(--hz-earth)}
.hz-v2 .hz-traits-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px var(--hz-space-3);margin:0;padding:0;list-style:none}
.hz-v2 .hz-traits-list li{display:flex;justify-content:space-between;align-items:baseline;gap:var(--hz-space-2);font:500 var(--hz-fs-14)/20px var(--hz-font-ui)}
.hz-v2 .hz-traits-list b{font:900 var(--hz-fs-14)/20px var(--hz-font-ui);font-variant-numeric:tabular-nums}
.hz-v2 .hz-traits-list b[data-sign="minus"]{color:var(--hz-hp-deep)}
.hz-v2 .hz-camp .hz-detail-passive{margin-top:auto}
.hz-v2 .hz-detail-passive{display:flex;flex-wrap:wrap;gap:6px 14px;padding-top:var(--hz-space-2);border-top:var(--hz-line-1) solid var(--hz-earth);font-size:var(--hz-fs-14)}
.hz-v2 .hz-launch{grid-area:launch;align-self:end;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:var(--hz-space-2) var(--hz-space-4);padding:var(--hz-space-3) var(--hz-space-4);background:var(--hz-cream);border:var(--hz-line-2) solid var(--hz-ink);border-radius:var(--hz-radius-md);box-shadow:var(--hz-shadow-panel),inset 0 0 0 3px var(--hz-cream),inset 0 0 0 4px var(--hz-earth)}
.hz-v2 .hz-launch-fields{display:flex;flex-wrap:wrap;align-items:flex-start;gap:var(--hz-space-2) var(--hz-space-4)}
.hz-v2 .hz-launch-challenge{display:flex;flex-direction:column;align-items:flex-start;gap:4px;flex:1 1 320px;min-width:0}
.hz-v2 .hz-launch-go{display:flex;flex-direction:column;align-items:flex-end;justify-content:center;gap:6px;max-width:320px;padding-left:var(--hz-space-4);border-left:var(--hz-line-1) solid var(--hz-earth)}
.hz-v2 .hz-summary{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:0 6px;margin:0;font:700 var(--hz-fs-14)/22px var(--hz-font-ui)}
.hz-v2 .hz-summary dt{color:var(--hz-ink-soft)}
.hz-v2 .hz-summary dd{display:flex;flex-wrap:wrap;gap:0 4px;margin:0}
.hz-v2 .hz-summary dd span+span::before{content:"›";margin-right:4px;color:var(--hz-ink-soft)}
.hz-v2 .hz-chips{margin:0;padding:0;border:0;min-width:0}
.hz-v2 .hz-chips-track{display:flex;flex-wrap:wrap;gap:6px}
.hz-v2 .hz-chip-opt{display:inline-flex;align-items:center;box-sizing:border-box;min-height:44px;padding:0 10px;white-space:nowrap;font:700 var(--hz-fs-14)/18px var(--hz-font-ui);background:var(--hz-cream);border:var(--hz-line-2) solid var(--hz-ink);border-radius:var(--hz-radius-sm);box-shadow:var(--hz-bevel-raised);cursor:pointer}
.hz-v2 .hz-chip-opt:focus-within{outline:3px solid var(--hz-focus);outline-offset:2px}
.hz-v2 .hz-chip-opt[data-checked="true"]{background:linear-gradient(var(--hz-gold-light),var(--hz-gold));box-shadow:var(--hz-bevel-gold),0 0 0 2px var(--hz-ink)}
.hz-v2 .hz-challenge-description{margin:0;font-size:var(--hz-fs-14);color:var(--hz-ink-soft)}
.hz-v2 fieldset.hz-seg{margin:0;padding:0;border:0;min-width:0;background:none}
.hz-v2 .hz-seg-legend{padding:0 0 4px;font:700 var(--hz-fs-12)/16px var(--hz-font-ui);color:var(--hz-ink-soft)}
.hz-v2 .hz-seg-track{display:flex;gap:6px;padding:4px;background:var(--hz-warm);border:var(--hz-line-1) solid var(--hz-earth);border-radius:var(--hz-radius-sm)}
.hz-v2 .hz-seg-option{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;min-height:44px;min-width:56px;padding:0 12px;white-space:nowrap;font:700 var(--hz-fs-16)/20px var(--hz-font-ui);background:var(--hz-cream);border:var(--hz-line-2) solid var(--hz-ink);border-radius:var(--hz-radius-sm);box-shadow:var(--hz-bevel-raised);cursor:pointer}
.hz-v2 .hz-seg-option[data-checked="true"]{background:linear-gradient(var(--hz-meadow),var(--hz-go));border-color:var(--hz-meadow-edge);box-shadow:inset 0 2px 0 var(--hz-sheen),0 0 0 1px var(--hz-ink)}
.hz-v2 .hz-route{grid-column:1/-1;display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 12px;min-width:0;padding-top:6px;border-top:var(--hz-line-1) solid var(--hz-earth)}
.hz-v2 .hz-route-caption{margin:0;font:700 var(--hz-fs-12)/16px var(--hz-font-ui);color:var(--hz-ink-soft)}
.hz-v2 .hz-regions{display:flex;flex-wrap:wrap;gap:4px 8px;margin:0;padding:0;list-style:none;font-size:var(--hz-fs-14)}
.hz-v2 .hz-regions li+li::before{content:"→ "}
.hz-v2 .hz-launch .hz-btn[data-variant="primary"]{width:240px;min-height:56px;font-size:var(--hz-fs-20)}
.hz-v2 .hz-launch .hz-btn[data-variant="primary"]:not(:disabled){display:inline-flex;align-items:center;justify-content:center;gap:var(--hz-space-2);white-space:nowrap}
.hz-v2.hz-hub .hz-collection{flex:1;display:grid;grid-template-columns:minmax(0,560fr) minmax(0,584fr);gap:40px;align-items:start;padding:30px 48px}
.hz-v2 .hz-collection-grid{display:flex;flex-direction:column}
.hz-v2 .hz-collection-grid .hz-window-bar{gap:8px}
.hz-v2 .hz-collection-progress{display:flex;align-items:center;gap:12px}
.hz-v2 .hz-collection-progress .hz-bar{flex:1;height:14px}
.hz-v2 .hz-collection-fill{background:var(--hz-go)}
.hz-v2 .hz-collection-count{font-family:var(--hz-font-ui);font-size:var(--hz-fs-13);font-variant-numeric:tabular-nums;letter-spacing:.04em}
.hz-v2 .hz-collection-grid .hz-roster{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;padding:6px}
.hz-v2 .hz-collection-grid .hz-roster-card{width:auto;padding:6px 6px 8px;gap:6px;font-size:var(--hz-fs-13)}
.hz-v2 .hz-collection-grid .hz-roster-card .hz-tag{font-size:var(--hz-fs-11)}
.hz-v2 .hz-collection-grid .hz-silhouette{width:96px;height:96px}
.hz-v2 .hz-collection-chip .hz-tag[data-state="unlocked"]::after{content:"✓"}
.hz-v2 .hz-collection-req{font-family:var(--hz-font-ui);font-size:var(--hz-fs-13);text-transform:none;letter-spacing:0;color:var(--hz-ink-soft);text-align:center}
@media (max-width:900px){.hz-v2.hz-hub .hz-camp,.hz-v2.hz-hub .hz-collection{grid-template-columns:1fr;grid-template-rows:none;grid-template-areas:"roster" "stage" "detail" "launch";padding:var(--hz-space-4)}.hz-v2 .hz-stage{height:min(480px,70vh);min-height:300px}.hz-v2 .hz-camp-roster .hz-roster{grid-template-columns:repeat(3,minmax(0,1fr))}.hz-v2 .hz-camp .hz-detail{overflow:visible}.hz-v2 .hz-launch{grid-template-columns:1fr}}
@media (max-width:1100px){.hz-v2 .hz-topbar{gap:6px;padding:0 var(--hz-space-2)}.hz-v2 .hz-topbar-mark{margin-right:0;font-size:var(--hz-fs-18);letter-spacing:.12em}.hz-v2 .hz-topbar-mark i{display:none}.hz-v2 .hz-tab-btn{min-width:0;padding:0 7px;font-size:var(--hz-fs-14)}.hz-v2 .hz-topbar .hz-chip{padding-right:8px;font-size:var(--hz-fs-14)}.hz-v2 .hz-topbar .hz-locale-btn{padding:0 4px}}
@media (max-height:600px) and (min-width:901px){.hz-v2.hz-hub:has(.hz-camp){height:100%}.hz-v2.hz-hub .hz-camp{min-height:0;grid-template-columns:340px minmax(0,1fr) 380px;grid-template-rows:minmax(0,1fr) auto;column-gap:var(--hz-space-3);row-gap:var(--hz-space-2);padding:var(--hz-space-2) var(--hz-space-3)}.hz-v2 .hz-camp-roster,.hz-v2 .hz-camp .hz-detail{align-self:stretch;min-height:0;overflow:auto}.hz-v2 .hz-camp-roster .hz-roster{overflow:visible}.hz-v2 .hz-camp .hz-detail>*{flex:none}.hz-v2 .hz-camp-roster .hz-roster{grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--hz-space-2);padding:var(--hz-space-2)}.hz-v2 .hz-camp .hz-charcard{padding:4px}.hz-v2 .hz-camp .hz-charcard-tag,.hz-v2 .hz-camp .hz-charcard-name small{display:none}.hz-v2 .hz-camp .hz-charcard-emblem{width:22px;height:22px;left:6px;top:6px}.hz-v2 .hz-camp .hz-roster-card .hz-silhouette{width:48px;height:48px}.hz-v2 .hz-stage{min-height:0}.hz-v2 .hz-launch{padding:var(--hz-space-2) var(--hz-space-3);gap:6px var(--hz-space-3)}.hz-v2 .hz-launch-fields{gap:6px var(--hz-space-3)}.hz-v2 .hz-launch .hz-seg-option{min-width:0;padding:0 8px;font-size:var(--hz-fs-14)}.hz-v2 .hz-chip-opt{padding:0 8px}.hz-v2 .hz-launch-go{max-width:260px;padding-left:var(--hz-space-3)}.hz-v2 .hz-launch .hz-btn[data-variant="primary"]{width:220px}}
@media (max-width:480px){.hz-v2 .hz-topbar{gap:4px;padding-left:10px}}
`;
