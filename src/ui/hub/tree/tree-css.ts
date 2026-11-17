/**
 * `ui/hub/tree/tree-css` — the Tree screen's rules (`08` §16.3), read from the `--hz-*`
 * properties; no colour literal. The three node states differ in fill, outline and core, and
 * the kinds in shape (`08` §12), not only in colour; the forced-colors block keeps each
 * difference with system colours.
 */

export const TREE_CSS = `
.hz-v2.hz-tree{position:relative;align-items:stretch;justify-content:flex-start;gap:0;padding:var(--hz-space-3) var(--hz-space-5)}
.hz-v2 .hz-tree-window{min-width:0}
.hz-v2 .hz-tree-head{display:flex;flex-wrap:wrap;align-items:center;gap:var(--hz-space-3);padding:0 0 var(--hz-space-2)}
.hz-v2 .hz-tree-label{font:400 var(--hz-fs-11) var(--hz-font-label);letter-spacing:var(--hz-label-tracking);text-transform:uppercase}
.hz-v2 .hz-tree-refund{font-size:var(--hz-fs-11);letter-spacing:0}
.hz-v2 .hz-tree-head .hz-tree-grow{flex:1}
.hz-v2 .hz-tree-classes button[aria-pressed="true"]{color:var(--hz-cream);background:var(--hz-ink)}
.hz-v2 .hz-tree-chip{display:inline-flex;align-items:center;gap:6px;padding:6px 12px;background:var(--hz-cream);border:3px solid var(--hz-ink)}
.hz-v2 .hz-tree-body{display:grid;grid-template-columns:minmax(0,836px) minmax(16em,1fr);gap:var(--hz-space-5);align-items:start}
.hz-v2 .hz-tree-graph{display:block;width:100%;height:auto;max-height:70vh;margin-top:4px}
.hz-v2 .hz-tree-link{stroke:var(--hz-ink-soft);stroke-width:2}
.hz-v2 .hz-tree-link[data-link="allocated"]{stroke:var(--hz-ink);stroke-width:5}
.hz-v2 .hz-tree-link[data-link="frontier"]{stroke:var(--hz-ink);stroke-dasharray:6 4}
.hz-v2 .hz-tree-branch{font:400 var(--hz-fs-11) var(--hz-font-label);letter-spacing:var(--hz-label-tracking);text-transform:uppercase;fill:var(--hz-ink)}
.hz-v2 .hz-tree-node{cursor:pointer;outline:none}
.hz-v2 .hz-tree-node .hz-shape,.hz-v2 .hz-tree-legend .hz-shape{stroke:var(--hz-ink);stroke-width:2}
.hz-v2 .hz-shape[data-state="allocated"]{fill:var(--hz-ink)}
.hz-v2 .hz-shape[data-state="allocatable"]{fill:var(--hz-cream);stroke-dasharray:4 3}
.hz-v2 .hz-shape[data-state="locked"]{fill:var(--hz-sand);stroke:var(--hz-ink-soft)}
.hz-v2 .hz-shape[data-kind="start"]{fill:var(--hz-gold)}
.hz-v2 .hz-ring{fill:none;stroke:var(--hz-ink);stroke-width:2}
.hz-v2 .hz-ring[data-state="allocated"]{stroke:var(--hz-gold)}
.hz-v2 .hz-ring[data-state="locked"]{stroke:var(--hz-ink-soft)}
.hz-v2 .hz-core{stroke:none}
.hz-v2 .hz-core[data-state="allocated"]{fill:var(--hz-gold)}
.hz-v2 .hz-core[data-state="allocatable"]{fill:var(--hz-ink)}
.hz-v2 [data-state="locked"].hz-shape-box{opacity:.75}
.hz-v2 .hz-tree-node .hz-sel{display:none;fill:var(--hz-gold);stroke:var(--hz-ink);stroke-width:3}
.hz-v2 .hz-tree-node[data-selected="true"] .hz-sel,.hz-v2 .hz-tree-node:focus-visible .hz-sel{display:inline}
.hz-v2 .hz-tree-legend li:nth-child(4){margin-left:auto}
.hz-v2 .hz-tree-legend{display:flex;flex-wrap:wrap;align-items:center;gap:var(--hz-space-1) var(--hz-space-4);margin:0;padding:var(--hz-space-1) var(--hz-space-3);border-top:2px solid var(--hz-ink-soft);list-style:none;font:400 var(--hz-fs-11) var(--hz-font-label);letter-spacing:var(--hz-label-tracking);text-transform:uppercase}
.hz-v2 .hz-tree-legend li{display:inline-flex;align-items:center;gap:6px}
.hz-v2 .hz-tree-card{display:flex;flex-direction:column}
.hz-v2 .hz-tree-card-body{display:flex;flex-direction:column;gap:var(--hz-space-3);padding:var(--hz-space-3) var(--hz-space-3)}
.hz-v2 .hz-tree-state{align-self:flex-start}
.hz-v2 .hz-tree-state[data-state="allocatable"]{border-style:dashed}
.hz-v2 .hz-tree-card-name{font:400 var(--hz-fs-13) var(--hz-font-label);letter-spacing:var(--hz-label-tracking);text-transform:uppercase}
.hz-v2 .hz-tree-card-lines{margin:0;padding:0;list-style:none;font:500 var(--hz-fs-16)/1.4 var(--hz-font-body)}
.hz-v2 .hz-tree-card-lines li{display:flex;flex-direction:row-reverse;justify-content:space-between;gap:var(--hz-space-2)}
.hz-v2 .hz-tree-card-label{font:400 var(--hz-fs-11) var(--hz-font-label);letter-spacing:var(--hz-label-tracking);text-transform:uppercase}
.hz-v2 .hz-tree-card-drawback{margin:0;color:var(--hz-danger);font:500 var(--hz-fs-16)/1.4 var(--hz-font-body)}
.hz-v2 .hz-tree-tile{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;color:var(--hz-ink);background:var(--hz-gold-pale);border:2px solid var(--hz-ink)}
.hz-v2 .hz-tree-price{display:flex;align-items:center;justify-content:space-between;gap:var(--hz-space-2);padding-top:var(--hz-space-2);border-top:2px solid var(--hz-ink);font:400 var(--hz-fs-11) var(--hz-font-label);letter-spacing:var(--hz-label-tracking);text-transform:uppercase}
.hz-v2 .hz-tree-amount{display:inline-flex;align-items:center;gap:6px;font-size:18px;letter-spacing:0}
.hz-v2 .hz-tree-allocate{display:flex;align-items:center;gap:var(--hz-space-2)}
.hz-v2 .hz-tree-allocate .hz-btn{flex:1}
.hz-v2 .hz-tree-caption{font-size:var(--hz-fs-11);opacity:.8}
.hz-v2 .hz-tree-num{font-family:var(--hz-font-label);font-size:var(--hz-fs-13);font-variant-numeric:tabular-nums}
.hz-v2 .hz-tree-notice{position:absolute;right:var(--hz-space-5);bottom:var(--hz-space-5);max-width:372px;pointer-events:none}
@media (max-width:1100px){.hz-v2 .hz-tree-body{grid-template-columns:1fr}}
@media (forced-colors:active){
.hz-v2 .hz-shape[data-state="allocated"]{fill:CanvasText}
.hz-v2 .hz-shape[data-state="allocatable"]{fill:Canvas;stroke:CanvasText}
.hz-v2 .hz-shape[data-state="locked"]{fill:Canvas;stroke:GrayText;stroke-dasharray:1 3}
.hz-v2 .hz-core[data-state="allocated"]{fill:Canvas}
.hz-v2 .hz-core[data-state="allocatable"]{fill:CanvasText}
.hz-v2 .hz-tree-link{stroke:GrayText}
.hz-v2 .hz-tree-link[data-link="allocated"],.hz-v2 .hz-tree-link[data-link="frontier"]{stroke:CanvasText}
.hz-v2 .hz-tree-node .hz-sel{fill:Highlight;stroke:CanvasText}
}
`;
