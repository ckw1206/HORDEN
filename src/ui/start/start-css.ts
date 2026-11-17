/**
 * `ui/start/start-css` — the rules of `Start` and the Boot body inside its window (UI v2 §5.1),
 * read from the `--hz-*` properties of the run UI stylesheet; no colour literal. The ground is
 * flat until the living title scene (UI v2 F8) is decided.
 */

export const START_CSS = `
.hz-v2.hz-start{position:relative;min-height:100%;padding:var(--hz-safe);background:var(--hz-ground);color:var(--hz-ink);display:grid;grid-template-columns:minmax(0,36fr) minmax(0,64fr);grid-template-rows:auto 1fr auto;gap:var(--hz-space-5)}
.hz-v2 .hz-start-title{grid-column:1/-1}
.hz-v2 .hz-start .hz-wordmark{margin:0;font-family:var(--hz-font-label);font-weight:700;font-size:var(--hz-fs-56);letter-spacing:.12em;color:var(--hz-ink)}
.hz-v2 .hz-start-tagline{margin:var(--hz-space-1) 0 0;font-family:var(--hz-font-flavour);font-style:italic;font-size:var(--hz-fs-16)}
.hz-v2 .hz-start-window{align-self:start;min-width:min(420px,100%)}
.hz-v2 .hz-start-window .hz-window-body{display:flex;flex-direction:column;gap:var(--hz-space-3)}
.hz-v2 .hz-start-play{width:100%}
.hz-v2 .hz-start-helper{margin:0;font-family:var(--hz-font-flavour);font-style:italic;font-size:var(--hz-fs-14)}
.hz-v2 .hz-start-version{grid-column:1/-1;margin:0;text-align:center;font-family:var(--hz-font-label);font-size:var(--hz-fs-11);text-transform:var(--hz-label-case);letter-spacing:var(--hz-label-tracking)}
.hz-v2 .hz-start-locale{position:absolute;top:var(--hz-safe);right:var(--hz-safe)}
.hz-v2 .hz-boot{display:flex;flex-direction:column;gap:var(--hz-space-3)}
.hz-v2 .hz-boot-heading{margin:0;font-family:var(--hz-font-label);font-size:var(--hz-fs-16);text-transform:var(--hz-label-case)}
.hz-v2 .hz-start-window:has(.hz-boot[data-status="failed"]) .hz-window-bar{background:var(--hz-ember)}
.hz-v2 .hz-boot-progress{width:100%;height:16px;accent-color:var(--hz-go)}
@media (max-width:900px){.hz-v2.hz-start{grid-template-columns:1fr}}
`;
