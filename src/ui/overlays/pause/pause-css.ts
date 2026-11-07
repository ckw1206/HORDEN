/**
 * `ui/overlays/pause/pause-css` — the pause menu's rules, read from the `--hz-*` properties of
 * `ui/root/ui-tokens`; no colour literal.
 */

export const PAUSE_CSS = `
.hz-pause-buttons{margin-top:8px}
.hz-pause-disabled{display:grid;gap:8px;margin-top:20px}
.hz-pause-panel{margin:0;padding:10px 14px;border:3px dashed var(--hz-track);border-radius:16px;color:var(--hz-ink-soft);background:var(--hz-white);cursor:not-allowed}
.hz-pause-confirm-text{margin:12px 0 0;font-weight:800;text-align:center}
.hz-settings-overlay{display:flex;flex-direction:column;gap:14px;margin-top:8px}
.hz-controls{padding:12px 16px;background:var(--hz-white);border:3px solid var(--hz-edge);border-radius:16px}
.hz-controls kbd{font:inherit;font-weight:800;padding:1px 8px;border:2px solid var(--hz-ink);border-radius:8px}
`;
