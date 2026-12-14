/**
 * `ui/settings/settings-css` — the panel's layout and its C9 rows (UI v2 §4 C8/C9, §5.3),
 * read from the `--hz-*` properties of `ui/root/ui-tokens`; no colour literal. The window,
 * toggle, slider, segmented, keycap styles come from the kit (`WINDOW_CSS`).
 * The panel is its own size container, so it stacks by the width it is given in any host (the
 * hub tab or the window over Pause), not by the viewport (`08` §4.5).
 */

export const SETTINGS_CSS = `
.hz-settings-overlay.hz-v2{max-height:calc(100vh - 2 * var(--hz-safe));overflow:auto;pointer-events:auto}
.hz-v2.hz-settings{width:100%;max-width:960px;margin:0 auto;pointer-events:auto;text-align:left;container:hz-settings/inline-size}
.hz-v2.hz-tab .hz-settings,.hz-v2 .hz-tab .hz-settings{max-width:1184px}
.hz-v2 .hz-settings-layout{display:grid;grid-template-columns:minmax(12em,230px) 1fr;grid-template-areas:"nav rows";grid-template-rows:auto 1fr;gap:var(--hz-space-3) var(--hz-space-5);align-items:start}
.hz-v2 .hz-settings-nav{grid-area:nav}
.hz-v2 .hz-settings-rows{grid-area:rows}
.hz-v2 .hz-settings-caption{margin-left:auto;font:700 var(--hz-fs-11) var(--hz-font-ui)}
.hz-v2 .hz-settings-nav{display:flex;flex-direction:column;gap:var(--hz-space-2)}
.hz-v2 .hz-settings-tab{min-height:44px;padding:8px 12px;text-align:left;font-family:var(--hz-font-ui);font-size:var(--hz-fs-13);color:var(--hz-ink);background:var(--hz-cream);border:3px solid var(--hz-ink);border-radius:0;cursor:pointer}
.hz-v2 .hz-settings-tab[aria-current="true"]{background:var(--hz-gold);border-color:var(--hz-ink)}
.hz-v2 .hz-settings-tab:focus-visible{outline:3px solid var(--hz-go);outline-offset:2px}
.hz-v2 .hz-settings-rows{display:flex;flex-direction:column;gap:0;min-width:0}
.hz-v2 .hz-settings-group{margin:var(--hz-space-3) 0 var(--hz-space-1);font:700 var(--hz-fs-13) var(--hz-font-ui);color:var(--hz-ink-soft)}
.hz-v2 .hz-setting{display:grid;grid-template-columns:minmax(0,220px) 1fr;align-items:center;justify-items:start;gap:var(--hz-space-3);margin:0;padding:var(--hz-space-2) 0;border:0;border-bottom:2px solid color-mix(in srgb,var(--hz-ink) 14%,transparent)}
.hz-v2 .hz-setting-text{display:flex;flex-wrap:wrap;align-items:center;gap:var(--hz-space-1) var(--hz-space-2);min-width:0}
.hz-v2 .hz-setting-text .hz-help{flex-basis:100%}
.hz-v2 .hz-setting-slider{display:flex;align-items:center;gap:var(--hz-space-2)}
.hz-v2 .hz-setting-label{font:600 var(--hz-fs-16)/1.3 var(--hz-font-ui)}
.hz-v2 .hz-setting .hz-tag{background:var(--hz-sand);font-size:10px}
.hz-v2 .hz-settings .hz-slider{width:260px}
.hz-v2 .hz-setting[data-disabled="true"] .hz-seg{opacity:.5}
.hz-v2 .hz-setting-heading{margin:0;font-family:var(--hz-font-ui);font-size:var(--hz-fs-13);}
.hz-v2 .hz-help{margin:0;font:400 12px/1.35 var(--hz-font-ui);color:var(--hz-ink-soft)}
.hz-v2 .hz-controls{display:flex;flex-direction:column;gap:var(--hz-space-2)}
.hz-v2 .hz-controls-list{display:flex;flex-direction:column;gap:var(--hz-space-1);margin:0}
.hz-v2 .hz-control-row{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr) minmax(0,1fr);align-items:center;gap:var(--hz-space-2);font:500 var(--hz-fs-14)/1.3 var(--hz-font-ui)}
.hz-v2 .hz-control-row dd{margin:0;display:flex;flex-wrap:wrap;align-items:center;gap:4px}
.hz-v2 .hz-control-head{color:var(--hz-ink-soft)}
.hz-v2 .hz-pad-info .hz-control-row{grid-template-columns:minmax(0,1fr) minmax(0,2fr)}
.hz-v2 .hz-rebind{display:flex;flex-direction:column;gap:var(--hz-space-1)}
.hz-v2 .hz-rebind-list{display:flex;flex-direction:column;gap:var(--hz-space-1);margin:0;padding:0;list-style:none}
.hz-v2 .hz-rebind-row{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr) minmax(0,1.4fr);align-items:center;gap:var(--hz-space-2);font:500 var(--hz-fs-14)/1.3 var(--hz-font-ui)}
.hz-v2 .hz-rebind-foot{display:flex;align-items:center;gap:var(--hz-space-2);flex-wrap:wrap}
.hz-v2 .hz-pad-info dd{overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
.hz-v2 .hz-settings .hz-toggle{display:inline-flex;align-items:center;gap:var(--hz-space-2);min-width:0;padding:0 4px;background:transparent;border:0;font-size:var(--hz-fs-11)}
.hz-v2 .hz-settings .hz-toggle::before{content:"";flex:none;box-sizing:content-box;width:44px;height:24px;border:3px solid var(--hz-ink);background:linear-gradient(var(--hz-cream),var(--hz-cream)) 4px 4px/16px 16px no-repeat,linear-gradient(var(--hz-ink),var(--hz-ink)) 2px 2px/20px 20px no-repeat var(--hz-sand)}
.hz-v2 .hz-settings .hz-toggle[aria-pressed="true"]::before{background:linear-gradient(var(--hz-ink),var(--hz-ink)) 22px 2px/20px 20px no-repeat var(--hz-go)}
.hz-v2 .hz-settings .hz-later{padding:var(--hz-space-2) var(--hz-space-3);opacity:.85}
.hz-v2 .hz-settings .hz-later-list{gap:2px}
.hz-v2 .hz-settings .hz-later-item{min-height:0;padding:0;font-size:12px}
.hz-v2 .hz-settings .hz-later{margin-top:var(--hz-space-2)}
.hz-v2 .hz-settings .hz-confirm{margin-top:var(--hz-space-3)}
.hz-v2 .hz-settings-credits{margin:var(--hz-space-2) 0 0;font-size:var(--hz-fs-13);color:var(--hz-ink-soft)}
.hz-v2 .hz-settings .hz-seg{max-width:100%;flex-wrap:wrap}
.hz-v2 .hz-coop-scrim{position:fixed;inset:0;z-index:50;display:flex;align-items:center;justify-content:center;padding:var(--hz-space-4);background:color-mix(in srgb,var(--hz-ink) 55%,transparent)}
.hz-v2 .hz-coop{width:min(560px,100%);max-height:100%;overflow:auto}
.hz-v2 .hz-coop .hz-window-bar .hz-btn{margin-left:auto}
.hz-v2 .hz-coop-field{display:flex;flex-wrap:wrap;align-items:center;gap:var(--hz-space-2);margin:var(--hz-space-2) 0}
.hz-v2 .hz-coop-join-row,.hz-v2 .hz-coop-actions{display:flex;flex-wrap:wrap;gap:var(--hz-space-2);align-items:center;margin:var(--hz-space-2) 0}
.hz-v2 .hz-coop-code{text-transform:uppercase;letter-spacing:.15em;max-width:160px}
.hz-v2 .hz-coop-codebox{margin:0;font:900 var(--hz-fs-24,1.5rem)/1.2 var(--hz-font-ui);letter-spacing:.25em;color:var(--hz-ink);user-select:all}
.hz-v2 .hz-coop-members{list-style:none;margin:var(--hz-space-2) 0;padding:0;display:flex;flex-direction:column;gap:var(--hz-space-1,4px)}
.hz-v2 .hz-coop-member{display:flex;align-items:center;gap:var(--hz-space-2);padding:6px 10px;border:var(--hz-line-1) solid var(--hz-earth);border-radius:var(--hz-radius-sm);background:var(--hz-cream);font:500 var(--hz-fs-14) var(--hz-font-ui)}
.hz-v2 .hz-coop-member[data-ready="true"]{border-color:var(--hz-ink);font-weight:700}
.hz-v2 .hz-coop-member[data-empty="true"]{opacity:.6}
.hz-v2 .hz-coop-slot{font-weight:900;min-width:1.5em}
.hz-v2 .hz-coop-name{flex:1;display:flex;gap:var(--hz-space-2);align-items:center}
.hz-v2 .hz-coop-tag{font-size:var(--hz-fs-12,.75rem);padding:0 6px;border:var(--hz-line-1) solid var(--hz-ink);border-radius:var(--hz-radius-sm);background:var(--hz-gold-light)}
.hz-v2 .hz-coop-message{display:flex;gap:var(--hz-space-2);align-items:center;justify-content:space-between;padding:var(--hz-space-2);border:var(--hz-line-2) solid var(--hz-ink);border-radius:var(--hz-radius-sm);background:var(--hz-gold-light)}
.hz-v2 .hz-social-list{list-style:none;margin:var(--hz-space-2) 0;padding:0;display:flex;flex-direction:column;gap:var(--hz-space-1,4px)}
.hz-v2 .hz-social-row{display:flex;flex-wrap:wrap;align-items:center;gap:var(--hz-space-2);padding:6px 10px;border:var(--hz-line-1) solid var(--hz-earth);border-radius:var(--hz-radius-sm);background:var(--hz-cream);font:500 var(--hz-fs-14) var(--hz-font-ui)}
.hz-v2 .hz-social-dot{width:12px;height:12px;border-radius:50%;border:var(--hz-line-1) solid var(--hz-ink);background:var(--hz-cream);flex:none}
.hz-v2 .hz-social-dot[data-presence="online"]{background:var(--hz-gold-light)}
.hz-v2 .hz-social-dot[data-presence="in-lobby"],.hz-v2 .hz-social-dot[data-presence="in-run"]{background:var(--hz-ink)}
.hz-v2 .hz-social-name{flex:1;min-width:8em;display:flex;flex-direction:column;font-weight:700}
.hz-v2 .hz-social-note{font-weight:500;font-size:var(--hz-fs-12,.75rem);opacity:.75}
.hz-v2 .hz-social-actions{display:flex;flex-wrap:wrap;gap:var(--hz-space-2)}
.hz-v2 .hz-social-toast{position:fixed;right:var(--hz-space-4);bottom:var(--hz-space-4);z-index:60;display:flex;flex-wrap:wrap;gap:var(--hz-space-2);align-items:center;max-width:min(420px,calc(100vw - 2 * var(--hz-space-4)));padding:var(--hz-space-2) var(--hz-space-3,12px);border:var(--hz-line-2) solid var(--hz-ink);border-radius:var(--hz-radius-sm);background:var(--hz-gold-light);font:700 var(--hz-fs-14) var(--hz-font-ui)}
.hz-v2 .hz-social-badge{margin-left:var(--hz-space-2);min-width:1.4em;padding:0 6px;border:var(--hz-line-1) solid var(--hz-ink);border-radius:999px;background:var(--hz-gold-light);font-weight:900}
.hz-v2 .hz-friends .hz-social-scroll{max-height:min(46vh,360px);overflow:auto;padding-right:2px}
.hz-v2 .hz-social-group{margin:var(--hz-space-2) 0 0;font:700 var(--hz-fs-12,.75rem)/1.4 var(--hz-font-ui);letter-spacing:.06em;text-transform:uppercase;color:var(--hz-ink-soft)}
.hz-v2 .hz-social-row[data-presence="offline"] .hz-social-name{opacity:.7}
.hz-v2 .hz-social-more{position:relative}
.hz-v2 .hz-social-more>summary{list-style:none}
.hz-v2 .hz-social-more>summary::-webkit-details-marker{display:none}
.hz-v2 .hz-social-menu{position:absolute;right:0;top:calc(100% + 4px);z-index:5;display:flex;flex-direction:column;gap:var(--hz-space-2);padding:var(--hz-space-2);min-width:9em}
.hz-v2 .hz-social-online{display:inline-flex;align-items:center;gap:6px;font:700 var(--hz-fs-12,.75rem) var(--hz-font-ui)}
.hz-v2 .hz-social-foot{margin-top:var(--hz-space-3,12px);padding-top:var(--hz-space-2);border-top:var(--hz-line-1) dashed var(--hz-earth)}
.hz-v2 .hz-social-foot .hz-coop-join-row{margin:4px 0}
.hz-v2 .hz-social-me{display:flex;flex-wrap:wrap;gap:var(--hz-space-2) var(--hz-space-3,12px);align-items:center;margin:var(--hz-space-2) 0 0;font:500 var(--hz-fs-12,.75rem)/1.4 var(--hz-font-ui)}
.hz-v2 .hz-social-code{font-weight:900;letter-spacing:.12em;font-variant-numeric:tabular-nums;user-select:all}
.hz-v2 .hz-social-link{min-height:24px;padding:0 4px;border:0;background:none;color:var(--hz-ink);font:700 var(--hz-fs-12,.75rem) var(--hz-font-ui);text-decoration:underline;cursor:pointer}
.hz-v2 .hz-social-link:disabled{opacity:.5;cursor:default}
.hz-v2 .hz-social-link:focus-visible{outline:3px solid var(--hz-ink);outline-offset:2px}
.hz-v2 .hz-social-fine{margin:4px 0 0;font:500 var(--hz-fs-12,.75rem)/1.4 var(--hz-font-ui);opacity:.75}
.hz-v2 .hz-social-convo-head{display:flex;flex-wrap:wrap;gap:var(--hz-space-2);align-items:center;justify-content:space-between}
.hz-v2 .hz-social-convo .hz-chat-log{max-height:min(44vh,340px)}
.hz-v2 .hz-notify{position:relative;display:inline-block;align-self:center}
.hz-v2 .hz-notify-btn{position:relative}
.hz-v2 .hz-notify-count{position:absolute;top:-7px;right:-7px;box-sizing:border-box;min-width:22px;height:22px;padding:0 5px;border:2px solid var(--hz-ink);border-radius:999px;background:var(--hz-hp);color:var(--hz-cream);font:900 var(--hz-fs-12,.75rem)/18px var(--hz-font-ui);text-align:center;font-variant-numeric:tabular-nums;text-shadow:0 1px 0 var(--hz-ink),1px 0 0 var(--hz-ink),-1px 0 0 var(--hz-ink),0 -1px 0 var(--hz-ink)}
.hz-v2 .hz-notify-menu{position:absolute;top:calc(100% + 8px);right:0;z-index:30;width:min(380px,calc(100vw - 2 * var(--hz-space-4)));max-height:min(70vh,520px);overflow:auto}
.hz-v2 .hz-notify-menu .hz-window-bar .hz-btn{margin-left:auto}
.hz-v2 .hz-notify-empty{margin:var(--hz-space-3,12px)}
.hz-v2 .hz-notify-list{list-style:none;margin:0;padding:var(--hz-space-2);display:flex;flex-direction:column;gap:var(--hz-space-2)}
.hz-v2 .hz-notify-item{display:grid;grid-template-columns:auto 1fr auto;gap:4px var(--hz-space-2);align-items:start;padding:8px 10px;border:var(--hz-line-1) solid var(--hz-earth);border-radius:var(--hz-radius-sm);background:var(--hz-cream);font:500 var(--hz-fs-14)/1.35 var(--hz-font-ui)}
.hz-v2 .hz-notify-item[data-kind="notice-new"]{border-color:var(--hz-ink);background:var(--hz-warm)}
.hz-v2 .hz-notify-tile{background:var(--hz-gold-light)}
.hz-v2 .hz-notify-tile[data-kind="notice"],.hz-v2 .hz-notify-tile[data-kind="notice-new"]{background:var(--hz-warm)}
.hz-v2 .hz-notify-text{display:flex;flex-direction:column;min-width:0;overflow-wrap:anywhere}
.hz-v2 .hz-notify-title{font-weight:700}
.hz-v2 .hz-notify-body{font-size:var(--hz-fs-12,.75rem);opacity:.8;white-space:pre-wrap}
.hz-v2 .hz-notify-time{font-size:var(--hz-fs-12,.75rem);opacity:.7;font-variant-numeric:tabular-nums;white-space:nowrap}
.hz-v2 .hz-notify-actions{grid-column:2 / -1;display:flex;flex-wrap:wrap;gap:var(--hz-space-2)}
.hz-v2 .hz-chat-head{display:flex;flex-wrap:wrap;gap:var(--hz-space-2);align-items:center;justify-content:space-between}
.hz-v2 .hz-chat-log{list-style:none;margin:var(--hz-space-2) 0;padding:6px 8px;max-height:200px;overflow:auto;display:flex;flex-direction:column;gap:4px;border:var(--hz-line-1) solid var(--hz-earth);border-radius:var(--hz-radius-sm);background:var(--hz-cream);font:500 var(--hz-fs-14) var(--hz-font-ui)}
.hz-v2 .hz-chat-line{display:flex;flex-wrap:wrap;gap:6px;align-items:baseline;overflow-wrap:anywhere}
.hz-v2 .hz-chat-name{font-weight:900}
.hz-v2 .hz-chat-line[data-mine="true"] .hz-chat-name{opacity:.7}
.hz-v2 .hz-chat-body{white-space:pre-wrap}
.hz-v2 .hz-chat-actions{margin-left:auto}
.hz-v2 .hz-chat-actions[open]{flex-basis:100%;display:flex;flex-wrap:wrap;gap:var(--hz-space-2)}
.hz-v2 .hz-chat-actions summary{cursor:pointer;min-width:44px;min-height:24px;text-align:center}
.hz-v2 .hz-chat-composer{display:flex;flex-wrap:wrap;gap:var(--hz-space-2);align-items:center;margin:var(--hz-space-2) 0}
.hz-v2 .hz-chat-label{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
.hz-v2 .hz-chat-input{flex:1;min-width:10em;max-width:none}
.hz-v2 .hz-chat-counter{font-size:var(--hz-fs-12,.75rem);opacity:.7}
.hz-v2 .hz-chat-overlay{position:absolute;left:var(--hz-space-4);bottom:120px;z-index:20;width:min(420px,60vw);pointer-events:none;color:var(--hz-ink)}
.hz-v2 .hz-chat-overlay[data-open="true"]{pointer-events:auto}
.hz-v2 .hz-chat-overlay .hz-chat-log{max-height:none;overflow:hidden;background:color-mix(in srgb,var(--hz-cream) 85%,transparent)}
.hz-v2 .hz-chat-overlay .hz-chat-log:empty{display:none}
.hz-v2 .hz-chat-hint{margin:0;font-size:var(--hz-fs-12,.75rem);opacity:.6}
.hz-v2 .hz-lb-input{box-sizing:border-box;width:100%;max-width:260px;min-height:44px;padding:6px 10px;font:500 var(--hz-fs-16)/1.3 var(--hz-font-ui);color:var(--hz-ink);background:var(--hz-cream);border:var(--hz-line-1) solid var(--hz-earth);border-radius:var(--hz-radius-sm)}
.hz-v2 .hz-lb-input:focus-visible{outline:3px solid var(--hz-ink);outline-offset:2px}
.hz-v2 .hz-lb-table{width:100%;margin:var(--hz-space-2) 0;border-collapse:collapse;font:500 var(--hz-fs-14)/1.3 var(--hz-font-ui);font-variant-numeric:tabular-nums}
.hz-v2 .hz-lb-table th{text-align:left;color:var(--hz-ink-soft);font-weight:600;padding:4px 8px;border-bottom:2px solid color-mix(in srgb,var(--hz-ink) 30%,transparent)}
.hz-v2 .hz-lb-table td{padding:4px 8px;border-bottom:1px solid color-mix(in srgb,var(--hz-ink) 14%,transparent)}
.hz-v2 .hz-lb-table tr[data-me] td{background:color-mix(in srgb,var(--hz-go) 22%,transparent);font-weight:700}
.hz-v2 .hz-lb-list{margin:var(--hz-space-1) 0;padding-left:var(--hz-space-3);font:400 var(--hz-fs-14)/1.5 var(--hz-font-ui)}
.hz-v2 .hz-lb-list li[data-status="verified"]{color:var(--hz-ink)}
.hz-v2 .hz-lb-list li[data-status="rejected"],.hz-v2 .hz-lb-list li[data-status="error"]{color:var(--hz-ink-soft)}
@container hz-settings (max-width:720px){.hz-v2 .hz-settings-layout{grid-template-columns:minmax(0,1fr);grid-template-areas:"nav" "rows" "later"}.hz-v2 .hz-setting{grid-template-columns:minmax(0,1fr)}.hz-v2 .hz-settings-nav{flex-direction:row;flex-wrap:wrap}.hz-v2 .hz-setting-slider{justify-self:stretch}.hz-v2 .hz-settings .hz-slider{flex:1;width:auto;min-width:0}}
`;
