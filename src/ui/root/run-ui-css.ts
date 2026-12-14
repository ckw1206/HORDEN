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
 * Each component stylesheet is loaded once, by its host: this sheet carries the HUD's and the
 * settings panel's (the panel opens over Pause); the hub shell carries the hub tabs'.
 *
 * The HUD's rules are `ui/hud`'s own (`HUD_CSS`, Dock layout), including its motion and their
 * reduced-motion fallbacks: the `prefers-reduced-motion` media query and
 * `data-reduce-motion="true"` on the root, which the app sets from the persisted setting
 * (`08` §12.3).
 */

import { HUD_CSS } from "../hud";
import { SETTINGS_CSS } from "../settings";
import { buildUiCustomProperties } from "./ui-tokens";

export const RUN_UI_CSS = `
.hz-root{position:fixed;inset:0;z-index:10;pointer-events:none;font:16px/1.35 system-ui,"Segoe UI",Roboto,sans-serif;color:var(--hz-ink);${buildUiCustomProperties()}}
.hz-root *{box-sizing:border-box}
${HUD_CSS}
${SETTINGS_CSS}
.hz-overlay{position:absolute;inset:0;pointer-events:auto;display:flex;align-items:center;justify-content:center;background:var(--hz-scrim);padding:16px}
.hz-run-loading{background:var(--hz-ground)}
.hz-run-loading .hz-window{width:min(420px,90%)}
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
.hz-actions{display:flex;gap:12px;justify-content:center;flex-wrap:wrap;margin-top:20px}
.hz-overlay .hz-btn:not(.hz-v2 *){all:unset;box-sizing:border-box;cursor:pointer;padding:9px 18px;border:3px solid var(--hz-edge);border-radius:999px;background:var(--hz-white);color:var(--hz-ink);font-weight:700}
.hz-overlay .hz-btn[data-variant="primary"]:not(.hz-v2 *){background:var(--hz-gold);font-weight:800}
.hz-overlay .hz-btn:hover:not(.hz-v2 *),.hz-overlay .hz-btn:focus-visible:not(.hz-v2 *){background:var(--hz-hover);outline:4px solid var(--hz-accent);outline-offset:2px}
.hz-stats{margin:18px 0 0;display:grid;gap:6px}
.hz-stat{display:flex;justify-content:space-between;gap:32px;border-bottom:2px solid var(--hz-track);padding-bottom:4px}
.hz-stat dt{color:var(--hz-ink-soft)}
.hz-stat dd{margin:0;font-weight:800;font-variant-numeric:tabular-nums}
`;
