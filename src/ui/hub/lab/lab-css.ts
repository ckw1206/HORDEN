/**
 * `ui/hub/lab/lab-css` — the Laboratory tab's rules (UI v2 §5.3), read from the `--hz-*`
 * properties; no colour literal. The window, buttons, tags, toast and notice come from the kit
 * (`WINDOW_CSS`); this file lays out the rows. The shell appends it beside `HUB_CSS`.
 */

export const LAB_CSS = `
.hz-v2.hz-lab{align-items:stretch;padding:var(--hz-space-5) max(8cqw,var(--hz-space-4))}
.hz-v2 .hz-lab-window{width:100%;max-width:1000px;margin:0 auto}
.hz-v2 .hz-lab-caption{margin-left:auto;font-size:var(--hz-fs-11)}
.hz-v2 .hz-lab-list{margin:0;padding:0;list-style:none;gap:0}
.hz-v2 .hz-lab-row{display:grid;grid-template-columns:auto minmax(12em,1fr) 120px 110px 250px;align-items:center;gap:var(--hz-space-4);padding:10px var(--hz-space-4);background:transparent;border-bottom:2px solid color-mix(in srgb,var(--hz-ink) 18%,transparent)}
.hz-v2 .hz-lab-row[data-primary="true"]{background:var(--hz-gold-pale)}
.hz-v2 .hz-lab-price{display:inline-flex;align-items:center;justify-content:flex-end;gap:var(--hz-space-2);text-align:right}
.hz-v2 .hz-lab-essence{display:inline-grid;place-items:center;width:20px;height:20px;box-sizing:border-box;background:var(--hz-accent);color:var(--hz-cream);border:2px solid var(--hz-ink)}
.hz-v2 .hz-slot{display:inline-grid;border-radius:0;place-items:center;width:52px;height:52px;background:var(--hz-sand);border:2px solid var(--hz-ink);font-family:var(--hz-font-label);font-size:var(--hz-fs-16)}
.hz-v2 .hz-lab-info{display:flex;flex-direction:column;gap:2px;min-width:0}
.hz-v2 .hz-lab-name{display:flex;flex-wrap:wrap;align-items:center;gap:var(--hz-space-2);font:600 17px/1.2 var(--hz-font-body)}
.hz-v2 .hz-lab-effect{font:400 13px/1.3 var(--hz-font-body);color:var(--hz-ink-soft)}
.hz-v2 .hz-lab-desc{font:italic var(--hz-fs-14)/1.3 var(--hz-font-flavour);opacity:.8}
.hz-v2 .hz-lab-level{display:flex;flex-direction:column;align-items:flex-end;gap:4px}
.hz-v2 .hz-pips{display:flex;gap:3px}
.hz-v2 .hz-pip{width:12px;height:12px;border:2px solid var(--hz-ink);background:var(--hz-cream)}
.hz-v2 .hz-pip[data-on="true"]{background:var(--hz-ink)}
.hz-v2 .hz-lab-num{font-family:var(--hz-font-label);font-size:11px;color:var(--hz-ink-soft);font-variant-numeric:tabular-nums;white-space:nowrap}
.hz-v2 .hz-lab-price.hz-lab-num{font-size:15px;color:var(--hz-ink)}
.hz-v2 .hz-lab-row .hz-btn[disabled]{font-size:11px}
.hz-v2 .hz-lab-row .hz-btn{width:250px;white-space:normal}
.hz-v2 .hz-lab-notice{display:flex;justify-content:center;min-height:44px;margin-top:var(--hz-space-3)}
.hz-v2 .hz-visually-hidden{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
@media (max-width:1000px){.hz-v2 .hz-lab-row{grid-template-columns:auto 1fr auto;}.hz-v2 .hz-lab-row .hz-btn{grid-column:1/-1;width:100%}}
`;
