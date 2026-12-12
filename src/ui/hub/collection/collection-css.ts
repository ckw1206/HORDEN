/**
 * `ui/hub/collection/collection-css` — the rules of `CreatureCollection`, read from the
 * `--hz-*` properties of the run UI stylesheet and the chip palette; no colour literal here.
 */

import { buildChipCss } from "./chip-palette";

export const COLLECTION_CSS = `
${buildChipCss()}
.hz-collection-card{display:flex;flex-direction:column;gap:10px;width:min(320px,100%);padding:16px;background:var(--hz-panel);border:3px solid var(--hz-edge);border-radius:16px}
.hz-collection-card[data-locked="true"]{background:var(--hz-hover)}
.hz-collection-head{display:flex;align-items:center;gap:12px}
.hz-silhouette{position:relative;display:inline-block;flex:none;width:64px;height:64px;background:var(--hz-chip-pale);border:3px solid var(--hz-edge);border-radius:50%;overflow:hidden}
.hz-silhouette[data-locked="true"]{filter:grayscale(1);opacity:.6}
.hz-silhouette-body{position:absolute;left:12px;right:12px;top:18px;bottom:8px;background:var(--hz-chip-body);border:3px solid var(--hz-edge);border-radius:50% 50% 40% 40%}
.hz-silhouette-ear{position:absolute;left:20px;right:20px;top:6px;height:14px;background:var(--hz-chip-accent);border:3px solid var(--hz-edge);border-radius:50%}
.hz-silhouette-belly{position:absolute;left:22px;right:22px;bottom:12px;height:14px;background:var(--hz-chip-pale);border-radius:50%}
.hz-collection-card summary{cursor:pointer;font-weight:800}
.hz-bestiary{display:flex;flex-direction:column;gap:var(--hz-space-2);margin-top:var(--hz-space-4)}
.hz-bestiary-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:var(--hz-space-2)}
.hz-bestiary-card{position:relative;display:flex;flex-direction:column;align-items:center;gap:6px;padding:8px;background:var(--hz-cream);border:3px solid var(--hz-ink);cursor:pointer;text-align:center;font:700 var(--hz-fs-11) var(--hz-font-ui);color:var(--hz-ink)}
.hz-bestiary-card[data-selected="true"]{background:var(--hz-gold)}
.hz-bestiary-card:focus-within{outline:3px solid var(--hz-go);outline-offset:2px}
.hz-bestiary-portrait{width:48px;height:48px;border:3px solid var(--hz-ink);border-radius:50%;background:var(--hz-boss)}
.hz-bestiary-card[data-seen="false"] .hz-bestiary-portrait{background:var(--hz-ink);opacity:.45}
.hz-bestiary-card[data-seen="false"] .hz-bestiary-name{color:var(--hz-ink-soft)}
.hz-bestiary-detail{display:flex;flex-direction:column;align-items:flex-start;gap:var(--hz-space-1);padding:var(--hz-space-2);background:var(--hz-cream);border:3px solid var(--hz-ink)}
.hz-bestiary-stats{display:flex;gap:var(--hz-space-4);margin:0}
.hz-bestiary-stats dt{font:700 var(--hz-fs-11) var(--hz-font-ui);color:var(--hz-ink-soft)}
.hz-bestiary-stats dd{margin:0;font:700 var(--hz-fs-13) var(--hz-font-ui)}
.hz-collection-card summary:focus-visible{outline:3px solid var(--hz-accent);outline-offset:2px}
`;
