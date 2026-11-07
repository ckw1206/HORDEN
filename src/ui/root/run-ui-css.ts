/**
 * `ui/root/run-ui-css` — the run UI's stylesheet. Plain CSS, no dependency. The root layer
 * ignores the pointer (`pointer-events: none`) so the canvas under it keeps its input; only
 * the overlays opt back in (`08` §6.5, §10.7). Rarity is carried by a label word and a
 * glyph as well as the accent, never by colour alone (`08` §7.2, §12.1).
 *
 * The look follows `09` §10.7–§10.8: soft cream panels with rounded corners, saturated
 * pastel accents, and the `ink` colour for text and for the heavy outline that keeps value
 * contrast. The `--hz-*` custom properties are the UI's local names for those tokens.
 *
 * Motion: the only animation is the event banner's fade-in. It is switched off by the
 * `prefers-reduced-motion` media query and by `data-reduce-motion="true"` on the root,
 * which the app sets from the persisted setting (`08` §12.3).
 */
export const RUN_UI_CSS = `
.hz-root{position:fixed;inset:0;z-index:10;pointer-events:none;font:16px/1.35 system-ui,"Segoe UI",Roboto,sans-serif;color:var(--hz-ink);--hz-ink:#2b2140;--hz-ink-soft:#5a4a78;--hz-cream:#fff6ee;--hz-panel:rgba(255,246,238,.94);--hz-edge:#2b2140;--hz-hp:#ff8fc2;--hz-shield:#63c9ff;--hz-xp:#59e0ff;--hz-gold:#ffd45e;--hz-accent:#a58bff;--hz-track:rgba(43,33,64,.18);--hz-outline:-1px -1px 0 #fff6ee,1px -1px 0 #fff6ee,-1px 1px 0 #fff6ee,1px 1px 0 #fff6ee}
.hz-root *{box-sizing:border-box}
.hz-hud{position:absolute;inset:0;pointer-events:none;user-select:none}
.hz-hud-top-centre{position:absolute;top:16px;left:50%;transform:translateX(-50%);width:min(520px,60vw);padding:8px 14px;background:var(--hz-panel);border:3px solid var(--hz-edge);border-radius:16px}
.hz-hud-top-right{position:absolute;top:16px;right:20px;text-align:right;padding:6px 14px;background:var(--hz-panel);border:3px solid var(--hz-edge);border-radius:16px}
.hz-hud-bottom-left{position:absolute;left:20px;bottom:20px;width:min(320px,40vw);padding:8px 14px;background:var(--hz-panel);border:3px solid var(--hz-edge);border-radius:16px}
.hz-hud-round{position:absolute;top:70px;right:20px;pointer-events:none;user-select:none}
.hz-round{padding:2px 14px;background:var(--hz-gold);border:3px solid var(--hz-edge);border-radius:999px;font-weight:800;font-variant-numeric:tabular-nums}
.hz-round .hz-label{color:var(--hz-ink)}
.hz-label{color:var(--hz-ink-soft);font-size:.8em;font-weight:700;letter-spacing:.08em;text-transform:uppercase}
.hz-level{display:block;font-weight:800;margin-bottom:4px}
.hz-timer{font-size:1.4em;font-weight:800;font-variant-numeric:tabular-nums}
.hz-bar{position:relative;height:16px;margin:4px 0;background:var(--hz-track);border:2px solid var(--hz-edge);border-radius:999px;overflow:hidden}
.hz-bar-fill{position:absolute;left:0;top:0;bottom:0;border-radius:999px}
.hz-bar-xp .hz-bar-fill{background:var(--hz-xp)}
.hz-bar-xp[data-maxed="true"] .hz-bar-fill{background:repeating-linear-gradient(45deg,var(--hz-gold) 0 8px,#ffe9a3 8px 16px)}
.hz-bar-health .hz-bar-fill{background:var(--hz-hp)}
.hz-bar-shield{position:absolute;left:0;top:0;height:5px;background:var(--hz-shield)}
.hz-bar-text{display:inline-block;font-size:.85em;font-weight:700;font-variant-numeric:tabular-nums}
.hz-shield-text{margin-left:10px;color:var(--hz-ink-soft)}
.hz-event-banner{position:absolute;top:92px;left:50%;transform:translateX(-50%);max-width:min(560px,90vw);display:flex;flex-direction:column;align-items:center;gap:2px;padding:8px 22px;text-align:center;background:var(--hz-gold);border:3px solid var(--hz-edge);border-radius:20px;box-shadow:0 4px 0 var(--hz-edge);pointer-events:none;animation:hz-banner-in .35s ease-out}
.hz-event-name{font-size:1.3em;font-weight:800;letter-spacing:.04em}
.hz-event-desc{font-size:.95em;color:var(--hz-ink)}
@keyframes hz-banner-in{from{opacity:0}to{opacity:1}}
@media (prefers-reduced-motion:reduce){.hz-event-banner{animation:none}}
.hz-root[data-reduce-motion="true"] .hz-event-banner{animation:none}
.hz-overlay{position:absolute;inset:0;pointer-events:auto;display:flex;align-items:center;justify-content:center;background:rgba(43,33,64,.55);padding:16px}
.hz-panel{background:var(--hz-panel);border:4px solid var(--hz-edge);border-radius:24px;padding:24px 28px;max-width:min(860px,96vw);max-height:96vh;overflow:auto;box-shadow:0 6px 0 var(--hz-edge)}
.hz-level-up[data-source="round"] .hz-panel{background:#fff0d6}
.hz-title{margin:0 0 4px;font-size:1.8em;font-weight:800;letter-spacing:.04em;text-shadow:var(--hz-outline)}
.hz-subtitle{margin:0 0 18px;color:var(--hz-ink-soft)}
.hz-cards{display:flex;gap:14px;flex-wrap:wrap;justify-content:center;margin-top:14px}
.hz-card{all:unset;box-sizing:border-box;cursor:pointer;display:flex;flex-direction:column;gap:8px;width:240px;min-height:170px;padding:14px;background:#fff;border:3px solid var(--hz-edge);border-radius:18px;color:var(--hz-ink)}
.hz-card:hover,.hz-card:focus-visible,.hz-card[data-focused="true"]{background:#f3ecff;outline:4px solid var(--hz-accent);outline-offset:2px}
.hz-card[data-rarity="Rare"]{border-style:dashed}
.hz-card[data-rarity="Epic"]{border-style:double;border-width:6px}
.hz-card[data-rarity="Legendary"]{border-style:solid;border-width:5px;box-shadow:inset 0 0 0 3px #fff,inset 0 0 0 6px var(--hz-gold)}
.hz-card-head{display:flex;align-items:center;gap:10px}
.hz-hotkey{display:inline-block;min-width:1.5em;padding:0 6px;text-align:center;font-weight:800;border:2px solid var(--hz-ink);border-radius:8px;color:var(--hz-ink)}
.hz-rarity{font-size:.85em;font-weight:700;letter-spacing:.06em;text-transform:uppercase}
.hz-card-name{font-size:1.15em;font-weight:800}
.hz-card-desc{color:var(--hz-ink-soft);font-size:.95em}
.hz-card-tag{margin-top:auto;font-size:.8em;font-weight:700;color:var(--hz-ink-soft);text-transform:uppercase;letter-spacing:.06em}
.hz-actions{display:flex;gap:12px;justify-content:center;flex-wrap:wrap;margin-top:20px}
.hz-button{all:unset;box-sizing:border-box;cursor:pointer;padding:9px 18px;border:3px solid var(--hz-edge);border-radius:999px;background:#fff;color:var(--hz-ink);font-weight:700}
.hz-button:hover,.hz-button:focus-visible{background:#f3ecff;outline:4px solid var(--hz-accent);outline-offset:2px}
.hz-button-primary{background:var(--hz-gold);font-weight:800}
.hz-stats{margin:18px 0 0;display:grid;gap:6px}
.hz-stat{display:flex;justify-content:space-between;gap:32px;border-bottom:2px solid var(--hz-track);padding-bottom:4px}
.hz-stat dt{color:var(--hz-ink-soft)}
.hz-stat dd{margin:0;font-weight:800;font-variant-numeric:tabular-nums}
`;
