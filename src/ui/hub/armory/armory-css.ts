/**
 * `ui/hub/armory/armory-css` — the Armory tab's rules (`08` §16.2), read from the `--hz-*`
 * properties; no colour literal. Rarity colours are the `--hz-rarity-*` tokens (`R-24.7`), used
 * as swatches and borders: the rarity word beside each is what carries the meaning. The window,
 * buttons, tags, toast and confirm dialog come from the kit (`WINDOW_CSS`).
 */

export const ARMORY_CSS = `
.hz-v2.hz-armory{align-items:stretch;padding:var(--hz-space-5) max(4cqw,var(--hz-space-4))}
.hz-v2 .hz-armory-window{width:100%;max-width:1280px;margin:0 auto}
.hz-v2 .hz-armory-body{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.2fr);gap:var(--hz-space-4)}
.hz-v2 .hz-armory-left,.hz-v2 .hz-armory-right{display:flex;flex-direction:column;gap:var(--hz-space-3);min-width:0}
.hz-v2 .hz-armory-sub{margin:0;font:600 var(--hz-fs-16)/1.2 var(--hz-font-label);text-transform:var(--hz-label-case)}
.hz-v2 .hz-armory-doll{display:grid;grid-template-columns:repeat(auto-fill,minmax(10em,1fr));gap:var(--hz-space-2);margin:0;padding:0;list-style:none}
.hz-v2 .hz-armory-cell{display:flex;flex-direction:column;align-items:flex-start;gap:2px;width:100%;min-height:64px;padding:var(--hz-space-2);text-align:left;font:500 var(--hz-fs-14)/1.2 var(--hz-font-body);color:var(--hz-ink);background:var(--hz-cream);border:2px solid var(--hz-ink);border-left-width:10px;border-left-color:var(--hz-ink);box-shadow:var(--hz-well-inset);cursor:pointer}
.hz-v2 .hz-armory-cell[data-rarity="common"]{border-left-color:var(--hz-rarity-common)}
.hz-v2 .hz-armory-cell[data-rarity="rare"]{border-left-color:var(--hz-rarity-rare)}
.hz-v2 .hz-armory-cell[data-rarity="epic"]{border-left-color:var(--hz-rarity-epic)}
.hz-v2 .hz-armory-cell[data-rarity="ultimate"]{border-left-color:var(--hz-rarity-ultimate)}
.hz-v2 .hz-armory-cell[data-selected="true"]{background:var(--hz-gold);outline:3px solid var(--hz-ink)}
.hz-v2 .hz-armory-cell:focus-visible,.hz-v2 .hz-armory-class:focus-within{outline:3px solid var(--hz-go);outline-offset:2px}
.hz-v2 .hz-armory-slotword{font:600 var(--hz-fs-11)/1 var(--hz-font-label);text-transform:var(--hz-label-case);opacity:.75}
.hz-v2 .hz-armory-itemname{font:600 var(--hz-fs-14)/1.2 var(--hz-font-body)}
.hz-v2 .hz-armory-class-group{display:flex;flex-wrap:wrap;gap:var(--hz-space-2);border:0;margin:0;padding:0}
.hz-v2 .hz-armory-class{display:inline-flex;align-items:center;min-height:44px;padding:6px 14px;font:600 var(--hz-fs-13)/1 var(--hz-font-label);background:var(--hz-cream);border:3px solid var(--hz-ink);cursor:pointer}
.hz-v2 .hz-armory-class[data-checked="true"]{background:var(--hz-gold)}
.hz-v2 .hz-armory-filters{display:flex;flex-wrap:wrap;gap:var(--hz-space-3);align-items:center}
.hz-v2 .hz-armory-filters label{display:flex;gap:var(--hz-space-1);align-items:center;font-size:var(--hz-fs-13)}
.hz-v2 .hz-armory-list{display:flex;flex-direction:column;gap:var(--hz-space-1);margin:0;padding:0;list-style:none;max-height:22em;overflow:auto}
.hz-v2 .hz-armory-rarity{display:inline-block;padding:0 8px;font:600 var(--hz-fs-11)/1.6 var(--hz-font-label);text-transform:var(--hz-label-case);color:var(--hz-ink);border:2px solid var(--hz-ink)}
.hz-v2 .hz-armory-rarity[data-rarity="common"]{background:var(--hz-rarity-common)}
.hz-v2 .hz-armory-rarity[data-rarity="rare"]{background:var(--hz-rarity-rare)}
.hz-v2 .hz-armory-rarity[data-rarity="epic"]{background:var(--hz-rarity-epic)}
.hz-v2 .hz-armory-rarity[data-rarity="ultimate"]{background:var(--hz-rarity-ultimate)}
.hz-v2 .hz-armory-count[data-over="true"]{font-weight:800}
.hz-v2 .hz-armory-card{display:flex;flex-direction:column;gap:var(--hz-space-2);padding:var(--hz-space-3);background:var(--hz-cream);border:3px solid var(--hz-ink);box-shadow:var(--hz-well-inset)}
.hz-v2 .hz-armory-card-head{display:flex;flex-wrap:wrap;align-items:center;gap:var(--hz-space-2);font:600 var(--hz-fs-20)/1.2 var(--hz-font-body)}
.hz-v2 .hz-armory-meta{margin:0;font-size:var(--hz-fs-13);opacity:.85}
.hz-v2 .hz-armory-lines{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:var(--hz-space-1)}
.hz-v2 .hz-armory-line{display:flex;flex-wrap:wrap;align-items:center;gap:var(--hz-space-2);font:500 var(--hz-fs-16)/1.3 var(--hz-font-body)}
.hz-v2 .hz-armory-line label{display:inline-flex;gap:var(--hz-space-1);align-items:center}
.hz-v2 .hz-armory-word{font-size:var(--hz-fs-13);opacity:.8}
.hz-v2 .hz-armory-next{opacity:.55}
.hz-v2 .hz-armory-actions{display:grid;grid-template-columns:repeat(auto-fit,minmax(13em,1fr));gap:var(--hz-space-2)}
.hz-v2 .hz-armory-action{display:flex;flex-direction:column;gap:2px}
.hz-v2 .hz-armory-reason,.hz-v2 .hz-armory-amount{font-size:var(--hz-fs-13)}
.hz-v2 .hz-armory-bar{display:flex;flex-wrap:wrap;gap:var(--hz-space-4);font-family:var(--hz-font-label);font-size:var(--hz-fs-13);font-variant-numeric:tabular-nums}
.hz-v2 .hz-armory-notice{display:flex;justify-content:center;min-height:44px;margin-top:var(--hz-space-3)}
@media (max-width:1100px){.hz-v2 .hz-armory-body{grid-template-columns:1fr}}
`;
