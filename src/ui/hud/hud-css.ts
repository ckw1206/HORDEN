/**
 * `ui/hud/hud-css` — the HUD's stylesheet in the compact Dock layout (UI v3 §5.4, C5–C7; `08` §6.5).
 * Plain CSS reading the `--hz-*` tokens of `ui/root/ui-tokens`, so it holds no colour literal.
 *
 * Every dimension is at 1× UI scale; `.hz-hud` is zoomed by `--hz-ui-scale`, which the run UI
 * root sets from the UI-scale setting, clamped to the window's height (`08` §11.1). The narrow
 * layout (`R-28.13`) reads the viewport's width. The top-left and top-right windows each take at
 * most half the HUD's width less the safe margin and a gap, so they never meet; while the boss
 * window sits top-centre the top-right one takes at most its side of it, and on a narrower HUD
 * the boss window drops to its own row (see `BOSS_ROW_MIN_PX`). The top-right chips wrap rather
 * than leave the window and a number never breaks (`08` §6.5). A label or tag wraps only between words,
 * never between two CJK characters, and a numeric readout keeps one line, so a squeezed flex row
 * or a shrink-to-fit tag grows to its words instead of stacking characters. The boss head row
 * wraps, so its name, Enraged tag, phase readout and pips stay inside the boss window (`08`
 * §6.6). At a UI scale of 1.3 or more the root marks `data-ui-wrap` on itself so the ability
 * slots wrap onto a second row (UI v2 §8). High-contrast HUD (`08` §11.1) is
 * `data-high-contrast` on the root.
 *
 * The dock is 56% of the width (at least 620px) and two columns: vitals, then a rule, then the
 * slots and the ultimate. Icons are inline SVG in `currentColor` (UI v3 §4.2), so colour stays a
 * token. Status icon tiles take their kind's element colour; the word and count stay beside it.
 *
 * Motion (UI v2 §7): bar fills move over 200ms with a ghost segment trailing a loss; the
 * ultimate gets a one-shot 400ms shine when ready; the round banner slides down from under the
 * boss bar over its `PRES_EVENT_BANNER_S` life. Reduced motion (the media query or
 * `data-reduce-motion` on the root) makes bars instant, keeps the gold ring without the shine
 * and shows the banner in place.
 */

import {
  HUD_HURT_FLASH_S,
  HUD_LEVEL_FLASH_S,
  HUD_LOW_HEALTH_PULSE_S,
  HUD_NARROW_PX,
  PRES_EVENT_BANNER_S,
} from "../store";

const LABEL =
  "font-family:var(--hz-font-label);text-transform:var(--hz-label-case);letter-spacing:var(--hz-label-tracking)";
const SWEEP =
  "conic-gradient(color-mix(in srgb,var(--hz-ink) 55%,transparent) calc(var(--hz-cooldown,0) * 1%),transparent 0)";
/** Reactions that move or flash (`R-28.13`): reduced motion swaps each for a calm, motionless form. */
const CALM = [".hz-vignette-hurt", ".hz-vignette-low", ".hz-xp-flash"];
const NO_MOTION = [
  ".hz-bar-fill",
  ".hz-bar-ghost",
  ".hz-bar-shield",
  ".hz-event-banner",
  '.hz-ult[data-ready="true"] .hz-slot-ult::after',
];

/**
 * The HUD width (its own zoomed width W, read by the `hz-hud` container query) from which the boss
 * window keeps the top-centre spot (`08` §6.5). The boss window is 44% of W, centred, so each side
 * has (100% - 44%) / 2 = 28% of W for the safe margin (24px), a gap (`--hz-space-1`, 4px) and a
 * top window. The top-right window is capped at that share, 28% - 24 - 4, and its chips wrap
 * inside it; the top-left window is a fixed 310px, so it fits when 0.28W - 24 - 4 >= 310, that is
 * W >= 1207.2. Below `HUD_NARROW_PX` of viewport width the top-left window is 230px, so there the
 * threshold is conservative. Below 1208px the boss window takes its own row under the taller of the
 * two top windows, centred and as wide as the dock (56% of W, at least 620px, at most the row), and
 * the cap no longer binds there: each top window gets half the row. With no boss the top-right
 * window is not capped beyond half the HUD's width.
 */
const BOSS_ROW_MIN_PX = 1208;

export const HUD_CSS = `
.hz-hud{position:absolute;inset:0;container:hz-hud/inline-size;pointer-events:none;user-select:none;zoom:var(--hz-ui-scale,1);font-family:var(--hz-font-body);font-size:var(--hz-fs-14);color:var(--hz-ink)}
.hz-hud:lang(zh-Hant){--hz-font-body:var(--hz-font-cjk-body);--hz-label-case:none;--hz-label-tracking:0;--hz-fs-11:14px;--hz-fs-13:14px}
.hz-hud svg{flex:none;display:block}
.hz-hud .hz-tag{display:inline-flex;align-items:center;gap:4px;padding:1px 6px;${LABEL};font-size:var(--hz-fs-11);color:var(--hz-ink);background:var(--hz-cream);border:2px solid var(--hz-ink)}
.hz-hud .hz-tag[data-kind="category"]{color:var(--hz-cream);background:var(--hz-ink)}
.hz-hud .hz-tag[data-kind="status"]{background:var(--hz-cream);padding-left:0}
.hz-hud .hz-key{display:inline-block;min-width:18px;padding:1px 5px;text-align:center;font-family:var(--hz-font-label);font-size:var(--hz-fs-11);color:var(--hz-cream);background:var(--hz-ink);border-bottom:2px solid var(--hz-bark)}
.hz-hud-window{background:var(--hz-panel);border:3px solid var(--hz-ink);box-shadow:var(--hz-shadow);padding:var(--hz-space-2) var(--hz-space-3)}
.hz-root[data-high-contrast="true"] .hz-hud-window{background:var(--hz-cream);border-width:4px}
.hz-label{${LABEL};font-size:var(--hz-fs-11);color:var(--hz-ink-soft)}
.hz-bar-text{display:inline-block;font-family:var(--hz-font-label);font-size:var(--hz-fs-13);font-variant-numeric:tabular-nums}
.hz-hud .hz-label,.hz-hud .hz-tag{word-break:keep-all}
.hz-bar-text,.hz-level,.hz-timer,.hz-wave>.hz-label{white-space:nowrap}
.hz-bar{position:relative;height:18px;background:var(--hz-sand);border:2px solid var(--hz-ink);box-shadow:var(--hz-well-inset);overflow:hidden}
.hz-bar-fill,.hz-bar-ghost{position:absolute;left:0;top:0;bottom:0;transition:width .2s steps(4)}
.hz-bar-ghost{transition-delay:.2s}
.hz-icon-mono{font-family:var(--hz-font-label);font-size:var(--hz-fs-16)}

.hz-hud-top-left{position:absolute;top:var(--hz-safe);left:var(--hz-safe);box-sizing:border-box;width:310px;max-width:calc(50% - var(--hz-safe) - var(--hz-space-1));display:flex;flex-direction:column;gap:var(--hz-space-1)}
.hz-region-name{display:flex;align-items:center;gap:6px;${LABEL};font-size:var(--hz-fs-14)}
.hz-objective{font-size:var(--hz-fs-16)}
.hz-wave{display:flex;flex-direction:column;gap:var(--hz-space-1);padding-bottom:var(--hz-space-4)}
.hz-wave-strip{display:flex;gap:var(--hz-space-1)}
.hz-wave-seg{position:relative;flex:1;height:10px;background:var(--hz-sand);border:2px solid var(--hz-ink)}
.hz-wave-seg[data-state="done"]{background:var(--hz-go)}
.hz-wave-seg[data-state="current"]{background:var(--hz-gold)}
.hz-wave-elite{position:absolute;top:calc(100% + 2px);right:-2px}

.hz-hud-top-right{position:absolute;top:var(--hz-safe);right:var(--hz-safe);max-width:calc(50% - var(--hz-safe) - var(--hz-space-1));box-sizing:border-box;display:flex;flex-direction:column;align-items:flex-end;gap:var(--hz-space-1)}
.hz-timer{display:flex;align-items:center;gap:var(--hz-space-2);font-family:var(--hz-font-label);font-size:var(--hz-fs-32);line-height:1;font-variant-numeric:tabular-nums}
.hz-timer .hz-label{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.hz-hud-chips{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:var(--hz-space-1)}
.hz-hud-chip{display:flex;align-items:center;gap:6px;white-space:nowrap;padding:2px 8px 2px 2px;background:var(--hz-cream);border:2px solid var(--hz-ink);font-family:var(--hz-font-label);font-size:var(--hz-fs-13);font-variant-numeric:tabular-nums}
.hz-chip-glyph{display:flex;flex:none;align-items:center;justify-content:center;width:20px;height:20px;border-right:2px solid var(--hz-ink);margin:-2px 0}
.hz-chip-glyph[data-kind="essence"]{background:var(--hz-essence)}
.hz-chip-glyph[data-kind="gold"]{background:var(--hz-coin)}
.hz-loot-toasts{position:absolute;right:var(--hz-safe);top:30%;display:flex;flex-direction:column;gap:var(--hz-space-1);align-items:flex-end;pointer-events:none}
.hz-loot-toast{display:flex;align-items:center;gap:8px;padding:4px 10px;font-family:var(--hz-font-label);font-size:var(--hz-fs-13);background:var(--hz-cream);border:3px solid var(--hz-ink);border-left-width:10px;box-shadow:var(--hz-shadow)}
.hz-loot-toast[data-rarity="common"]{border-left-color:var(--hz-rarity-common)}
.hz-loot-toast[data-rarity="rare"]{border-left-color:var(--hz-rarity-rare)}
.hz-loot-toast[data-rarity="epic"]{border-left-color:var(--hz-rarity-epic)}
.hz-loot-toast[data-rarity="ultimate"]{border-left-color:var(--hz-rarity-ultimate)}
.hz-round{font-family:var(--hz-font-label);font-size:var(--hz-fs-13);font-variant-numeric:tabular-nums}

.hz-scene-marker{position:absolute;bottom:var(--hz-safe);left:50%;transform:translateX(-50%);padding:2px 10px;background:var(--hz-danger);color:var(--hz-cream);border:2px solid var(--hz-ink);font-family:var(--hz-font-label);font-size:var(--hz-fs-13);letter-spacing:.08em;pointer-events:none}
.hz-hud-top{display:contents}
.hz-hud-top-centre{position:absolute;top:var(--hz-safe);left:50%;transform:translateX(-50%);width:44%;display:flex;flex-direction:column;align-items:center;gap:var(--hz-space-2)}
.hz-boss{align-self:stretch;display:flex;flex-direction:column;gap:var(--hz-space-1)}
.hz-boss-head{display:flex;flex-wrap:wrap;align-items:center;gap:var(--hz-space-1) var(--hz-space-2)}
.hz-boss-head .hz-label{color:var(--hz-ink);font-size:var(--hz-fs-14)}
.hz-boss-plate{display:flex;align-items:center;justify-content:center;width:22px;height:22px;color:var(--hz-cream);background:var(--hz-boss);border:2px solid var(--hz-ink)}
.hz-boss-enraged{color:var(--hz-ink);background:var(--hz-cream);outline:2px solid var(--hz-danger)}
.hz-boss-pips{display:flex;gap:var(--hz-space-1);margin-left:auto}
.hz-pip{width:12px;height:12px;background:var(--hz-sand);border:2px solid var(--hz-ink)}
.hz-pip[data-lit="true"]{background:var(--hz-boss)}
.hz-bar-boss{height:20px}
.hz-bar-boss .hz-bar-fill{background:var(--hz-boss)}
.hz-bar-boss .hz-bar-ghost{background:color-mix(in srgb,var(--hz-boss) 40%,var(--hz-cream))}
.hz-event-banner{max-width:100%;display:flex;flex-direction:column;align-items:center;gap:2px;padding:var(--hz-space-2) var(--hz-space-5);text-align:center;background:var(--hz-gold);border:3px solid var(--hz-ink);box-shadow:var(--hz-shadow);animation:hz-banner-in ${PRES_EVENT_BANNER_S}s steps(48) both}
.hz-event-name{${LABEL};font-size:var(--hz-fs-22)}
.hz-event-desc{font-size:var(--hz-fs-16)}
@keyframes hz-banner-in{0%{opacity:0;transform:translateY(-8px)}6%,100%{opacity:1;transform:none}}

.hz-dock{position:absolute;left:50%;bottom:var(--hz-safe);transform:translateX(-50%);box-sizing:border-box;width:56%;min-width:620px;display:flex;align-items:center;gap:var(--hz-space-4);padding:var(--hz-space-2) var(--hz-space-3) var(--hz-space-3)}
.hz-dock-vitals{flex:1;min-width:0;display:flex;flex-direction:column;gap:6px}
.hz-dock-rule{align-self:stretch;width:3px;background:var(--hz-track)}
.hz-dock-status{position:absolute;left:-3px;bottom:calc(100% + var(--hz-space-2))}
.hz-health{display:flex;flex-direction:column;gap:6px}
.hz-health-head{display:flex;align-items:center;gap:var(--hz-space-2)}
.hz-heart{display:flex;align-items:center;justify-content:center;width:24px;height:24px;box-sizing:border-box;background:var(--hz-hp);border:2px solid var(--hz-ink)}
.hz-health-head>.hz-label{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
.hz-hp-text{font-size:var(--hz-fs-22);line-height:1}
.hz-health-spacer{flex:1}
.hz-bar-health{height:20px}
.hz-bar-health .hz-bar-fill{background:var(--hz-hp)}
.hz-bar-health .hz-bar-ghost{background:color-mix(in srgb,var(--hz-hp) 40%,var(--hz-cream))}
.hz-bar-shield{position:absolute;top:0;bottom:0;background:var(--hz-shield);border-left:2px solid var(--hz-ink);transition:left .2s steps(4),width .2s steps(4)}
.hz-hud .hz-shield-text{background:var(--hz-shield)}
.hz-xp{display:flex;align-items:center;gap:var(--hz-space-2)}
.hz-level{flex:none;padding:1px 6px;font-family:var(--hz-font-label);font-size:var(--hz-fs-11);color:var(--hz-cream);background:var(--hz-ink)}
.hz-level .hz-label{color:inherit}
.hz-bar-xp{flex:1;height:10px}
.hz-bar-xp .hz-bar-fill{background:var(--hz-xp)}
.hz-bar-xp[data-maxed="true"] .hz-bar-fill{background:var(--hz-gold)}
.hz-xp .hz-bar-text{font-size:var(--hz-fs-11);color:var(--hz-ink-soft)}
.hz-status{display:flex;gap:var(--hz-space-1)}
.hz-status-icon{display:flex;align-items:center;justify-content:center;width:18px;height:18px;margin:-1px 4px -1px 0;border-right:2px solid var(--hz-ink);background:var(--hz-sand)}
.hz-status-chip[data-testid="hud-status-Burn"] .hz-status-icon{background:var(--hz-el-fire)}
.hz-status-chip[data-testid="hud-status-Slow"] .hz-status-icon,.hz-status-chip[data-testid="hud-status-Freeze"] .hz-status-icon{background:var(--hz-el-water)}
.hz-status-chip[data-testid="hud-status-Shock"] .hz-status-icon{background:var(--hz-el-lightning)}
.hz-status-chip[data-testid="hud-status-Poison"] .hz-status-icon{background:var(--hz-go)}
.hz-status-chip[data-testid="hud-status-Vulnerability"] .hz-status-icon{background:var(--hz-el-shadow)}
.hz-dash{position:relative;display:flex;align-items:center;gap:7px}
.hz-stun-bar{position:absolute;left:0;right:0;top:-10px;height:6px;background:var(--hz-sand);border:2px solid var(--hz-ink);box-sizing:content-box}
.hz-stun-fill{height:100%;width:calc(var(--hz-stun,0) * 1%);background:var(--hz-el-water);transition:width 0.1s linear}
.hz-dash-icon{color:var(--hz-ink)}
.hz-dash-pip{width:12px;height:12px;background:var(--hz-sand);border:2px solid var(--hz-ink);transform:rotate(45deg)}
.hz-dash-pip[data-state="lit"]{background:var(--hz-go)}
.hz-dash-pip[data-state="recharging"]{background:conic-gradient(var(--hz-sand) calc(var(--hz-recharge,0) * 1%),var(--hz-go) 0)}
.hz-dock-abilities{display:flex;align-items:center;gap:var(--hz-space-3)}
.hz-dock-slots{display:flex;gap:var(--hz-space-2)}
.hz-slot-attr{width:40px;height:40px;border-width:2px;border-radius:50%}
.hz-root[data-ui-wrap="true"] .hz-dock-slots{flex-wrap:wrap;width:calc(56px * 2 + var(--hz-space-2))}
.hz-slot{position:relative;flex:none;width:56px;height:56px;box-sizing:border-box;display:flex;align-items:center;justify-content:center;background:var(--hz-sand);border:3px solid var(--hz-ink);box-shadow:var(--hz-well-inset)}
.hz-slot[data-state="empty"]{border-style:dashed;background:color-mix(in srgb,var(--hz-sand) 50%,transparent);box-shadow:none}
.hz-slot-art{position:relative;display:flex;align-items:center;justify-content:center;color:var(--hz-ink)}
.hz-slot-sweep{position:absolute;inset:0;background:${SWEEP}}
.hz-root[data-high-contrast="true"] .hz-slot-sweep{background:repeating-linear-gradient(45deg,var(--hz-ink) 0 2px,transparent 2px 6px),${SWEEP};-webkit-mask:conic-gradient(var(--hz-ink) calc(var(--hz-cooldown,0) * 1%),transparent 0);mask:conic-gradient(var(--hz-ink) calc(var(--hz-cooldown,0) * 1%),transparent 0)}
.hz-slot-badge{position:absolute;right:-3px;bottom:-3px;min-width:18px;padding:0 3px;text-align:center;font-family:var(--hz-font-label);font-size:var(--hz-fs-11);color:var(--hz-cream);background:var(--hz-ink)}
.hz-slot-seconds{position:absolute;font-family:var(--hz-font-label);font-size:var(--hz-fs-22);color:var(--hz-cream);text-shadow:var(--hz-ink-outline)}
.hz-slot-key{position:absolute;left:-7px;top:-9px}
.hz-ult{display:flex;flex-direction:column;align-items:center;gap:var(--hz-space-1)}
.hz-slot-ult{width:72px;height:72px;overflow:visible}
.hz-slot-ult .hz-slot-sweep{overflow:hidden}
.hz-ult[data-ready="true"] .hz-slot-ult{background:var(--hz-gold);box-shadow:0 0 0 3px var(--hz-gold),0 0 0 5px var(--hz-ink)}
.hz-ult[data-ready="true"] .hz-slot-ult::after{content:"";position:absolute;inset:0;background:linear-gradient(115deg,transparent 35%,var(--hz-cream) 50%,transparent 65%);transform:translateX(-120%);animation:hz-ult-shine .4s steps(8) 1 forwards}
@keyframes hz-ult-shine{to{transform:translateX(120%);opacity:0}}
.hz-ult-caption{min-height:14px;font-family:var(--hz-font-label);font-size:var(--hz-fs-11);${LABEL}}
.hz-hud-portal{position:absolute;bottom:calc(100% + var(--hz-space-4));left:50%;transform:translateX(-50%)}
.hz-portal{display:flex;align-items:center;gap:var(--hz-space-2);white-space:nowrap}
.hz-portal-ring{width:26px;height:26px;border:2px solid var(--hz-ink);border-radius:50%;background:conic-gradient(var(--hz-go) calc(var(--hz-charge,0) * 1%),var(--hz-sand) 0)}
.hz-vignette-hurt,.hz-vignette-low{position:absolute;inset:0;pointer-events:none}
.hz-vignette-hurt{box-shadow:inset 0 0 140px 30px color-mix(in srgb,var(--hz-hp) calc(var(--hz-hurt,.5) * 85%),transparent);animation:hz-hurt ${HUD_HURT_FLASH_S}s ease-out both}
@keyframes hz-hurt{0%{opacity:1}100%{opacity:0}}
.hz-vignette-low{box-shadow:inset 0 0 120px 24px color-mix(in srgb,var(--hz-hp) 55%,transparent);animation:hz-low ${HUD_LOW_HEALTH_PULSE_S}s ease-in-out infinite}
@keyframes hz-low{0%,100%{opacity:.25}50%{opacity:1}}
.hz-xp{position:relative}
.hz-xp-flash{position:absolute;inset:-4px -6px;pointer-events:none;background:linear-gradient(100deg,transparent 30%,var(--hz-gold-pale) 50%,transparent 70%);border:2px solid var(--hz-gold);animation:hz-xp-flash ${HUD_LEVEL_FLASH_S}s ease-out both}
@keyframes hz-xp-flash{0%{opacity:1;transform:translateX(-30%)}60%{opacity:1}100%{opacity:0;transform:translateX(30%)}}
.hz-threats{position:absolute;inset:0;pointer-events:none}
.hz-threat{position:absolute;width:0;height:0;transform:translate(-50%,-50%) rotate(var(--hz-threat-angle,0deg));border-left:11px solid transparent;border-right:11px solid transparent;border-bottom:22px solid var(--hz-boss);filter:drop-shadow(0 0 0 var(--hz-ink)) drop-shadow(2px 2px 0 var(--hz-ink))}
.hz-threat[data-kind="elite"]{border-bottom-color:var(--hz-gold);border-left-width:8px;border-right-width:8px;border-bottom-width:16px}
@media (max-width:${HUD_NARROW_PX - 1}px){
.hz-hud-top-left{width:230px}
.hz-dock{width:calc(100% - 2 * var(--hz-safe));min-width:0;flex-wrap:wrap;justify-content:center;gap:var(--hz-space-2)}
.hz-dock-vitals{flex:1 1 100%}
.hz-dock-rule{display:none}
.hz-dock-abilities{flex:1 1 100%;justify-content:center;gap:var(--hz-space-2)}
.hz-dock-slots{flex-wrap:wrap;justify-content:center}
}
@container hz-hud (width >= ${BOSS_ROW_MIN_PX}px){
.hz-hud-top:has(.hz-boss) .hz-hud-top-right{max-width:calc(28% - var(--hz-safe) - var(--hz-space-1))}
}
@container hz-hud (width < ${BOSS_ROW_MIN_PX}px){
.hz-hud-top{position:absolute;top:var(--hz-safe);left:var(--hz-safe);right:var(--hz-safe);display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start;gap:var(--hz-space-1) calc(2 * var(--hz-space-1))}
.hz-hud-top-left,.hz-hud-top-right{position:static;max-width:100%}
.hz-hud-top-right{justify-self:end}
.hz-hud-top-centre{position:static;transform:none;grid-column:1/-1;justify-self:center;width:min(100%,max(620px,calc((100% + 2 * var(--hz-safe)) * .56)))}
}
@media (prefers-reduced-motion:reduce){${NO_MOTION.join(",")}{animation:none;transition:none}}
${NO_MOTION.map((s) => `.hz-root[data-reduce-motion="true"] ${s}`).join(",")}{animation:none;transition:none}
@media (prefers-reduced-motion:reduce){.hz-vignette-hurt{animation:hz-hurt-calm ${HUD_HURT_FLASH_S}s linear both}.hz-vignette-low{animation:none}.hz-xp-flash{display:none}}
${CALM.map((s) => `.hz-root[data-reduce-motion="true"] ${s}`).join(",")}{animation:none}
.hz-root[data-reduce-motion="true"] .hz-vignette-hurt{animation:hz-hurt-calm ${HUD_HURT_FLASH_S}s linear both}
.hz-root[data-reduce-motion="true"] .hz-xp-flash{display:none}
@keyframes hz-hurt-calm{0%{opacity:.35}100%{opacity:0}}
`;
