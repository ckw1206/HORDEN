/**
 * `ui/hub/lab/lab-css` — the laboratory's rules, read from the `--hz-*` properties; no
 * colour literal. The shell appends this beside `HUB_CSS`.
 */

export const LAB_CSS = `
.hz-lab-list{display:flex;flex-direction:column;gap:12px;margin:0;padding:0;list-style:none;width:min(720px,100%)}
.hz-lab-row{display:flex;flex-wrap:wrap;align-items:center;gap:12px 16px}
.hz-lab-info{display:flex;flex-direction:column;gap:4px;flex:1 1 14em}
`;
