/**
 * `ui/start/start-css` — the rules of `Start` and the Boot body inside its window (UI v2 §5.1),
 * read from the `--hz-*` properties of the run UI stylesheet; no colour literal. The meadow band is
 * flat until the living title scene (UI v2 F8) is decided.
 */

export const START_CSS = `
.hz-v2.hz-start{position:relative;min-height:100%;padding:56px 77px 16px;background:linear-gradient(var(--hz-meadow-edge) 0 4px,var(--hz-go) 4px) left bottom/100% 300px no-repeat,var(--hz-ground);color:var(--hz-ink);display:grid;grid-template-columns:minmax(0,460px) minmax(0,1fr);grid-template-rows:auto 1fr auto;column-gap:var(--hz-space-5);row-gap:52px}
.hz-v2 .hz-start-title{grid-column:1/-1;display:flex;flex-direction:column;gap:var(--hz-space-2)}
.hz-v2.hz-start .hz-wordmark{margin:0;font-family:var(--hz-font-ui);font-weight:700;font-size:96px;line-height:1;letter-spacing:.06em;color:var(--hz-ink);text-shadow:6px 6px 0 var(--hz-gold)}
.hz-v2 .hz-start-tagline{margin:0;max-width:520px;font-size:17px}
.hz-v2 .hz-start-window{align-self:start;min-width:0}
.hz-v2 .hz-start-window .hz-window-body{display:flex;flex-direction:column;gap:var(--hz-space-3);padding:var(--hz-space-4)}
.hz-v2 .hz-start-play{width:100%;min-height:56px;font-size:18px;display:flex;align-items:center;gap:var(--hz-space-3)}
.hz-v2 .hz-start-play-label{flex:1;text-align:left}
.hz-v2 .hz-start-helper{margin:0;font-family:var(--hz-font-ui);font-size:var(--hz-fs-14);line-height:1.45;color:var(--hz-ink-soft)}
.hz-v2 .hz-start-version{grid-column:1/-1;align-self:end;margin:0;text-align:center;font-family:var(--hz-font-ui);font-size:var(--hz-fs-11);}
.hz-v2 .hz-start-locale{position:absolute;top:var(--hz-safe);right:var(--hz-safe)}
.hz-v2 .hz-boot{display:flex;flex-direction:column;gap:var(--hz-space-3)}
.hz-v2 .hz-boot-heading{margin:0;font-family:var(--hz-font-ui);font-weight:700;font-size:var(--hz-fs-20)}
.hz-v2 .hz-boot p{margin:0}
.hz-v2 .hz-boot [role="alert"]{display:flex;flex-direction:column;gap:var(--hz-space-2)}
.hz-v2 .hz-boot .hz-row{display:flex;gap:var(--hz-space-2);margin-top:var(--hz-space-1);flex-wrap:nowrap}
.hz-v2 .hz-boot .hz-row .hz-btn{flex:1;justify-content:space-between;padding:0 14px}
.hz-v2 .hz-start-window:has(.hz-boot[data-status="failed"]) .hz-window-bar{background:var(--hz-ember)}
@media (max-width:900px){.hz-v2.hz-start{grid-template-columns:1fr;padding:var(--hz-safe)}}
`;
