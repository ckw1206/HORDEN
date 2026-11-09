/**
 * `ui/hub/hub-css` — the screens' rules, read from the `--hz-*` properties of the run UI
 * stylesheet (`ui/root`); no colour literal. The shell appends this to that stylesheet and
 * marks its container `.hz-shell` to take pointer input back from the run layer. The button
 * rules skip `.hz-v2` subtrees, which take the kit's look (`ui/root/kit`).
 */

export const HUB_CSS = `
.hz-shell{pointer-events:auto;overflow:auto;background:var(--hz-hover)}
.hz-screen{display:flex;flex-direction:column;align-items:center;gap:16px;min-height:100%;padding:32px 20px}
.hz-wordmark{margin:0;font-size:3rem;letter-spacing:.2em;color:var(--hz-ink)}
.hz-title{margin:0;font-size:1.8rem}
.hz-subtitle{margin:0;font-size:1.25rem}
.hz-stack{display:flex;flex-direction:column;gap:12px;width:min(420px,100%)}
.hz-row{display:flex;flex-wrap:wrap;align-items:center;gap:12px}
.hz-panel{padding:16px 20px;background:var(--hz-panel);border:3px solid var(--hz-edge);border-radius:16px;width:min(720px,100%)}
.hz-shell .hz-btn:not(.hz-v2 *){font:inherit;font-weight:800;padding:12px 20px;color:var(--hz-ink);background:var(--hz-white);border:3px solid var(--hz-edge);border-radius:14px;cursor:pointer}
.hz-shell .hz-btn[data-variant="primary"]:not(.hz-v2 *){background:var(--hz-gold-pale)}
.hz-shell .hz-btn:hover:not(:disabled):not(.hz-v2 *){background:var(--hz-hover)}
.hz-shell .hz-btn:disabled:not(.hz-v2 *){opacity:.55;cursor:not-allowed}
.hz-shell .hz-btn:focus-visible:not(.hz-v2 *),.hz-roster-card:focus-within,.hz-choice input:focus-visible{outline:3px solid var(--hz-accent);outline-offset:2px}
.hz-chip{margin:0;padding:4px 14px;background:var(--hz-panel);border:3px solid var(--hz-edge);border-radius:16px;font-weight:800}
.hz-help{margin:0;font-size:.85em;color:var(--hz-ink-soft);max-width:42em;text-align:center}
.hz-roster{display:flex;flex-wrap:wrap;justify-content:center;gap:12px}
.hz-roster-card{display:flex;align-items:center;gap:10px;padding:10px 14px;background:var(--hz-panel);border:3px solid var(--hz-edge);border-radius:16px;cursor:pointer}
.hz-roster-card[data-highlighted="true"]{background:var(--hz-gold-pale)}
.hz-roster-card[data-locked="true"] .hz-chip-art{filter:grayscale(1);opacity:.6}
.hz-chip-art{display:inline-flex;align-items:center;justify-content:center;width:48px;height:48px;font-weight:800;font-size:1.4rem;color:var(--hz-cream);background:var(--hz-accent);border:3px solid var(--hz-edge);border-radius:50%}
.hz-detail{display:flex;flex-direction:column;gap:10px}
.hz-detail-row{display:flex;flex-wrap:wrap;gap:6px 14px}
.hz-detail-label{font-weight:800;min-width:9em}
.hz-banner{margin:0;padding:6px 12px;font-weight:800;background:var(--hz-gold-pale);border:3px solid var(--hz-edge);border-radius:12px}
.hz-regions{margin:0;padding-left:1.4em}
`;
