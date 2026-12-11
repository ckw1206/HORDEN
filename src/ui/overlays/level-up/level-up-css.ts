/**
 * `ui/overlays/level-up/level-up-css` — the level-up overlay and the C10 upgrade card
 * (UI v2 §4 C10, §5.5, §7). Reads the `--hz-*` properties of `ui/root/ui-tokens`; no colour
 * literal. Durations are UI presentation timings owned by UI v2 §7.
 */

export const LEVEL_UP_CSS = `
.hz-level-up.hz-v2{display:flex;flex-direction:column;align-items:center;justify-content:flex-start;gap:var(--hz-space-5);padding:64px var(--hz-safe) 40px;background:var(--hz-scrim);container-type:inline-size;overflow:auto}
.hz-level-up-head{display:flex;flex-direction:column;align-items:center;gap:6px;text-align:center;color:var(--hz-cream)}
.hz-level-up-title{display:flex;align-items:center;gap:var(--hz-space-3);margin:0;font-family:var(--hz-font-ui);font-size:var(--hz-fs-32);text-shadow:var(--hz-ink-outline)}
.hz-level-up-level{padding:2px var(--hz-space-3);color:var(--hz-ink);background:var(--hz-gold);border:3px solid var(--hz-ink);text-shadow:none;font-variant-numeric:tabular-nums}
.hz-level-up[data-source="round"] .hz-level-up-title{color:var(--hz-gold)}
.hz-level-up-prompt{margin:0;font-family:var(--hz-font-ui);font-size:var(--hz-fs-16)}
.hz-level-up .hz-cards{display:flex;gap:var(--hz-space-5);justify-content:center;align-items:stretch;flex-wrap:wrap;margin:0}
.hz-level-up .hz-card{display:flex;flex-direction:column;gap:var(--hz-space-3);width:300px;min-height:400px;padding:0 0 var(--hz-space-4);text-align:left;font:inherit;color:var(--hz-ink);background:var(--hz-cream);border:3px solid var(--hz-ink);border-radius:0;box-shadow:none;cursor:pointer;transition:transform 60ms steps(2)}
.hz-level-up .hz-card[data-focused="true"],.hz-level-up .hz-card:focus-visible{transform:translateY(-8px);border-style:double;border-width:6px;outline:none;box-shadow:0 0 0 3px var(--hz-go),0 0 0 6px var(--hz-ink),4px 10px 0 6px var(--hz-track)}
.hz-level-up .hz-card-head{display:flex;align-items:center;gap:var(--hz-space-2);padding:var(--hz-space-2) var(--hz-space-3);background:var(--hz-sand);border-bottom:3px solid var(--hz-ink)}
.hz-level-up .hz-card[data-rarity="Rare"] .hz-card-head{background:var(--hz-rarity-rare)}
.hz-level-up .hz-card[data-rarity="Epic"] .hz-card-head{background:var(--hz-rarity-epic)}
.hz-level-up .hz-card[data-rarity="Legendary"] .hz-card-head{background:var(--hz-gold)}
.hz-level-up .hz-card-head .hz-tag[data-rarity]{padding:0;font-size:var(--hz-fs-13);background:transparent;border:0;box-shadow:none}
.hz-level-up .hz-card-max{margin-left:auto;padding:1px 8px;font:700 var(--hz-fs-13)/1.3 var(--hz-font-ui);letter-spacing:.08em;color:var(--hz-ink);background:linear-gradient(var(--hz-gold-light),var(--hz-gold));border:2px solid var(--hz-ink)}
.hz-level-up .hz-card[data-max="true"]{border-color:var(--hz-ink);box-shadow:0 0 0 3px var(--hz-gold),4px 6px 0 3px var(--hz-track)}
.hz-level-up .hz-card[data-max="true"] .hz-card-level{background:linear-gradient(var(--hz-gold-light),var(--hz-gold));font-weight:700}
.hz-level-up .hz-card[data-max="true"] .hz-card-compare{border-style:solid;background:var(--hz-gold-light)}
.hz-level-up .hz-card-id{display:grid;grid-template-columns:auto 1fr;grid-template-rows:auto auto;align-content:center;align-items:center;justify-items:start;column-gap:var(--hz-space-3);row-gap:6px;margin:var(--hz-space-1) var(--hz-space-4) 0}
.hz-level-up .hz-card-icon{grid-row:span 2;display:grid;place-items:center;width:72px;height:72px;box-sizing:border-box;color:var(--hz-ink);font-family:var(--hz-font-ui);font-size:var(--hz-fs-14);background:var(--hz-sand);border:3px solid var(--hz-ink);box-shadow:var(--hz-well-inset)}
.hz-level-up .hz-card-name{align-self:end;font-weight:600;font-size:var(--hz-fs-20);line-height:1.2}
.hz-level-up .hz-card-level{align-self:start;padding:1px 6px;font-family:var(--hz-font-ui);font-size:var(--hz-fs-11);line-height:1.3;background:var(--hz-gold);border:2px solid var(--hz-ink)}
.hz-level-up .hz-card-level[data-kind="new"]{background:var(--hz-go)}
.hz-level-up .hz-card-effect{margin:0 var(--hz-space-4);font-size:var(--hz-fs-16);font-weight:600;line-height:1.3}
.hz-level-up .hz-card-compare{display:flex;flex-wrap:wrap;justify-content:space-between;gap:var(--hz-space-1);margin:0 var(--hz-space-4);padding:6px var(--hz-space-2);font-family:var(--hz-font-ui);font-size:var(--hz-fs-11);border:2px dashed var(--hz-ink)}
.hz-level-up .hz-card-compare strong{font-weight:400}
.hz-level-up .hz-card-desc{margin:0 var(--hz-space-4);font-family:var(--hz-font-ui);font-size:var(--hz-fs-14);line-height:1.4;color:var(--hz-ink-soft)}
.hz-level-up .hz-card>.hz-tag{align-self:flex-start;margin:auto var(--hz-space-4) 0}
.hz-replace{display:flex;flex-direction:column;align-items:center;gap:var(--hz-space-4);color:var(--hz-cream)}
.hz-replace-title{margin:0;font-family:var(--hz-font-ui);font-size:var(--hz-fs-20);text-shadow:var(--hz-ink-outline)}
.hz-replace-slots{display:flex;gap:var(--hz-space-4);justify-content:center;flex-wrap:wrap}
.hz-replace-slot{display:flex;flex-direction:column;align-items:center;gap:var(--hz-space-2);width:180px;padding:var(--hz-space-3);font:inherit;color:var(--hz-ink);background:var(--hz-cream);border:3px solid var(--hz-ink);border-radius:0;cursor:pointer;transition:transform 60ms steps(2)}
.hz-replace-slot[data-focused="true"],.hz-replace-slot:focus-visible{transform:translateY(-6px);border-style:double;border-width:6px;outline:none;box-shadow:0 0 0 3px var(--hz-go),0 0 0 6px var(--hz-ink)}
.hz-replace-slot[data-locked="true"]{cursor:not-allowed;background:var(--hz-sand);opacity:.7}
.hz-replace-slot .hz-card-icon{width:56px;height:56px;display:grid;place-items:center;box-sizing:border-box;background:var(--hz-sand);border:3px solid var(--hz-ink)}
.hz-replace-slot .hz-card-level{align-self:center;white-space:nowrap;font-variant-numeric:tabular-nums}
.hz-replace-name{font-weight:600;font-size:var(--hz-fs-16);text-align:center}
.hz-replace-line{font-family:var(--hz-font-ui);font-size:var(--hz-fs-11);text-align:center}
.hz-replace-note{margin:0;font-family:var(--hz-font-ui);font-size:var(--hz-fs-16)}
.hz-level-up-actions{display:flex;gap:var(--hz-space-3);justify-content:center;flex-wrap:wrap;margin-top:auto}
.hz-level-up-actions .hz-btn{min-width:200px;justify-content:space-between}
@media (prefers-reduced-motion:no-preference){.hz-level-up .hz-cards[data-deal="in"] .hz-card{animation:hz-deal 220ms steps(4) both;animation-delay:calc(var(--hz-deal-i) * 40ms)}}
@keyframes hz-deal{from{opacity:0;transform:translateY(24px)}to{opacity:1;transform:none}}
`;
