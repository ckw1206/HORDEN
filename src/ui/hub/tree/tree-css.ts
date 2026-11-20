/**
 * `ui/hub/tree/tree-css` — the Tree screen's rules (`08` §16.3, `21` §8), read from the `--hz-*`
 * properties; no colour literal. A node's state is its fill, its ring and a mark, never colour
 * alone: owned is solid with a solid ring and a tick, available is cream with a dashed ring,
 * locked is dark with a padlock. The forced-colors block keeps each difference with system colours.
 */

export const TREE_CSS = `
.hz-v2.hz-tree{position:relative;align-items:stretch;justify-content:flex-start;gap:var(--hz-space-2);padding:var(--hz-space-2) var(--hz-space-4);min-height:calc(100dvh - 48px)}
.hz-v2 .hz-tree-head{display:flex;flex-wrap:wrap;align-items:center;gap:var(--hz-space-2)}
.hz-v2 .hz-tree-head .hz-tree-grow{flex:1}
.hz-v2 .hz-tree-refund{font-size:var(--hz-fs-11);letter-spacing:0}
.hz-v2 .hz-tree-classes button[aria-pressed="true"]{color:var(--hz-cream);background:var(--hz-ink)}
.hz-v2 .hz-tree-class-role{display:block;font:400 var(--hz-fs-11) var(--hz-font-label);letter-spacing:var(--hz-label-tracking);text-transform:var(--hz-label-case);opacity:.8}
.hz-v2 .hz-tree-chip{display:inline-flex;align-items:center;gap:8px;padding:5px 10px;background:var(--hz-cream);border:3px solid var(--hz-ink)}
.hz-v2 .hz-tree-left{padding-left:8px;border-left:2px solid var(--hz-ink-soft)}
.hz-v2 .hz-tree-saved{font:400 var(--hz-fs-11) var(--hz-font-label);letter-spacing:var(--hz-label-tracking);text-transform:uppercase;opacity:.8}
.hz-v2 .hz-tree-lanes{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--hz-space-2);margin:0;padding:0;list-style:none}
.hz-v2 .hz-tree-lane{--lane:var(--hz-gold);display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 10px;width:100%;padding:5px 10px;text-align:left;color:var(--hz-ink);background:var(--hz-cream);border:3px solid var(--hz-ink);border-left:10px solid var(--lane);cursor:pointer;font:500 var(--hz-fs-13) var(--hz-font-body)}
.hz-v2 .hz-tree-lane:hover,.hz-v2 .hz-tree-lane:focus-visible{background:var(--hz-gold-pale)}
.hz-v2 .hz-tree-lane strong{font:400 var(--hz-fs-13) var(--hz-font-label);letter-spacing:var(--hz-label-tracking);text-transform:uppercase}
.hz-v2 .hz-tree-lane-theme{flex:1;min-width:0;font-size:var(--hz-fs-11);opacity:.85;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hz-v2 [data-lane="0"]{--lane:var(--hz-ember)}
.hz-v2 [data-lane="1"]{--lane:var(--hz-accent)}
.hz-v2 [data-lane="2"]{--lane:var(--hz-go)}
.hz-v2 .hz-tree-body{position:relative;display:grid;grid-template-columns:minmax(0,1fr) minmax(18em,22em);gap:var(--hz-space-3);flex:1;min-height:0;align-items:stretch}
.hz-v2 .tc-frame{position:relative;display:flex;flex-direction:column;min-width:0;min-height:0}
.hz-v2 .tc-view{position:relative;flex:1;min-height:320px;overflow:hidden;touch-action:none;user-select:none;background:var(--hz-ink);border:3px solid var(--hz-ink);box-shadow:var(--hz-shadow);background-image:radial-gradient(circle at 1px 1px,color-mix(in srgb,var(--hz-cream) 16%,transparent) 1px,transparent 1.5px);background-size:24px 24px;cursor:grab}
.hz-v2 .tc-view:active{cursor:grabbing}
.hz-v2 .tc-svg{position:absolute;inset:0;width:100%;height:100%;display:block}
.hz-v2 .tl{fill:none;stroke-linecap:round;stroke-linejoin:round;stroke:var(--hz-ink-soft);stroke-width:4;opacity:.75}
.hz-v2 .tl[data-kind="bridge"]{stroke:var(--hz-cream);stroke-width:3;stroke-dasharray:1 7;opacity:.55}
.hz-v2 .tl[data-link="frontier"]{stroke:var(--hz-cream);stroke-dasharray:9 7;opacity:1}
.hz-v2 .tl[data-link="owned"]{stroke:var(--lane);stroke-width:7;stroke-dasharray:none;opacity:1}
.hz-v2 .tl[data-link="owned"][data-kind="bridge"]{stroke-width:4}
.hz-v2 .tc-lane rect{fill:var(--hz-ink);stroke:var(--lane);stroke-width:3}
.hz-v2 .tc-lane-name{font:400 16px var(--hz-font-label);letter-spacing:var(--hz-label-tracking);text-transform:uppercase;fill:var(--hz-cream)}
.hz-v2 .tc-lane-count{font:400 13px var(--hz-font-label);fill:var(--lane)}
.hz-v2 .tn{cursor:pointer;outline:none}
.hz-v2 .tn-halo{display:none;fill:var(--hz-gold);opacity:.35}
.hz-v2 .tn[data-selected="true"] .tn-halo,.hz-v2 .tn:focus-visible .tn-halo{display:inline}
.hz-v2 .tn-ring{fill:none;stroke:var(--lane);stroke-width:3}
.hz-v2 .tn-ring[data-state="allocatable"]{stroke:var(--hz-cream);stroke-dasharray:6 5}
.hz-v2 .tn-body{fill:var(--hz-cream);stroke:var(--hz-ink);stroke-width:3}
.hz-v2 .tn-inner{fill:none;stroke:var(--hz-ink);stroke-width:2;opacity:.45}
.hz-v2 .tn-icon{fill:var(--hz-ink)}
.hz-v2 .tn-icon-game{color:var(--hz-ink)}
.hz-v2 .tn[data-state="locked"] .tn-icon-game{color:var(--hz-cream);opacity:.4}
.hz-v2 .tc-game{display:inline-flex;color:var(--hz-ink)}
.hz-v2 .tn-icon-badge{fill:var(--hz-ink)}
.hz-v2 .tn-badge{fill:var(--hz-cream);stroke:var(--hz-ink);stroke-width:2}
.hz-v2 .tn[data-state="allocated"] .tn-body{fill:var(--hz-gold)}
.hz-v2 .tn[data-state="allocated"] .tn-badge{fill:var(--hz-gold)}
.hz-v2 .tn[data-state="locked"] .tn-body{fill:var(--hz-ink-soft);stroke:var(--hz-ink-soft)}
.hz-v2 .tn[data-state="locked"] .tn-icon,.hz-v2 .tn[data-state="locked"] .tn-icon-badge{fill:var(--hz-cream);opacity:.4}
.hz-v2 .tn[data-state="locked"] .tn-badge{fill:var(--hz-ink-soft);stroke:var(--hz-ink-soft)}
.hz-v2 .tn[data-state="locked"] .tn-inner{stroke:var(--hz-cream)}
.hz-v2 .tn-mark{fill:var(--hz-ink);stroke:var(--hz-cream);stroke-width:2}
.hz-v2 .tn-mark[data-maxed="true"]{fill:var(--hz-go)}
.hz-v2 .tn-mark-icon{fill:var(--hz-cream)}
.hz-v2 .tn-rank rect{fill:var(--hz-ink);stroke:var(--hz-cream);stroke-width:1.5}
.hz-v2 .tn-rank text{font:400 13px var(--hz-font-label);fill:var(--hz-cream)}
.hz-v2 .tn[data-state="allocated"] .tn-rank text{fill:var(--hz-gold)}
.hz-v2 .tc-view[data-zoom="far"] .tn-rank{display:none}
.hz-v2 .tc-name{font:400 13px var(--hz-font-label);letter-spacing:var(--hz-label-tracking);fill:var(--hz-cream);stroke:var(--hz-ink);stroke-width:4;paint-order:stroke;text-transform:uppercase}
.hz-v2 .tc-name[data-state="locked"]{opacity:.55}
.hz-v2 .tc-bar{display:flex;align-items:center;justify-content:space-between;gap:var(--hz-space-3);padding-top:8px}
.hz-v2 .tc-zoom{display:flex;align-items:center;gap:6px;flex:none}
.hz-v2 .tc-zoom .hz-btn{min-width:40px;padding:4px 10px;font-size:18px}
.hz-v2 .tc-zoom-level{min-width:3.6em;padding:4px 8px;text-align:center;color:var(--hz-cream);background:var(--hz-ink);border:2px solid var(--hz-cream)}
.hz-v2 .tc-hint{margin:0;min-width:0;font-size:var(--hz-fs-11);color:var(--hz-ink);opacity:.75}
.hz-v2 .tc-pixel{display:block;flex:none;fill:currentColor;color:var(--hz-ink)}
.hz-v2 .hz-tree-card{display:flex;flex-direction:column;min-height:0;overflow:auto}
.hz-v2 .hz-tree-card .hz-window-bar{gap:var(--hz-space-2)}
.hz-v2 .hz-tree-card-body{display:flex;flex-direction:column;gap:var(--hz-space-2);padding:var(--hz-space-3)}
.hz-v2 .hz-tree-card-row{display:flex;flex-wrap:wrap;align-items:center;gap:var(--hz-space-2)}
.hz-v2 .hz-tree-state[data-state="allocatable"]{border-style:dashed}
.hz-v2 .hz-tree-card-name{font:400 var(--hz-fs-13) var(--hz-font-label);letter-spacing:var(--hz-label-tracking);text-transform:uppercase}
.hz-v2 .hz-tree-card-lane{font-size:var(--hz-fs-13)}
.hz-v2 .hz-tree-card-desc{margin:0;font:500 var(--hz-fs-14)/1.4 var(--hz-font-body)}
.hz-v2 .hz-tree-card-signature{margin:0;font:500 var(--hz-fs-13)/1.4 var(--hz-font-body)}
.hz-v2 .hz-tree-card-gate{margin:0;font:500 var(--hz-fs-13)/1.4 var(--hz-font-body)}
.hz-v2 .hz-tree-card-gate[data-met="false"]{color:var(--hz-danger)}
.hz-v2 .hz-tree-card-lines{margin:0;padding:0;list-style:none;font:500 var(--hz-fs-16)/1.4 var(--hz-font-body)}
.hz-v2 .hz-tree-card-lines li{display:flex;flex-direction:row-reverse;justify-content:space-between;gap:var(--hz-space-2)}
.hz-v2 .hz-tree-card-label{font:400 var(--hz-fs-11) var(--hz-font-label);letter-spacing:var(--hz-label-tracking);text-transform:uppercase}
.hz-v2 .hz-tree-card-drawback{margin:0;color:var(--hz-danger);font:500 var(--hz-fs-16)/1.4 var(--hz-font-body)}
.hz-v2 .hz-tree-prereq{display:flex;flex-wrap:wrap;gap:6px;margin:0;padding:0;list-style:none}
.hz-v2 .hz-tree-prereq button{padding:2px 8px;color:var(--hz-ink);background:var(--hz-cream);border:2px solid var(--hz-ink);cursor:pointer;font:500 var(--hz-fs-13) var(--hz-font-body)}
.hz-v2 .hz-tree-prereq li[data-met="false"] button{border-style:dashed;opacity:.75}
.hz-v2 .hz-tree-tile{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;color:var(--hz-ink);background:var(--hz-gold-pale);border:2px solid var(--hz-ink)}
.hz-v2 .hz-tree-price{display:flex;align-items:center;justify-content:space-between;gap:var(--hz-space-2);padding-top:var(--hz-space-2);border-top:2px solid var(--hz-ink);font:400 var(--hz-fs-11) var(--hz-font-label);letter-spacing:var(--hz-label-tracking);text-transform:uppercase}
.hz-v2 .hz-tree-amount{display:inline-flex;align-items:center;gap:6px;font-size:18px;letter-spacing:0}
.hz-v2 .hz-tree-allocate{display:flex;align-items:center;gap:var(--hz-space-2)}
.hz-v2 .hz-tree-allocate .hz-btn{flex:1}
.hz-v2 .hz-tree-refund-row{display:flex;flex-direction:column;gap:var(--hz-space-1)}
.hz-v2 .hz-tree-caption{font-size:var(--hz-fs-11);opacity:.8}
.hz-v2 .hz-tree-num{font-family:var(--hz-font-label);font-size:var(--hz-fs-13);font-variant-numeric:tabular-nums}
.hz-v2 .hz-tree-notice{position:absolute;right:var(--hz-space-5);bottom:var(--hz-space-5);max-width:372px;pointer-events:none;z-index:2}
@media (max-width:900px){
.hz-v2 .hz-tree-body{grid-template-columns:1fr;grid-template-rows:minmax(0,1fr) auto}
.hz-v2 .hz-tree-card{max-height:26dvh}
.hz-v2 .hz-tree-lanes,.hz-v2 .tc-hint,.hz-v2 .hz-tree-saved{display:none}
.hz-v2 .hz-tree-lanes:has([aria-pressed]){display:grid}
.hz-v2 .hz-tree-lane[aria-pressed]{padding:4px 6px;border-left-width:8px}
.hz-v2 .hz-tree-lane[aria-pressed="true"]{background:var(--hz-gold-pale);box-shadow:inset 0 -4px 0 var(--lane)}
.hz-v2 .hz-tree-lane[aria-pressed] strong{font-size:var(--hz-fs-11);letter-spacing:0}
.hz-v2 .hz-tree-lane[aria-pressed] .hz-tree-lane-theme,.hz-v2 .hz-tree-lane[aria-pressed] .hz-tree-num{display:none}
.hz-v2 .tc-bar{justify-content:flex-end;padding-bottom:6px}
.hz-v2 .tc-zoom .hz-btn{min-width:36px;padding:2px 8px}
.hz-v2 .hz-tree-head .hz-btn{padding:4px 10px}
.hz-v2 .hz-tree-head .hz-tree-grow{display:none}
.hz-v2 .hz-tree-head .hz-tree-classes{flex:1 1 100%}
.hz-v2 .hz-tree-head .hz-tree-chip,.hz-v2 .hz-tree-head .hz-btn{flex:1 1 40%;justify-content:center;min-width:0;font-size:var(--hz-fs-11)}
.hz-v2.hz-tree{padding:var(--hz-space-2)}
}
@media (forced-colors:active){
.hz-v2 .tn-body{fill:Canvas;stroke:CanvasText}
.hz-v2 .tn[data-state="allocated"] .tn-body{fill:CanvasText}
.hz-v2 .tn[data-state="allocated"] .tn-icon,.hz-v2 .tn[data-state="allocated"] .tn-icon-badge{fill:Canvas}
.hz-v2 .tn-icon,.hz-v2 .tn-icon-badge{fill:CanvasText}
.hz-v2 .tn[data-state="locked"] .tn-body{fill:Canvas;stroke:GrayText;stroke-dasharray:1 3}
.hz-v2 .tn[data-state="locked"] .tn-icon{fill:GrayText;opacity:1}
.hz-v2 .tl{stroke:GrayText}
.hz-v2 .tl[data-link="owned"],.hz-v2 .tl[data-link="frontier"]{stroke:CanvasText}
.hz-v2 .tn-halo{fill:Highlight}
}
`;
