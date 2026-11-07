/**
 * `ui/settings/settings-css` — the panel's rules, read from the `--hz-*` properties of
 * `ui/root/ui-tokens`; no colour literal. The host appends this to the run UI stylesheet.
 */

export const SETTINGS_CSS = `
.hz-settings{display:flex;flex-direction:column;gap:12px;padding:16px 20px;background:var(--hz-panel);border:3px solid var(--hz-edge);border-radius:16px;pointer-events:auto}
.hz-setting{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin:0;padding:0;border:0}
.hz-setting-label{font-weight:800;min-width:14em}
.hz-setting[data-disabled="true"] .hz-setting-label{color:var(--hz-ink-soft)}
.hz-setting input:disabled,.hz-setting select:disabled{opacity:.55;cursor:not-allowed}
.hz-setting input:focus-visible,.hz-setting select:focus-visible{outline:3px solid var(--hz-accent);outline-offset:2px}
.hz-choice{display:inline-flex;align-items:center;gap:4px}
.hz-help{flex-basis:100%;margin:0;font-size:.85em;color:var(--hz-ink-soft)}
`;
