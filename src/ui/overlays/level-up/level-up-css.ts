/**
 * `ui/overlays/level-up/level-up-css` — the level-up overlay and the C10 upgrade card
 * (UI v2 §4 C10, §5.5, §7). Reads the `--hz-*` properties of `ui/root/ui-tokens`; no colour
 * literal. Durations are UI presentation timings owned by UI v2 §7.
 */

export const LEVEL_UP_CSS = `
.hz-level-up.hz-v2{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:var(--hz-space-5);padding:var(--hz-safe);background:var(--hz-scrim);container-type:inline-size}
.hz-level-up-head{text-align:center;color:var(--hz-cream)}
.hz-level-up-title{margin:0;font-family:var(--hz-font-label);font-size:var(--hz-fs-32);text-transform:var(--hz-label-case);letter-spacing:var(--hz-label-tracking)}
.hz-level-up[data-source="round"] .hz-level-up-title{color:var(--hz-gold);text-shadow:var(--hz-ink-outline)}
.hz-level-up-prompt{margin:var(--hz-space-1) 0 0;font-family:var(--hz-font-flavour);font-style:italic;font-size:var(--hz-fs-16)}
.hz-level-up .hz-cards{display:flex;gap:2cqw;justify-content:center;align-items:stretch;flex-wrap:wrap}
.hz-level-up .hz-card{display:flex;flex-direction:column;gap:var(--hz-space-2);width:max(220px,25cqw);padding:0 0 var(--hz-space-3);text-align:left;font:inherit;color:var(--hz-ink);background:var(--hz-cream);border:3px solid var(--hz-ink);box-shadow:var(--hz-shadow-scrim);cursor:pointer;transition:transform 60ms steps(2)}
.hz-level-up .hz-card[data-focused="true"],.hz-level-up .hz-card:focus-visible{transform:translateY(-8px);outline:3px solid var(--hz-go);outline-offset:2px}
.hz-level-up .hz-card-head{display:flex;align-items:center;justify-content:space-between;gap:var(--hz-space-2);padding:6px 10px;background:var(--hz-bar);border-bottom:3px solid var(--hz-ink)}
.hz-level-up .hz-card[data-rarity="Legendary"] .hz-card-head{background:var(--hz-gold)}
.hz-level-up .hz-card-id{display:grid;grid-template-columns:auto 1fr;grid-template-rows:auto auto;column-gap:var(--hz-space-2);padding:0 var(--hz-space-3)}
.hz-level-up .hz-card-icon{grid-row:span 2;display:grid;place-items:center;width:56px;height:56px;box-sizing:border-box;color:var(--hz-ink);font-family:var(--hz-font-label);font-size:var(--hz-fs-14);background:var(--hz-sand);border:3px solid var(--hz-ink)}
.hz-level-up .hz-card-name{font-weight:800;font-size:var(--hz-fs-16)}
.hz-level-up .hz-card-level{font-family:var(--hz-font-label);font-size:var(--hz-fs-11);text-transform:var(--hz-label-case);letter-spacing:var(--hz-label-tracking)}
.hz-level-up .hz-card-effect{margin:0 var(--hz-space-3);padding:var(--hz-space-2);font-size:var(--hz-fs-16);font-weight:700;background:var(--hz-sand);box-shadow:var(--hz-well-inset)}
.hz-level-up .hz-card-compare{margin:0 var(--hz-space-3);padding:var(--hz-space-1) var(--hz-space-2);font-size:var(--hz-fs-14);border:2px dashed var(--hz-ink)}
.hz-level-up .hz-card-desc{margin:0 var(--hz-space-3);font-family:var(--hz-font-flavour);font-style:italic;font-size:var(--hz-fs-14)}
.hz-level-up .hz-card>.hz-tag{align-self:flex-start;margin:auto var(--hz-space-3) 0}
.hz-level-up-actions{display:flex;gap:var(--hz-space-3);justify-content:center;flex-wrap:wrap}
@media (prefers-reduced-motion:no-preference){.hz-level-up .hz-cards[data-deal="in"] .hz-card{animation:hz-deal 220ms steps(4) both;animation-delay:calc(var(--hz-deal-i) * 40ms)}}
@keyframes hz-deal{from{opacity:0;transform:translateY(24px)}to{opacity:1;transform:none}}
`;
