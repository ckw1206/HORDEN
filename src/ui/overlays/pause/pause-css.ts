/**
 * `ui/overlays/pause/pause-css` — the pause menu's two windows (UI v2 §5.6), read from the
 * `--hz-*` properties of `ui/root/ui-tokens`; no colour literal. While Settings is open it takes
 * the inspector's place as its own window beside the Pause window (`08` §4.5).
 */

export const PAUSE_CSS = `
.hz-pause.hz-v2{position:fixed;inset:0;background:var(--hz-scrim);container-type:inline-size;color:var(--hz-ink)}
.hz-pause .hz-pause-main{position:absolute;left:6cqw;top:6cqw;width:max(260px,28cqw);max-height:calc(100% - 12cqw);overflow:hidden}
.hz-pause .hz-pause-main>.hz-window-bar,.hz-pause .hz-pause-inspector>.hz-window-bar,.hz-pause .hz-pause-settings>.hz-window-bar{flex:none}
.hz-pause .hz-pause-main>.hz-window-body,.hz-pause .hz-pause-inspector>.hz-window-body,.hz-pause .hz-pause-settings>.hz-window-body{flex:1 1 auto;min-height:0;overflow:auto}
.hz-pause .hz-pause-inspector,.hz-pause .hz-pause-settings{position:absolute;left:38cqw;right:6cqw;top:6cqw;bottom:6cqw;overflow:hidden}
.hz-pause .hz-pause-settings{overflow:auto}
.hz-pause-header{display:flex;gap:var(--hz-space-4);margin:0}
.hz-pause .hz-pause-inspector>.hz-window-bar{padding:0;gap:0}
.hz-pause-header .hz-stat{border:0;padding:0;display:flex;flex-direction:column;gap:var(--hz-space-1)}
.hz-pause-header .hz-stat dd{font-size:var(--hz-fs-14)}
.hz-pause .hz-stat{margin:0}
.hz-pause .hz-stat dt{font-family:var(--hz-font-ui);font-size:var(--hz-fs-11);}
.hz-pause .hz-stat dd{margin:0;font-family:var(--hz-font-ui);font-size:var(--hz-fs-16);font-variant-numeric:tabular-nums}
.hz-pause-buttons{display:flex;flex-direction:column;gap:var(--hz-space-3)}
.hz-pause-buttons .hz-btn{justify-content:space-between;padding:0 14px}
.hz-pause-tab{align-self:stretch;min-height:44px;padding:0 var(--hz-space-4);font-family:var(--hz-font-ui);font-size:var(--hz-fs-13);color:var(--hz-ink);background:transparent;border:0;border-right:3px solid var(--hz-ink);cursor:pointer}
.hz-pause-tab[aria-selected="true"]{background:var(--hz-cream)}
.hz-pause-tab:focus-visible{outline:3px solid var(--hz-go);outline-offset:-3px}
.hz-pause-sub{margin:0;font-family:var(--hz-font-ui);font-size:var(--hz-fs-13);}
.hz-pause-actives,.hz-pause-chips{display:flex;flex-direction:column;gap:var(--hz-space-1);margin:0;padding:0;list-style:none}
.hz-pause-chips{flex-direction:row;flex-wrap:wrap}
.hz-pause-icon{flex:none;display:grid;place-items:center;width:48px;height:48px;box-sizing:border-box;color:var(--hz-ink);background:var(--hz-sand);border:3px solid var(--hz-ink);box-shadow:var(--hz-well-inset)}
.hz-pause-name{flex:1}
.hz-pause-active{display:flex;min-height:44px;align-items:center;justify-content:space-between;gap:var(--hz-space-3);padding:var(--hz-space-2) 0;background:transparent;border:0;border-bottom:2px dashed var(--hz-track)}
.hz-pause-name{font-weight:800}
.hz-pause-stats-row{display:flex;flex-wrap:wrap;gap:var(--hz-space-1);margin:4px 0 0;padding:0;list-style:none;font-family:var(--hz-font-ui);font-size:var(--hz-fs-11);font-weight:700}
.hz-pause-effect{display:block;margin:2px 0 0;padding:0;list-style:none;font-weight:600;font-family:var(--hz-font-ui);font-size:var(--hz-fs-11);line-height:1.35;color:var(--hz-ink)}
.hz-pause-level{font-family:var(--hz-font-ui);font-size:var(--hz-fs-11);}
.hz-pause-none{margin:0;font-family:var(--hz-font-ui)}
.hz-pause-build{display:flex;flex-direction:column;gap:var(--hz-space-3)}
.hz-pause-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:var(--hz-space-3);margin:0}
.hz-pause-confirm-scrim{position:absolute;inset:0;display:grid;place-items:center;background:var(--hz-scrim)}
.hz-pause .hz-confirm{width:min(420px,90%)}
.hz-pause-active:focus-visible{outline:3px solid var(--hz-go);outline-offset:2px}
.hz-settings-overlay{display:flex;flex-direction:column;gap:14px;margin-top:8px}
.hz-controls{padding:12px 16px;background:var(--hz-white);border:3px solid var(--hz-edge);border-radius:16px}
.hz-controls kbd{font:inherit;font-weight:800;padding:1px 8px;border:2px solid var(--hz-ink);border-radius:8px}
`;
