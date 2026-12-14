/**
 * `ui/hub/armory/armory-css` — the Armory tab's rules (`08` §16.2), read from the `--hz-*`
 * properties; no colour literal. Rarity colours are the `--hz-rarity-*` tokens (`R-24.7`), used
 * as swatches and borders: the rarity word beside each is what carries the meaning. The window,
 * buttons, tags, toast and confirm dialog come from the kit (`WINDOW_CSS`). A glyph row reuses the
 * card's line and action rules; the ink chip's swatch is the ink token itself (`R-23.41`).
 */

export const ARMORY_CSS = `
.hz-v2.hz-armory{align-items:stretch;padding:var(--hz-space-5) max(4cqw,var(--hz-space-4))}
.hz-v2 .hz-armory-header{display:flex;flex-wrap:wrap;align-items:center;gap:var(--hz-space-2);width:100%;max-width:1280px;margin:0 auto var(--hz-space-3)}
.hz-v2 .hz-armory-title{margin:0 var(--hz-space-3) 0 0;font:600 var(--hz-fs-20)/1.2 var(--hz-font-ui);}
.hz-v2 .hz-armory-step{min-width:44px;padding:8px 12px}
.hz-v2 .hz-armory-bar{display:flex;flex-wrap:wrap;gap:var(--hz-space-3);margin:0 0 0 auto;font-family:var(--hz-font-ui);font-size:var(--hz-fs-13);font-variant-numeric:tabular-nums}
.hz-v2 .hz-armory-chip{display:inline-flex;align-items:center;gap:var(--hz-space-2);min-height:32px;padding:2px 10px;color:var(--hz-ink);background:var(--hz-cream);border:2px solid var(--hz-ink)}
.hz-v2 .hz-armory-chip i{display:inline-block;width:14px;height:14px;background:var(--hz-coin);border:2px solid var(--hz-ink);border-radius:50%}
.hz-v2 .hz-armory-chip[data-shape="diamond"] i{background:var(--hz-accent);border:0;border-radius:0;clip-path:polygon(50% 0,100% 50%,50% 100%,0 50%)}
.hz-v2 .hz-armory-chip[data-shape="round"] i{background:var(--hz-hp)}
.hz-v2 .hz-armory-chip[data-shape="ink"] i{background:var(--hz-ink);border-radius:50% 50% 50% 0}
.hz-v2 .hz-armory-body{display:grid;grid-template-columns:minmax(0,330fr) minmax(0,426fr) minmax(0,386fr);gap:var(--hz-space-4);width:100%;max-width:1280px;margin:0 auto;align-items:start}
.hz-v2 .hz-armory-label{font:600 var(--hz-fs-11)/1.2 var(--hz-font-ui);letter-spacing:.12em;color:var(--hz-ink-soft,var(--hz-ink));opacity:.8}
.hz-v2 .hz-armory-filter{display:flex;flex-direction:column;gap:3px}
.hz-v2 .hz-armory-filters{align-items:flex-end}
.hz-v2 .hz-armory-note{margin:var(--hz-space-3) 0 0;font-size:var(--hz-fs-12,12px);opacity:.8}
.hz-v2 .hz-armory-box{flex:none;width:10px;height:10px;border:2px solid var(--hz-ink)}
.hz-v2 .hz-armory-affix[data-selected="true"] .hz-armory-box{background:var(--hz-ink)}
.hz-v2 .hz-armory-val{margin-left:auto;font-variant-numeric:tabular-nums}
.hz-v2 .hz-armory-next{min-width:56px;text-align:right}
.hz-v2 .hz-armory-statname{flex:1;min-width:0;overflow-wrap:anywhere}
.hz-v2 .hz-armory-word{white-space:nowrap}
.hz-v2 .hz-armory-tags .hz-tag{white-space:nowrap}
.hz-v2 .hz-armory-stars{letter-spacing:.12em;color:var(--hz-ink);background:var(--hz-coin)}
.hz-v2 .hz-armory-stars[data-stars="0"]{background:transparent;opacity:.7}
.hz-v2 .hz-armory-doll{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--hz-space-2);margin:0;list-style:none}
.hz-v2 .hz-armory-row{display:flex;align-items:center;gap:var(--hz-space-2);width:100%;min-width:0;padding:0;text-align:left;font:500 var(--hz-fs-14)/1.2 var(--hz-font-ui);color:var(--hz-ink);background:transparent;border:0}
.hz-v2 .hz-armory-rowtext{display:flex;flex-direction:column;gap:2px;min-width:0}
.hz-v2 .hz-armory-empty{cursor:pointer;opacity:.6}
.hz-v2 .hz-armory-empty .hz-armory-tile{background:transparent;border-style:dashed;opacity:.55}
.hz-v2 .hz-armory-tile{position:relative;flex:none;display:inline-flex;align-items:center;justify-content:center;width:56px;height:56px;padding:0;color:var(--hz-ink);background:var(--hz-cream);border:3px solid var(--hz-ink);cursor:pointer}
.hz-v2 .hz-armory-tile[data-rarity="common"]{background:var(--hz-rarity-common)}
.hz-v2 .hz-armory-tile[data-rarity="rare"]{background:var(--hz-rarity-rare)}
.hz-v2 .hz-armory-tile[data-rarity="epic"]{background:var(--hz-rarity-epic)}
.hz-v2 .hz-armory-tile[data-rarity="ultimate"]{background:var(--hz-rarity-ultimate)}
.hz-v2 .hz-armory-tile[data-selected="true"]{outline:4px solid var(--hz-ink);outline-offset:2px}
.hz-v2 .hz-armory-tile[data-other-class="true"]{opacity:.7}
.hz-v2 .hz-armory-tile:focus-visible,.hz-v2 .hz-armory-empty:focus-visible,.hz-v2 .hz-armory-class:focus-within,.hz-v2 .hz-armory-affix:focus-within{outline:3px solid var(--hz-go);outline-offset:2px}
.hz-v2 .hz-armory-badge{position:absolute;right:0;bottom:0;padding:0 3px;font:600 var(--hz-fs-11)/1.3 var(--hz-font-ui);color:var(--hz-cream);background:var(--hz-ink)}
.hz-v2 .hz-armory-newpip{position:absolute;right:-4px;top:-4px;width:12px;height:12px;box-sizing:border-box;background:var(--hz-hp);border:2px solid var(--hz-ink);border-radius:50%}
.hz-v2 .hz-armory-corner{position:absolute;left:0;top:0;padding:0 4px;font:600 var(--hz-fs-11)/1.3 var(--hz-font-ui);color:var(--hz-ink);background:var(--hz-cream);border:2px solid var(--hz-ink)}
.hz-v2 .hz-armory-slotword{font:600 var(--hz-fs-11)/1 var(--hz-font-ui);opacity:.75}
.hz-v2 .hz-armory-itemname{font:600 var(--hz-fs-14)/1.2 var(--hz-font-ui);overflow-wrap:anywhere}
.hz-v2 .hz-armory-mark{font:500 var(--hz-fs-13)/1.2 var(--hz-font-ui)}
.hz-v2 .hz-armory-class-group{display:flex;flex-wrap:wrap;gap:0;border:3px solid var(--hz-ink);margin:0;padding:0;background:var(--hz-cream)}
.hz-v2 .hz-armory-class{display:inline-flex;align-items:center;min-height:44px;padding:6px 14px;font:600 var(--hz-fs-13)/1 var(--hz-font-ui);border-right:2px solid var(--hz-ink);cursor:pointer}
.hz-v2 .hz-armory-class:last-child{border-right:0}
.hz-v2 .hz-armory-class[data-checked="true"]{color:var(--hz-cream);background:var(--hz-ink)}
.hz-v2 .hz-armory-filters{display:flex;flex-wrap:wrap;gap:var(--hz-space-2);align-items:center}
.hz-v2 .hz-armory-filters .hz-btn[data-active="true"]{background:var(--hz-gold)}
.hz-v2 .hz-armory-grid{display:grid;grid-template-columns:repeat(6,56px);gap:var(--hz-space-2);margin:0;padding:4px;list-style:none;max-height:26em;overflow:auto}
.hz-v2 .hz-armory-rarity{display:inline-block;padding:0 8px;font:600 var(--hz-fs-11)/1.6 var(--hz-font-ui);color:var(--hz-ink);border:2px solid var(--hz-ink)}
.hz-v2 .hz-armory-rarity[data-rarity="common"]{background:var(--hz-rarity-common)}
.hz-v2 .hz-armory-rarity[data-rarity="rare"]{background:var(--hz-rarity-rare)}
.hz-v2 .hz-armory-rarity[data-rarity="epic"]{background:var(--hz-rarity-epic)}
.hz-v2 .hz-armory-rarity[data-rarity="ultimate"]{background:var(--hz-rarity-ultimate)}
.hz-v2 .hz-armory-count{margin-left:auto;font-variant-numeric:tabular-nums}
.hz-v2 .hz-armory-count[data-over="true"]{font-weight:800}
.hz-v2 .hz-armory-card{display:flex;flex-direction:column;gap:var(--hz-space-2)}
.hz-v2 .hz-armory-card-head{display:flex;flex-wrap:wrap;align-items:center;gap:var(--hz-space-2);padding:var(--hz-space-2) var(--hz-space-3);color:var(--hz-ink);background:var(--hz-cream);border:3px solid var(--hz-ink);font:700 var(--hz-fs-20)/1.2 var(--hz-font-ui)}
.hz-v2 .hz-armory-card-head[data-rarity="common"]{background:var(--hz-rarity-common)}
.hz-v2 .hz-armory-card-head[data-rarity="rare"]{background:var(--hz-rarity-rare)}
.hz-v2 .hz-armory-card-head[data-rarity="epic"]{background:var(--hz-rarity-epic)}
.hz-v2 .hz-armory-card-head[data-rarity="ultimate"]{background:var(--hz-rarity-ultimate)}
.hz-v2 .hz-armory-icon{display:inline-flex;align-items:center;justify-content:center;width:56px;height:56px;background:var(--hz-cream);border:3px solid var(--hz-ink)}
.hz-v2 .hz-armory-card-title{display:flex;flex-direction:column;flex:1;min-width:0}
.hz-v2 .hz-armory-card-sub{font:600 var(--hz-fs-14)/1.3 var(--hz-font-ui)}
.hz-v2 .hz-armory-card-sub .hz-armory-rarity{border:0;padding:0;background:transparent;font:inherit;text-transform:none}
.hz-v2 .hz-armory-tags{display:flex;flex-wrap:wrap;gap:var(--hz-space-1)}
.hz-v2 .hz-armory-meta{margin:0;font-size:var(--hz-fs-13);opacity:.85}
.hz-v2 .hz-armory-lines,.hz-v2 .hz-armory-affixes{display:flex;flex-direction:column;gap:var(--hz-space-1);margin:0}
.hz-v2 .hz-armory-line{display:flex;flex-wrap:nowrap;align-items:center;gap:var(--hz-space-2);margin:0;padding:4px 8px;font:500 var(--hz-fs-14)/1.3 var(--hz-font-ui);border:3px solid transparent}
.hz-v2 .hz-armory-affix{cursor:pointer;background:var(--hz-cream)}
.hz-v2 .hz-armory-affix[data-selected="true"]{border-color:var(--hz-ink);outline:2px solid var(--hz-ink);outline-offset:-6px;font-weight:700}
.hz-v2 .hz-armory-word{font-size:var(--hz-fs-13);opacity:.8}
.hz-v2 .hz-armory-next{opacity:.55}
.hz-v2 .hz-armory-actions{display:flex;flex-direction:column;gap:var(--hz-space-2)}
.hz-v2 .hz-armory-action .hz-btn{white-space:nowrap;min-height:44px;padding:0 12px;display:flex;align-items:center;justify-content:space-between;gap:var(--hz-space-3);width:100%}
.hz-v2 .hz-armory-action{display:flex;flex-direction:column;gap:2px}
.hz-v2 .hz-armory-reason{font-size:var(--hz-fs-13)}
.hz-v2 .hz-armory-amount{font-size:var(--hz-fs-11);letter-spacing:0;text-transform:none}
.hz-v2 .hz-armory-glyphs{display:flex;flex-direction:column;gap:var(--hz-space-2);margin:0;padding:0;list-style:none}
.hz-v2 .hz-armory-glyphs[data-scroll="true"]{max-height:24em;overflow:auto}
.hz-v2 .hz-armory-glyph{display:flex;flex-direction:column;gap:2px;padding:var(--hz-space-2);background:var(--hz-cream);border:2px solid var(--hz-ink)}
.hz-v2 .hz-armory-glyph-actions{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--hz-space-1);margin-top:var(--hz-space-1)}
.hz-v2 .hz-armory-glyph-actions .hz-btn{white-space:normal;min-height:44px}
.hz-v2 .hz-armory-inventory>.hz-window-bar{padding-block:0;padding-left:0}
.hz-v2 .hz-armory-tabs{display:flex;align-self:stretch}
.hz-v2 .hz-armory-tab{min-height:44px;padding:0 var(--hz-space-4);font-family:var(--hz-font-ui);font-size:var(--hz-fs-13);color:var(--hz-ink);background:transparent;border:0;border-right:3px solid var(--hz-ink);cursor:pointer}
.hz-v2 .hz-armory-tab[aria-selected="true"]{background:var(--hz-cream)}
.hz-v2 .hz-armory-tab:focus-visible{outline:3px solid var(--hz-go);outline-offset:-3px}
.hz-v2 .hz-armory-mats{display:grid;gap:var(--hz-space-1);margin:0;padding:0;list-style:none}
.hz-v2 .hz-armory-mats li{display:flex;align-items:center;justify-content:space-between;gap:var(--hz-space-2);min-height:44px}
.hz-v2 .hz-armory-batch{display:flex;flex-direction:column;gap:var(--hz-space-1);margin-top:var(--hz-space-3)}
.hz-v2 .hz-armory-notice{display:flex;justify-content:center;min-height:44px;margin-top:var(--hz-space-3)}
@media (max-width:1100px){.hz-v2 .hz-armory-chip[data-shape="ink"] i{background:var(--hz-ink);border-radius:50% 50% 50% 0}
.hz-v2 .hz-armory-body{grid-template-columns:1fr}}
`;
