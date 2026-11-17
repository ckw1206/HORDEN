/**
 * `ui/settings/settings-css` — the panel's layout and its C9 rows (UI v2 §4 C8/C9, §5.3),
 * read from the `--hz-*` properties of `ui/root/ui-tokens`; no colour literal. The window,
 * toggle, slider, segmented, keycap and Later-shelf styles come from the kit (`WINDOW_CSS`).
 */

export const SETTINGS_CSS = `
.hz-settings-overlay.hz-v2{max-height:calc(100vh - 2 * var(--hz-safe));overflow:auto;pointer-events:auto}
.hz-v2.hz-settings{width:100%;max-width:960px;margin:0 auto;pointer-events:auto;text-align:left}
.hz-v2 .hz-settings-layout{display:grid;grid-template-columns:minmax(12em,18em) 1fr;grid-template-areas:"nav rows" "later rows";grid-template-rows:auto 1fr;gap:var(--hz-space-4);align-items:start}
.hz-v2 .hz-settings-nav{grid-area:nav}
.hz-v2 .hz-settings-rows{grid-area:rows}
.hz-v2 .hz-settings-later{grid-area:later}
.hz-v2 .hz-settings-caption{margin-left:auto;font:400 var(--hz-fs-11) var(--hz-font-label);letter-spacing:var(--hz-label-tracking);text-transform:uppercase}
.hz-v2 .hz-settings-nav{display:flex;flex-direction:column;gap:var(--hz-space-1)}
.hz-v2 .hz-settings-tab{min-height:44px;padding:8px 12px;text-align:left;font-family:var(--hz-font-label);font-size:var(--hz-fs-13);text-transform:var(--hz-label-case);letter-spacing:var(--hz-label-tracking);color:var(--hz-ink);background:transparent;border:3px solid transparent;border-radius:0;cursor:pointer}
.hz-v2 .hz-settings-tab[aria-current="true"]{background:var(--hz-gold);border-color:var(--hz-ink)}
.hz-v2 .hz-settings-tab:focus-visible{outline:3px solid var(--hz-go);outline-offset:2px}
.hz-v2 .hz-settings-rows{display:flex;flex-direction:column;gap:var(--hz-space-3);min-width:0}
.hz-v2 .hz-setting{display:flex;align-items:center;justify-content:space-between;gap:var(--hz-space-3);margin:0;padding:var(--hz-space-2) 0;border:0;border-bottom:2px dashed color-mix(in srgb,var(--hz-ink) 25%,transparent)}
.hz-v2 .hz-setting-text{display:flex;flex-direction:column;align-items:flex-start;gap:var(--hz-space-1);flex:1 1 12em;min-width:0}
.hz-v2 .hz-setting-slider{display:flex;align-items:center;gap:var(--hz-space-2)}
.hz-v2 .hz-setting-label{font:600 var(--hz-fs-16)/1.3 var(--hz-font-body)}
.hz-v2 .hz-setting[data-disabled="true"] .hz-seg{opacity:.5}
.hz-v2 .hz-setting-heading{margin:0;font-family:var(--hz-font-label);font-size:var(--hz-fs-13);text-transform:var(--hz-label-case);letter-spacing:var(--hz-label-tracking)}
.hz-v2 .hz-help{margin:0;font:italic var(--hz-fs-14)/1.35 var(--hz-font-flavour);opacity:.85}
.hz-v2 .hz-controls{display:flex;flex-direction:column;gap:var(--hz-space-2)}
.hz-v2 .hz-controls-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(16em,1fr));gap:var(--hz-space-1) var(--hz-space-3);margin:0}
.hz-v2 .hz-control-row{display:flex;justify-content:space-between;align-items:center;gap:var(--hz-space-2);font:500 var(--hz-fs-14)/1.3 var(--hz-font-body)}
.hz-v2 .hz-control-row dd{margin:0}
.hz-v2 .hz-settings .hz-later{margin-top:var(--hz-space-2)}
.hz-v2 .hz-settings-credits{margin:var(--hz-space-2) 0 0;font-size:var(--hz-fs-13);color:var(--hz-ink-soft)}
.hz-v2 .hz-settings .hz-later-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(18em,1fr))}
@media (max-width:720px){.hz-v2 .hz-settings-layout{grid-template-columns:1fr;grid-template-areas:"nav" "rows" "later"}.hz-v2 .hz-setting{flex-wrap:wrap}.hz-v2 .hz-settings-nav{flex-direction:row;flex-wrap:wrap}}
`;
