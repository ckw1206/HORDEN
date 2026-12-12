/**
 * `ui/admin/admin-css` — the dev admin panel's stylesheet (`DECISIONS.md` D-541). It adds only
 * layout and density on top of the kit's window, button, toggle, tag and segmented classes
 * (`ui/root/kit/window-css`); every colour is a `--hz-*` token.
 */

import { buildUiCustomProperties, WINDOW_CSS } from "@/ui/root";

/** The tokens, for the overlay's own root (the run UI's `.hz-root` is not in this tree). */
const TOKENS = `.hz-admin-root{${buildUiCustomProperties()}}`;

const PANEL_CSS = `
.hz-admin-root{position:fixed;inset:0;z-index:2147483000;pointer-events:none;font:13px/1.3 var(--hz-font-ui,system-ui,sans-serif);color:var(--hz-ink)}
.hz-admin-root *{box-sizing:border-box}
.hz-admin-badge{position:fixed;top:8px;left:50%;transform:translateX(-50%);padding:4px 12px;background:var(--hz-danger);color:var(--hz-cream);border:3px solid var(--hz-ink);font-family:var(--hz-font-ui);letter-spacing:.08em;text-transform:uppercase;font-size:12px;box-shadow:var(--hz-shadow);pointer-events:none}
.hz-admin{position:fixed;top:0;bottom:0;width:min(440px,100vw);display:flex;flex-direction:column;pointer-events:auto;animation:none}
.hz-admin[data-dock="right"]{right:0}
.hz-admin[data-dock="left"]{left:0}
.hz-admin.hz-window{border-width:0 0 0 3px;overflow:hidden}
.hz-admin[data-dock="left"].hz-window{border-width:0 3px 0 0}
.hz-admin .hz-window-bar{flex-wrap:wrap;gap:6px}
.hz-admin .hz-window-title{font-size:13px}
.hz-admin .hz-btn,.hz-admin .hz-toggle{min-height:28px;min-width:0;padding:3px 10px;font-size:12px}
.hz-admin .hz-seg button{min-height:28px;min-width:0;padding:3px 10px;font-size:12px}
.hz-admin .hz-seg{display:flex;flex-wrap:nowrap;gap:3px}
.hz-admin .hz-seg button{flex:1 1 0;padding:3px 4px}
.hz-admin .hz-seg button[aria-selected="true"]{background:var(--hz-ink);color:var(--hz-cream)}
.hz-admin .hz-key{min-width:0}
.hz-admin-scroll{flex:1;overflow:auto;padding:8px 10px;display:flex;flex-direction:column;gap:8px;background:var(--hz-cream)}
.hz-admin-bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:6px 10px;background:var(--hz-sand);border-bottom:2px solid var(--hz-ink)}
.hz-admin-search{flex:1 1 140px;min-width:0;min-height:28px;padding:3px 8px;font:inherit;color:var(--hz-ink);background:var(--hz-cream);border:2px solid var(--hz-ink)}
.hz-admin-section{border:2px solid var(--hz-ink);background:var(--hz-cream)}
.hz-admin-section>h2{margin:0;font:inherit}
.hz-admin-section>h2>button{width:100%;display:flex;justify-content:space-between;align-items:center;gap:8px;padding:5px 8px;font-family:var(--hz-font-ui);text-transform:uppercase;letter-spacing:.06em;font-size:12px;color:var(--hz-ink);background:var(--hz-bar);border:0;cursor:pointer;text-align:left}
.hz-admin-section>h2>button:focus-visible{outline:3px solid var(--hz-go);outline-offset:-3px}
.hz-admin-body{padding:6px 8px;display:flex;flex-direction:column;gap:4px}
.hz-admin-sub{margin:6px 0 2px;font-family:var(--hz-font-ui);font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:var(--hz-ink-soft)}
.hz-admin-row{display:grid;grid-template-columns:1fr auto;gap:2px 8px;align-items:center;padding:3px 0;border-bottom:1px dotted var(--hz-track)}
.hz-admin-row[data-changed="true"]{background:var(--hz-gold-pale)}
.hz-admin-row .name{min-width:0}
.hz-admin-row .meta{display:flex;gap:4px;flex-wrap:wrap;font-size:11px;color:var(--hz-ink-soft)}
.hz-admin-field{display:flex;gap:4px;align-items:center}
.hz-admin-num{width:84px;min-height:26px;padding:2px 6px;font:inherit;font-variant-numeric:tabular-nums;color:var(--hz-ink);background:var(--hz-cream);border:2px solid var(--hz-ink)}
.hz-admin-num:focus-visible,.hz-admin-search:focus-visible,.hz-admin select:focus-visible{outline:3px solid var(--hz-go);outline-offset:1px}
.hz-admin select{min-height:26px;font:inherit;color:var(--hz-ink);background:var(--hz-cream);border:2px solid var(--hz-ink);max-width:170px}
.hz-admin-grid{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
.hz-admin-readout{display:grid;grid-template-columns:repeat(2,1fr);gap:2px 12px;font-variant-numeric:tabular-nums}
.hz-admin-readout dt{color:var(--hz-ink-soft)}
.hz-admin-readout dd{margin:0;text-align:right}
.hz-admin-meter{height:8px;background:var(--hz-track);border:1px solid var(--hz-ink)}
.hz-admin-meter>span{display:block;height:100%;background:var(--hz-go)}
.hz-admin-meter[data-warn="true"]>span{background:var(--hz-danger)}
.hz-admin-log{margin:0;padding:0;list-style:none;font-size:11px;max-height:140px;overflow:auto}
.hz-admin-diff{width:100%;border-collapse:collapse;font-size:11px;font-variant-numeric:tabular-nums}
.hz-admin-diff th,.hz-admin-diff td{text-align:left;padding:2px 4px;border-bottom:1px dotted var(--hz-track)}
.hz-admin .hz-tag{padding:0 6px;font-size:10px}
.hz-admin .hz-tag[data-effect="next spawn"]{background:var(--hz-sand)}
.hz-admin .hz-tag[data-effect="next run"]{background:var(--hz-gold-pale)}
.hz-admin .hz-tag[data-pending="true"]{border-color:var(--hz-danger)}
`;

/** Everything the panel needs, as one stylesheet. */
export const ADMIN_CSS = `${WINDOW_CSS}${TOKENS}${PANEL_CSS}`;
