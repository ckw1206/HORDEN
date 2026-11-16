/**
 * `ui/hub/tree/tree-css` — the Tree screen's rules (`08` §16.3), read from the `--hz-*`
 * properties; no colour literal. The three node states differ in fill and outline, and the
 * kinds in shape (`08` §12), not only in colour.
 */

export const TREE_CSS = `
.hz-v2.hz-tree{align-items:stretch;padding:var(--hz-space-5) max(8cqw,var(--hz-space-4))}
.hz-v2 .hz-tree-window{width:100%;max-width:1100px;margin:0 auto}
.hz-v2 .hz-tree-classes{display:flex;gap:var(--hz-space-2);padding:var(--hz-space-2) var(--hz-space-3)}
.hz-v2 .hz-tree-body{display:grid;grid-template-columns:minmax(0,1fr) minmax(16em,22em);gap:var(--hz-space-4)}
.hz-v2 .hz-tree-graph{width:100%;height:auto;max-height:70vh;background:var(--hz-cream);border:2px solid var(--hz-ink)}
.hz-v2 .hz-tree-link{stroke:var(--hz-ink);stroke-width:.08;opacity:.45}
.hz-v2 .hz-tree-link[data-on="true"]{opacity:1;stroke-width:.14}
.hz-v2 .hz-tree-node{cursor:pointer;outline:none}
.hz-v2 .hz-tree-node .hz-shape{stroke:var(--hz-ink);stroke-width:.12}
.hz-v2 .hz-tree-node[data-state="allocated"] .hz-shape{fill:var(--hz-go)}
.hz-v2 .hz-tree-node[data-state="allocatable"] .hz-shape{fill:var(--hz-sand);stroke-width:.22}
.hz-v2 .hz-tree-node[data-state="locked"] .hz-shape{fill:var(--hz-cream);stroke-dasharray:.2 .2;opacity:.6}
.hz-v2 .hz-tree-node[data-selected="true"] .hz-sel,.hz-v2 .hz-tree-node:focus-visible .hz-sel{display:inline;stroke:var(--hz-ink);stroke-width:.18;fill:none}
.hz-v2 .hz-tree-node .hz-sel{display:none}
.hz-v2 .hz-tree-card{display:flex;flex-direction:column;gap:var(--hz-space-2)}
.hz-v2 .hz-tree-card-name{font:600 var(--hz-fs-20)/1.2 var(--hz-font-body)}
.hz-v2 .hz-tree-card-lines{margin:0;padding:0;list-style:none;font:500 var(--hz-fs-16)/1.4 var(--hz-font-body)}
.hz-v2 .hz-tree-caption{font-size:var(--hz-fs-11);opacity:.8}
.hz-v2 .hz-tree-num{font-family:var(--hz-font-label);font-size:var(--hz-fs-13);font-variant-numeric:tabular-nums}
.hz-v2 .hz-tree-notice{display:flex;justify-content:center;min-height:44px;margin-top:var(--hz-space-3)}
@media (max-width:900px){.hz-v2 .hz-tree-body{grid-template-columns:1fr}}
`;
