/**
 * `ui/root/run-ui-css` — the run UI's stylesheet. Plain CSS, no dependency. The root layer
 * ignores the pointer (`pointer-events: none`) so the canvas under it keeps its input; only
 * the overlays opt back in (`08` §6.5, §10.7). Rarity is carried by a label word and a
 * glyph as well as the accent, never by colour alone (`08` §7.2, §12.1). Nothing animates,
 * which satisfies reduced motion by construction (`08` §12.3).
 */
export const RUN_UI_CSS = `
.hz-root{position:fixed;inset:0;z-index:10;pointer-events:none;font:16px/1.35 system-ui,"Segoe UI",Roboto,sans-serif;color:#eef2e6;--hz-ink:#eef2e6;--hz-dim:#a9b3a0;--hz-panel:rgba(14,20,18,.82);--hz-edge:#3c4a40;--hz-hp:#d8584a;--hz-shield:#5fb8d6;--hz-xp:#e0b441;--hz-accent:#8fcf6a}
.hz-root *{box-sizing:border-box}
.hz-hud{position:absolute;inset:0;pointer-events:none;user-select:none}
.hz-hud-top-centre{position:absolute;top:16px;left:50%;transform:translateX(-50%);width:min(520px,60vw)}
.hz-hud-top-right{position:absolute;top:16px;right:20px;text-align:right}
.hz-hud-bottom-left{position:absolute;left:20px;bottom:20px;width:min(320px,40vw)}
.hz-label{color:var(--hz-dim);font-size:.8em;letter-spacing:.08em;text-transform:uppercase}
.hz-level{display:block;font-weight:700;margin-bottom:4px;text-shadow:0 1px 2px #000}
.hz-timer{font-size:1.4em;font-weight:700;font-variant-numeric:tabular-nums;text-shadow:0 1px 2px #000}
.hz-bar{position:relative;height:14px;margin:4px 0;background:rgba(0,0,0,.55);border:1px solid var(--hz-edge);border-radius:3px;overflow:hidden}
.hz-bar-fill{position:absolute;left:0;top:0;bottom:0}
.hz-bar-xp .hz-bar-fill{background:var(--hz-xp)}
.hz-bar-xp[data-maxed="true"] .hz-bar-fill{background:repeating-linear-gradient(45deg,var(--hz-xp) 0 8px,#b08a28 8px 16px)}
.hz-bar-health .hz-bar-fill{background:var(--hz-hp)}
.hz-bar-shield{position:absolute;left:0;top:0;height:5px;background:var(--hz-shield)}
.hz-bar-text{display:inline-block;font-size:.85em;font-variant-numeric:tabular-nums;text-shadow:0 1px 2px #000}
.hz-shield-text{margin-left:10px;color:var(--hz-shield)}
.hz-overlay{position:absolute;inset:0;pointer-events:auto;display:flex;align-items:center;justify-content:center;background:rgba(6,9,8,.72);padding:16px}
.hz-panel{background:var(--hz-panel);border:1px solid var(--hz-edge);border-radius:8px;padding:24px 28px;max-width:min(860px,96vw);max-height:96vh;overflow:auto}
.hz-title{margin:0 0 4px;font-size:1.8em;letter-spacing:.04em}
.hz-subtitle{margin:0 0 18px;color:var(--hz-dim)}
.hz-cards{display:flex;gap:14px;flex-wrap:wrap;justify-content:center}
.hz-card{all:unset;box-sizing:border-box;cursor:pointer;display:flex;flex-direction:column;gap:8px;width:240px;min-height:170px;padding:14px;background:#151d19;border:2px solid var(--hz-edge);border-radius:6px;color:var(--hz-ink)}
.hz-card:hover,.hz-card:focus-visible,.hz-card[data-focused="true"]{border-color:var(--hz-accent);outline:2px solid var(--hz-accent);outline-offset:2px}
.hz-card[data-rarity="Rare"]{border-style:dashed}
.hz-card[data-rarity="Epic"]{border-style:double;border-width:4px}
.hz-card[data-rarity="Legendary"]{border-style:solid;border-width:4px;box-shadow:inset 0 0 0 2px #151d19,inset 0 0 0 4px var(--hz-xp)}
.hz-card-head{display:flex;align-items:center;gap:10px}
.hz-hotkey{display:inline-block;min-width:1.5em;padding:0 6px;text-align:center;font-weight:700;border:1px solid var(--hz-dim);border-radius:3px;color:var(--hz-dim)}
.hz-rarity{font-size:.85em;letter-spacing:.06em;text-transform:uppercase}
.hz-card-name{font-size:1.15em;font-weight:700}
.hz-card-desc{color:var(--hz-dim);font-size:.95em}
.hz-card-tag{margin-top:auto;font-size:.8em;color:var(--hz-dim);text-transform:uppercase;letter-spacing:.06em}
.hz-actions{display:flex;gap:12px;justify-content:center;flex-wrap:wrap;margin-top:20px}
.hz-button{all:unset;box-sizing:border-box;cursor:pointer;padding:9px 18px;border:1px solid var(--hz-edge);border-radius:4px;background:#1b2520;color:var(--hz-ink)}
.hz-button:hover,.hz-button:focus-visible{border-color:var(--hz-accent);outline:2px solid var(--hz-accent);outline-offset:2px}
.hz-button-primary{background:#27402a;font-weight:700}
.hz-stats{margin:18px 0 0;display:grid;gap:6px}
.hz-stat{display:flex;justify-content:space-between;gap:32px;border-bottom:1px solid var(--hz-edge);padding-bottom:4px}
.hz-stat dt{color:var(--hz-dim)}
.hz-stat dd{margin:0;font-weight:700;font-variant-numeric:tabular-nums}
`;
