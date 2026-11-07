/**
 * `ui/hub/collection/collection-css` — the rules of `CreatureCollection`, read from the
 * `--hz-*` properties of the run UI stylesheet and the chip palette; no colour literal here.
 */

import { buildChipCss } from "./chip-palette";

export const COLLECTION_CSS = `
${buildChipCss()}
.hz-collection{display:flex;flex-wrap:wrap;justify-content:center;gap:16px;width:min(1040px,100%);margin:0;padding:0;list-style:none}
.hz-collection-card{display:flex;flex-direction:column;gap:10px;width:min(320px,100%);padding:16px;background:var(--hz-panel);border:3px solid var(--hz-edge);border-radius:16px}
.hz-collection-card[data-locked="true"]{background:var(--hz-hover)}
.hz-collection-head{display:flex;align-items:center;gap:12px}
.hz-silhouette{position:relative;display:inline-block;flex:none;width:64px;height:64px;background:var(--hz-chip-pale);border:3px solid var(--hz-edge);border-radius:50%;overflow:hidden}
.hz-silhouette[data-locked="true"]{filter:grayscale(1);opacity:.6}
.hz-silhouette-body{position:absolute;left:12px;right:12px;top:18px;bottom:8px;background:var(--hz-chip-body);border:3px solid var(--hz-edge);border-radius:50% 50% 40% 40%}
.hz-silhouette-ear{position:absolute;left:20px;right:20px;top:6px;height:14px;background:var(--hz-chip-accent);border:3px solid var(--hz-edge);border-radius:50%}
.hz-silhouette-belly{position:absolute;left:22px;right:22px;bottom:12px;height:14px;background:var(--hz-chip-pale);border-radius:50%}
.hz-collection-card summary{cursor:pointer;font-weight:800}
.hz-collection-card summary:focus-visible{outline:3px solid var(--hz-accent);outline-offset:2px}
`;
