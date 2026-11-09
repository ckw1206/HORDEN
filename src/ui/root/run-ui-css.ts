/**
 * `ui/root/run-ui-css` — the run UI's stylesheet. Plain CSS, no dependency. The root layer
 * ignores the pointer (`pointer-events: none`) so the canvas under it keeps its input; only
 * the overlays opt back in (`08` §6.5, §10.7). Rarity is carried by a label word and a
 * glyph as well as the accent, never by colour alone (`08` §7.2, §12.1).
 *
 * The look follows `09` §10.7–§10.8: soft cream panels with rounded corners, saturated
 * pastel accents, and the `ink` colour for text and for the heavy outline that keeps value
 * contrast. The `--hz-*` custom properties are the UI's local names for those tokens; they
 * are generated from the palette (`./ui-tokens`), so this file holds no colour literal.
 *
 * Motion: the only animation is the event banner's fade-in. It is switched off by the
 * `prefers-reduced-motion` media query and by `data-reduce-motion="true"` on the root,
 * which the app sets from the persisted setting (`08` §12.3).
 */

import { buildUiCustomProperties } from "./ui-tokens";

export const RUN_UI_CSS = `
.hz-root{position:fixed;inset:0;z-index:10;pointer-events:none;font:16px/1.35 system-ui,"Segoe UI",Roboto,sans-serif;color:var(--hz-ink);${buildUiCustomProperties()}}
.hz-root *{box-sizing:border-box}
.hz-hud{position:absolute;inset:0;pointer-events:none;user-select:none}
.hz-hud-top-centre{position:absolute;top:16px;left:50%;transform:translateX(-50%);width:min(520px,60vw);display:flex;flex-direction:column;align-items:center;gap:10px}
.hz-xp{align-self:stretch;padding:8px 14px;background:var(--hz-panel);border:3px solid var(--hz-edge);border-radius:16px}
.hz-hud-top-right{position:absolute;top:16px;right:20px;text-align:right;padding:6px 14px;background:var(--hz-panel);border:3px solid var(--hz-edge);border-radius:16px}
.hz-hud-bottom-left{position:absolute;left:20px;bottom:20px;width:min(320px,40vw);padding:8px 14px;background:var(--hz-panel);border:3px solid var(--hz-edge);border-radius:16px}
.hz-hud-bottom-centre{position:absolute;left:50%;bottom:20px;transform:translateX(-50%);display:flex;gap:10px;padding:8px 12px;background:var(--hz-panel);border:3px solid var(--hz-edge);border-radius:16px}
.hz-slot{position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;width:84px;height:62px;padding:2px 4px;overflow:hidden;text-align:center;background:var(--hz-white);border:3px solid var(--hz-edge);border-radius:14px}
.hz-slot[data-state="empty"]{border-style:dashed;background:var(--hz-track)}
.hz-slot-sweep{position:absolute;inset:0;background:conic-gradient(var(--hz-track) calc(var(--hz-cooldown,0) * 1%),transparent 0)}
.hz-slot-name{position:relative;max-width:100%;font-size:.72em;font-weight:800;line-height:1.15;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hz-slot-level{position:relative;font-size:.8em;font-weight:800;font-variant-numeric:tabular-nums;color:var(--hz-ink-soft)}
.hz-hud-top-left{position:absolute;top:16px;left:20px;display:flex;flex-direction:column;gap:6px;width:min(240px,28vw);padding:8px 14px 18px;background:var(--hz-panel);border:3px solid var(--hz-edge);border-radius:16px}
.hz-region-name{font-weight:800;letter-spacing:.04em}
.hz-wave-strip{display:flex;gap:4px}
.hz-wave-seg{position:relative;flex:1;height:14px;background:var(--hz-track);border:2px solid var(--hz-edge);border-radius:999px}
.hz-wave-seg[data-state="done"]{background:var(--hz-xp)}
.hz-wave-seg[data-state="current"]{background:var(--hz-gold)}
.hz-wave-seg[data-elite="true"]{border-color:var(--hz-hp)}
.hz-wave-elite{position:absolute;top:14px;right:0;font-size:.65em;font-weight:800;letter-spacing:.06em;text-transform:uppercase}
.hz-boss{align-self:stretch;padding:8px 14px;background:var(--hz-panel);border:3px solid var(--hz-edge);border-radius:16px}
.hz-boss-head{display:flex;align-items:center;gap:10px}
.hz-boss-pips{display:flex;gap:4px;margin-left:auto}
.hz-pip{width:14px;height:14px;background:var(--hz-track);border:2px solid var(--hz-edge);border-radius:50%}
.hz-pip[data-lit="true"]{background:var(--hz-hp)}
.hz-bar-boss .hz-bar-fill{background:var(--hz-hp)}
.hz-hud-portal{position:absolute;left:50%;bottom:110px;transform:translateX(-50%)}
.hz-portal{display:flex;align-items:center;gap:10px;padding:8px 16px;background:var(--hz-panel);border:3px solid var(--hz-edge);border-radius:999px;font-weight:800}
.hz-portal-ring{width:26px;height:26px;border:2px solid var(--hz-edge);border-radius:50%;background:conic-gradient(var(--hz-accent) calc(var(--hz-charge,0) * 1%),var(--hz-track) 0)}
.hz-hud-dash{position:absolute;left:20px;bottom:112px}
.hz-dash{display:flex;align-items:center;gap:8px;padding:6px 14px;background:var(--hz-panel);border:3px solid var(--hz-edge);border-radius:999px}
.hz-dash-pip{width:20px;height:20px;background:var(--hz-track);border:2px solid var(--hz-edge);border-radius:50%}
.hz-dash-pip[data-state="lit"]{background:var(--hz-accent)}
.hz-dash-pip[data-state="recharging"]{background:conic-gradient(var(--hz-track) calc(var(--hz-recharge,0) * 1%),var(--hz-accent) 0)}
.hz-hud-round{position:absolute;top:70px;right:20px;pointer-events:none;user-select:none}
.hz-round{padding:2px 14px;background:var(--hz-gold);border:3px solid var(--hz-edge);border-radius:999px;font-weight:800;font-variant-numeric:tabular-nums}
.hz-round .hz-label{color:var(--hz-ink)}
.hz-label{color:var(--hz-ink-soft);font-size:.8em;font-weight:700;letter-spacing:.08em;text-transform:uppercase}
.hz-level{display:block;font-weight:800;margin-bottom:4px}
.hz-timer{font-size:1.4em;font-weight:800;font-variant-numeric:tabular-nums}
.hz-essence{margin-top:2px;font-weight:800;font-variant-numeric:tabular-nums}
.hz-bar{position:relative;height:16px;margin:4px 0;background:var(--hz-track);border:2px solid var(--hz-edge);border-radius:999px;overflow:hidden}
.hz-bar-fill{position:absolute;left:0;top:0;bottom:0;border-radius:999px}
.hz-bar-xp .hz-bar-fill{background:var(--hz-xp)}
.hz-bar-xp[data-maxed="true"] .hz-bar-fill{background:repeating-linear-gradient(45deg,var(--hz-gold) 0 8px,var(--hz-gold-pale) 8px 16px)}
.hz-bar-health .hz-bar-fill{background:var(--hz-hp)}
.hz-bar-shield{position:absolute;left:0;top:0;height:5px;background:var(--hz-shield)}
.hz-bar-text{display:inline-block;font-size:.85em;font-weight:700;font-variant-numeric:tabular-nums}
.hz-shield-text{margin-left:10px;color:var(--hz-ink-soft)}
.hz-event-banner{max-width:min(560px,90vw);display:flex;flex-direction:column;align-items:center;gap:2px;padding:8px 22px;text-align:center;background:var(--hz-gold);border:3px solid var(--hz-edge);border-radius:20px;box-shadow:0 4px 0 var(--hz-edge);pointer-events:none;animation:hz-banner-in .35s ease-out}
.hz-event-name{font-size:1.3em;font-weight:800;letter-spacing:.04em}
.hz-event-desc{font-size:.95em;color:var(--hz-ink)}
@keyframes hz-banner-in{from{opacity:0}to{opacity:1}}
@media (prefers-reduced-motion:reduce){.hz-event-banner{animation:none}}
.hz-root[data-reduce-motion="true"] .hz-event-banner{animation:none}
.hz-overlay{position:absolute;inset:0;pointer-events:auto;display:flex;align-items:center;justify-content:center;background:var(--hz-scrim);padding:16px}
.hz-panel{background:var(--hz-panel);border:4px solid var(--hz-edge);border-radius:24px;padding:24px 28px;max-width:min(860px,96vw);max-height:96vh;overflow:auto;box-shadow:0 6px 0 var(--hz-edge)}
.hz-level-up[data-source="round"] .hz-panel{background:var(--hz-warm)}
.hz-title{margin:0 0 4px;font-size:1.8em;font-weight:800;letter-spacing:.04em;text-shadow:var(--hz-outline)}
.hz-subtitle{margin:0 0 18px;color:var(--hz-ink-soft)}
.hz-cards{display:flex;gap:14px;flex-wrap:wrap;justify-content:center;margin-top:14px}
.hz-card{all:unset;box-sizing:border-box;cursor:pointer;display:flex;flex-direction:column;gap:8px;width:240px;min-height:170px;padding:14px;background:var(--hz-white);border:3px solid var(--hz-edge);border-radius:18px;color:var(--hz-ink)}
.hz-card:hover,.hz-card:focus-visible,.hz-card[data-focused="true"]{background:var(--hz-hover);outline:4px solid var(--hz-accent);outline-offset:2px}
.hz-card[data-rarity="Rare"]{border-style:dashed}
.hz-card[data-rarity="Epic"]{border-style:double;border-width:6px}
.hz-card[data-rarity="Legendary"]{border-style:solid;border-width:5px;box-shadow:inset 0 0 0 3px var(--hz-white),inset 0 0 0 6px var(--hz-gold)}
.hz-card-head{display:flex;align-items:center;gap:10px}
.hz-hotkey{display:inline-block;min-width:1.5em;padding:0 6px;text-align:center;font-weight:800;border:2px solid var(--hz-ink);border-radius:8px;color:var(--hz-ink)}
.hz-rarity{font-size:.85em;font-weight:700;letter-spacing:.06em;text-transform:uppercase}
.hz-card-name{font-size:1.15em;font-weight:800}
.hz-card-desc{color:var(--hz-ink-soft);font-size:.95em}
.hz-card-tag{margin-top:auto;font-size:.8em;font-weight:700;color:var(--hz-ink-soft);text-transform:uppercase;letter-spacing:.06em}
.hz-actions{display:flex;gap:12px;justify-content:center;flex-wrap:wrap;margin-top:20px}
.hz-overlay .hz-btn:not(.hz-v2 *){all:unset;box-sizing:border-box;cursor:pointer;padding:9px 18px;border:3px solid var(--hz-edge);border-radius:999px;background:var(--hz-white);color:var(--hz-ink);font-weight:700}
.hz-overlay .hz-btn[data-variant="primary"]:not(.hz-v2 *){background:var(--hz-gold);font-weight:800}
.hz-overlay .hz-btn:hover:not(.hz-v2 *),.hz-overlay .hz-btn:focus-visible:not(.hz-v2 *){background:var(--hz-hover);outline:4px solid var(--hz-accent);outline-offset:2px}
.hz-stats{margin:18px 0 0;display:grid;gap:6px}
.hz-stat{display:flex;justify-content:space-between;gap:32px;border-bottom:2px solid var(--hz-track);padding-bottom:4px}
.hz-stat dt{color:var(--hz-ink-soft)}
.hz-stat dd{margin:0;font-weight:800;font-variant-numeric:tabular-nums}
`;
