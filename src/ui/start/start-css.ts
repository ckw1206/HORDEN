/**
 * `ui/start/start-css` — the rules of `Start` and the Boot body inside its window (UI v2 §5.1),
 * read from the `--hz-*` properties of the run UI stylesheet; no colour literal. The meadow band is
 * flat until the living title scene (UI v2 F8) is decided.
 */

export const START_CSS = `
.hz-v2.hz-start{position:relative;min-height:100%;padding:56px 77px 16px;background:linear-gradient(var(--hz-meadow-edge) 0 4px,var(--hz-go) 4px) left bottom/100% 300px no-repeat,var(--hz-ground);color:var(--hz-ink);display:grid;grid-template-columns:minmax(0,460px) minmax(0,1fr);grid-template-rows:auto 1fr auto;column-gap:var(--hz-space-5);row-gap:52px}
.hz-v2 .hz-start-title{grid-column:1/-1;display:flex;flex-direction:column;gap:var(--hz-space-2)}
.hz-v2.hz-start .hz-wordmark{margin:0;font-family:var(--hz-font-label);font-weight:700;font-size:96px;line-height:1;letter-spacing:.06em;color:var(--hz-ink);text-shadow:6px 6px 0 var(--hz-gold)}
.hz-v2 .hz-start-tagline{margin:0;max-width:520px;font-size:17px}
.hz-v2 .hz-start-window{align-self:start;min-width:0}
.hz-v2 .hz-start-window .hz-window-body{display:flex;flex-direction:column;gap:var(--hz-space-3);padding:var(--hz-space-4)}
.hz-v2 .hz-start-play{width:100%;min-height:56px;font-size:18px;display:flex;align-items:center;gap:var(--hz-space-3)}
.hz-v2 .hz-start-play-label{flex:1;text-align:left}
.hz-v2 .hz-start-helper{margin:0;font-family:var(--hz-font-flavour);font-style:italic;font-size:var(--hz-fs-14);line-height:1.45;color:var(--hz-ink-soft)}
.hz-v2 .hz-start-version{grid-column:1/-1;align-self:end;margin:0;text-align:center;font-family:var(--hz-font-label);font-size:var(--hz-fs-11);text-transform:var(--hz-label-case);letter-spacing:var(--hz-label-tracking)}
.hz-v2 .hz-start-locale{position:absolute;top:var(--hz-safe);right:var(--hz-safe)}
.hz-v2 .hz-boot{display:flex;flex-direction:column;gap:var(--hz-space-3)}
.hz-v2 .hz-boot-heading{margin:0;font-family:var(--hz-font-body);font-weight:700;font-size:var(--hz-fs-20)}
.hz-v2 .hz-boot p{margin:0}
.hz-v2 .hz-boot [role="alert"]{display:flex;flex-direction:column;gap:var(--hz-space-2)}
.hz-v2 .hz-boot .hz-row{display:flex;gap:var(--hz-space-2);margin-top:var(--hz-space-1);flex-wrap:nowrap}
.hz-v2 .hz-boot .hz-row .hz-btn{flex:1;justify-content:space-between;padding:0 14px}
.hz-v2 .hz-start-window:has(.hz-boot[data-status="failed"]) .hz-window-bar{background:var(--hz-ember)}
.hz-v2 .hz-boot-progress{appearance:none;width:100%;height:16px;border:2px solid var(--hz-ink);background:var(--hz-sand);box-shadow:var(--hz-well-inset);accent-color:var(--hz-go)}
.hz-v2 .hz-boot-progress::-webkit-progress-bar{background:var(--hz-sand)}
.hz-v2 .hz-boot-progress::-webkit-progress-value{background:var(--hz-go)}
.hz-v2 .hz-boot-progress:indeterminate{background:repeating-linear-gradient(90deg,var(--hz-go) 0 24px,var(--hz-sand) 24px 48px) 0 0/96px 100%}
@media (prefers-reduced-motion:no-preference){.hz-v2 .hz-boot-progress:indeterminate{animation:hz-boot-slide 800ms steps(8) infinite}}
@keyframes hz-boot-slide{to{background-position:48px 0}}
@media (max-width:900px){.hz-v2.hz-start{grid-template-columns:1fr;padding:var(--hz-safe)}}
`;
