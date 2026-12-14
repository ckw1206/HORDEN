/**
 * `ui/hud/hud-css` — the HUD's stylesheet (design system: HudScreen, WavePanel, HealthBar, ExpBar,
 * SkillBar, SkillSlot, Minimap, ObjectiveCard; `08` §6.5, §6.10). Plain CSS reading the `--hz-*`
 * tokens of `ui/root/ui-tokens`, so it holds no colour literal.
 *
 * Layout, each `--hz-safe` from its edges: the wave panel top-left (cream); the minimap with the
 * timer pill under it and then the objective card top-right; the boss bar and the event banner
 * top-centre; and bottom-centre the vitals (HP over Lv/EXP, status chips above them) beside the
 * skill bar (abilities, ultimate, Flash). Every panel is a cream card with the ink border (`--hz-hud-card`); navy is only for wells (slots, HP frame, keycaps). The
 * bottom row wraps onto two lines when the HUD is too narrow for it, and below `HUD_NARROW_PX`
 * of viewport width the vitals take their own line (`R-28.13`). While a boss is up the boss
 * window keeps the top-centre spot only on a HUD wide enough for it (`BOSS_ROW_MIN_PX`); below
 * that it takes its own row under the two top corners, as the round banner does without a boss only
 * below `BANNER_BESIDE_MIN_PX`. A slot with cooldown left is veiled and swept (`data-cooling`);
 * nothing in the HUD has a hover or focus state, because nothing in it takes input (`08` §10.7).
 * A label wraps only between words, never
 * between two CJK characters, and a numeric readout keeps one line (`08` §6.5).
 *
 * Every dimension is at 1× UI scale; `.hz-hud` is zoomed by `--hz-ui-scale`, which the run UI
 * root sets from the UI-scale setting, clamped to the window's height (`08` §11.1). At a UI scale
 * of 1.3 or more the root marks `data-ui-wrap` so the ability slots wrap onto a second row (UI v2
 * §8). High contrast (`08` §11.1) is `data-high-contrast` on the root: glass turns opaque and
 * frames thicken.
 *
 * Motion (UI v2 §7): the HP fill moves over 200ms with a pale ghost trailing a loss; low health
 * pulses the HP frame; the ultimate gets a one-shot 400ms shine when ready; the round banner
 * slides down over its `PRES_EVENT_BANNER_S` life. Reduced motion (the media query or
 * `data-reduce-motion` on the root) makes bars instant, holds the low-health glow still, keeps
 * the ready glow without the shine and shows the banner in place. Only one thing glows gold at a
 * time: the ready ultimate. Flash has a gold frame but no glow.
 */

import {
  HUD_HURT_FLASH_S,
  HUD_LEVEL_FLASH_S,
  HUD_LOW_HEALTH_PULSE_S,
  HUD_NARROW_PX,
  PRES_EVENT_BANNER_S,
} from "../store";

/** The design system's outlined numerals: cream text inside a 2px ink outline, eight ways. */
const OUTLINE =
  "color:var(--hz-cream);text-shadow:-2px 0 0 var(--hz-ink),2px 0 0 var(--hz-ink),0 -2px 0 var(--hz-ink),0 2px 0 var(--hz-ink),-1px -1px 0 var(--hz-ink),1px 1px 0 var(--hz-ink),-1px 1px 0 var(--hz-ink),1px -1px 0 var(--hz-ink)";
const DIM = (alpha: number) => `color-mix(in srgb,var(--hz-navy-900) ${alpha}%,transparent)`;
/** The cooling veil: the share still to run is dark and the rest of the slot lightly dimmed. */
const SWEEP = `conic-gradient(${DIM(78)} calc(var(--hz-cooldown,0) * 1%),${DIM(20)} 0)`;
const GLASS =
  "background:var(--hz-hud-card);border:var(--hz-line-2) solid var(--hz-ink);box-shadow:var(--hz-shadow-panel);color:var(--hz-ink)";
const CREAM_PANEL =
  "background:var(--hz-cream);border:var(--hz-line-2) solid var(--hz-ink);border-radius:var(--hz-radius-md);box-shadow:var(--hz-shadow-panel)";
const DIAMOND =
  'content:"";flex:none;width:10px;height:10px;background:var(--hz-gold);transform:rotate(45deg);border:1px solid var(--hz-ink)';
/** Reactions that move or flash (`R-28.13`): reduced motion swaps each for a calm, motionless form. */
const CALM = [".hz-vignette-hurt", ".hz-vignette-low", ".hz-xp-flash"];
const NO_MOTION = [
  ".hz-hp-fill",
  ".hz-hp-ghost",
  ".hz-hp-shield",
  '.hz-hp[data-low="true"] .hz-hp-frame',
  ".hz-exp-fill",
  ".hz-bar-fill",
  ".hz-bar-ghost",
  ".hz-stun-fill",
  ".hz-event-banner",
  '.hz-ult[data-ready="true"] .hz-slot-ult::after',
];

/**
 * The HUD width (its own zoomed width W, read by the `hz-hud` container query) from which the boss
 * window keeps the top-centre spot (`08` §6.5). The boss window is 44% of W, centred, so each side
 * has (100% - 44%) / 2 = 28% of W for the safe margin (24px), a gap (`--hz-space-1`, 4px) and a
 * corner. The wave panel is at most 320px wide (it is the wider corner; the top-right column is
 * the 200px objective card), so it fits when 0.28W - 24 - 4 >= 320, that is W >= 1242.9. Below
 * 1243px the boss window takes its own row under the taller of the two corners, centred, as wide
 * as 56% of the HUD (at least 620px, at most the row).
 */
const BOSS_ROW_MIN_PX = 1243;

/**
 * The HUD width from which the round banner, with no boss up, stays on the top row between the
 * two corners below `BOSS_ROW_MIN_PX` instead of taking the boss's row: each side of the centre
 * keeps the safe margin (24px), the 320px wave panel and a gap (`--hz-space-2`, 8px), which leaves
 * the banner W - 704px, at least 256px from W = 960.
 */
const BANNER_BESIDE_MIN_PX = 960;

/**
 * A keyed slot's prompt sits on its own line over the slot, in the slot's column, so a long key
 * name widens the column instead of covering the icon or the next keycap. The prompt's foot rests
 * `PROMPT_OVERLAP_PX` into the slot's 5px frame (2px border, 3px padding), short of the icon tile;
 * the line is `PROMPT_RISE_PX` tall and the column is pulled up by as much, so the slot stays where
 * it is in the tray and the tray keeps its height. A taller prompt (a pad glyph) grows upward.
 * A name wider than the slot may reach `PROMPT_SPILL_PX` past its column on each side, under half
 * the 8px gap between slots, so two long names stay apart and the bottom row keeps one line at the
 * `R-1.22` floor with the 125% UI scale.
 */
const PROMPT_OVERLAP_PX = 4;
const PROMPT_RISE_PX = 14;
const PROMPT_SPILL_PX = 3;

export const HUD_CSS = `
.hz-hud{position:absolute;inset:0;container:hz-hud/inline-size;pointer-events:none;user-select:none;zoom:var(--hz-ui-scale,1);font-family:var(--hz-font-ui);font-size:var(--hz-fs-14);color:var(--hz-ink);-webkit-font-smoothing:antialiased}
.hz-hud:lang(zh-Hant){--hz-fs-11:14px;--hz-fs-13:14px}
.hz-hud *{box-sizing:border-box}
.hz-hud svg{flex:none;display:block}
.hz-hud .hz-visually-hidden{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.hz-hud .hz-key,.hz-hud .hz-altar-key{display:inline-flex;white-space:nowrap;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 4px;font:700 12px/12px var(--hz-font-key);color:var(--hz-cream);background:var(--hz-ink);border:1px solid var(--hz-navy-500);border-bottom-width:2px;border-radius:var(--hz-radius-xs)}
.hz-hud .hz-tag{display:inline-flex;align-items:center;gap:4px;padding:1px 6px;font:700 var(--hz-fs-12)/16px var(--hz-font-ui);color:var(--hz-ink);background:var(--hz-cream);border:var(--hz-line-2) solid var(--hz-ink);border-radius:var(--hz-radius-xs)}
.hz-hud .hz-tag[data-kind="status"]{padding-left:0;overflow:hidden}
.hz-hud-glass{${GLASS};border-radius:var(--hz-radius-md)}
.hz-root[data-high-contrast="true"] .hz-hud-glass,.hz-root[data-high-contrast="true"] .hz-skillbar,.hz-root[data-high-contrast="true"] .hz-exp,.hz-root[data-high-contrast="true"] .hz-objective,.hz-root[data-high-contrast="true"] .hz-timer{background:var(--hz-hud-card);border-width:3px}
.hz-root[data-high-contrast="true"] .hz-wave-panel,.hz-root[data-high-contrast="true"] .hz-loot-toast{background:var(--hz-cream);border-width:3px}
.hz-bar-text{display:inline-block;font-variant-numeric:tabular-nums}
.hz-hud .hz-tag,.hz-region-name,.hz-objective-head{word-break:keep-all}
.hz-bar-text,.hz-exp-lv,.hz-exp-pct,.hz-timer,.hz-hp-text,.hz-wave-count{white-space:nowrap}
.hz-icon-mono{font:900 var(--hz-fs-16)/1 var(--hz-font-ui)}

.hz-hud-top-left{position:absolute;top:var(--hz-safe);left:var(--hz-safe);max-width:min(320px,calc(50% - var(--hz-safe) - var(--hz-space-1)))}
.hz-wave-panel{display:flex;flex-direction:column;gap:4px;min-width:min(260px,100%);padding:8px 12px 10px;${CREAM_PANEL}}
.hz-region-name{display:flex;align-items:center;gap:6px;font:900 var(--hz-fs-16)/20px var(--hz-font-ui)}
.hz-wave-count{font:700 var(--hz-fs-14)/18px var(--hz-font-ui);color:var(--hz-ink-soft)}
.hz-wave-count b{color:var(--hz-ink);font-variant-numeric:tabular-nums}
.hz-wave-row{display:flex;align-items:center;gap:6px}
.hz-wave-strip{flex:1;display:flex;gap:3px;padding:2px;background:var(--hz-sand);border:var(--hz-line-2) solid var(--hz-ink);border-radius:var(--hz-radius-xs);box-shadow:var(--hz-bevel-sunken)}
.hz-wave-seg{flex:1;height:8px;border-radius:1px;background:var(--hz-cream)}
.hz-wave-seg[data-state="done"]{background:linear-gradient(var(--hz-gold-light),var(--hz-gold-deep))}
.hz-wave-seg[data-state="current"]{background:linear-gradient(var(--hz-gold-light),var(--hz-gold));box-shadow:0 0 0 1px var(--hz-bark)}
.hz-wave-mark{display:grid;place-items:center;flex:none;width:26px;height:26px;color:var(--hz-cream);background:var(--hz-boss);border:var(--hz-line-2) solid var(--hz-ink);border-radius:var(--hz-radius-sm)}

.hz-hud-top-right{position:absolute;top:var(--hz-safe);right:var(--hz-safe);max-width:calc(50% - var(--hz-safe) - var(--hz-space-1));display:flex;flex-direction:column;align-items:flex-end;gap:10px}
.hz-hud-map{display:flex;flex-direction:column;align-items:center;gap:6px}
.hz-minimap{position:relative;flex:none;width:var(--hz-minimap);height:var(--hz-minimap);padding:6px;border-radius:var(--hz-radius-round);background:conic-gradient(from 200deg,var(--hz-gold-deep),var(--hz-gold-light),var(--hz-gold),var(--hz-bark),var(--hz-gold-deep));border:var(--hz-line-2) solid var(--hz-ink);box-shadow:var(--hz-shadow-panel)}
.hz-minimap-face{position:relative;width:100%;height:100%;border-radius:var(--hz-radius-round);background:radial-gradient(circle at 40% 35%,color-mix(in srgb,var(--hz-sand) 55%,var(--hz-earth)),var(--hz-earth));border:var(--hz-line-2) solid var(--hz-ink);box-shadow:inset 0 2px 8px color-mix(in srgb,var(--hz-ink) 45%,transparent);overflow:hidden}
.hz-minimap-walls{position:absolute;inset:0;width:100%;height:100%}
.hz-minimap-walls polygon{fill:color-mix(in srgb,var(--hz-sand) 75%,var(--hz-cream));stroke:var(--hz-bark);stroke-width:2;stroke-linejoin:round;vector-effect:non-scaling-stroke}
.hz-pin{position:absolute;width:8px;height:8px;margin:-4px 0 0 -4px;border-radius:var(--hz-radius-round);border:1px solid var(--hz-ink);background:var(--hz-hp)}
.hz-pin[data-kind="elite"]{width:10px;height:10px;margin:-5px 0 0 -5px;border:2px solid var(--hz-gold-deep)}
.hz-pin[data-kind="boss"]{width:12px;height:12px;margin:-6px 0 0 -6px;background:var(--hz-boss);border-width:2px}
.hz-pin[data-kind="objective"]{background:var(--hz-gold);transform:rotate(45deg);border-radius:1px}
.hz-pin[data-kind="player"]{left:50%;top:50%;width:0;height:0;margin:-8px 0 0 -6px;transform-origin:6px 8px;background:none;border:0;border-left:6px solid transparent;border-right:6px solid transparent;border-bottom:14px solid var(--hz-gold);border-radius:0;filter:drop-shadow(0 0 1px var(--hz-ink)) drop-shadow(0 0 1px var(--hz-ink))}
.hz-minimap-n{position:absolute;inset:0;transform:rotate(var(--hz-north,0deg));pointer-events:none}
.hz-minimap-n>span{position:absolute;top:-9px;left:50%;display:grid;place-items:center;width:20px;height:20px;margin-left:-10px;transform:rotate(calc(-1 * var(--hz-north,0deg)));font:900 11px/1 var(--hz-font-ui);color:var(--hz-cream);background:var(--hz-ink);border:2px solid var(--hz-gold);border-radius:var(--hz-radius-round)}
.hz-timer{display:inline-flex;align-items:center;gap:4px;padding:2px 10px;font:700 var(--hz-fs-14)/18px var(--hz-font-ui);font-variant-numeric:tabular-nums;color:var(--hz-ink);background:var(--hz-hud-card);border:var(--hz-line-2) solid var(--hz-ink);border-radius:var(--hz-radius-round);box-shadow:var(--hz-shadow-panel)}
.hz-objective{width:200px;padding:8px 12px;${GLASS};border-radius:var(--hz-radius-md)}
.hz-objective-head{display:flex;align-items:center;gap:6px;padding-bottom:4px;margin-bottom:6px;border-bottom:var(--hz-line-1) solid var(--hz-earth);font:900 var(--hz-fs-16)/20px var(--hz-font-ui)}
.hz-objective-head::before{${DIAMOND}}
.hz-objective ul{margin:0;padding:0;list-style:none}
.hz-objective li{display:flex;align-items:center;gap:6px;font:700 var(--hz-fs-14)/18px var(--hz-font-ui)}
.hz-objective li::before{${DIAMOND};width:7px;height:7px}

.hz-loot-toasts{position:absolute;right:var(--hz-safe);top:40%;display:flex;flex-direction:column;gap:var(--hz-space-1);align-items:flex-end;pointer-events:none}
.hz-loot-toast{display:flex;align-items:center;gap:8px;padding:4px 10px;font:700 var(--hz-fs-13)/18px var(--hz-font-ui);background:var(--hz-cream);border:var(--hz-line-2) solid var(--hz-ink);border-left-width:8px;border-radius:var(--hz-radius-sm);box-shadow:var(--hz-shadow-panel)}
.hz-loot-toast[data-rarity="common"]{border-left-color:var(--hz-rarity-common)}
.hz-loot-toast[data-rarity="rare"]{border-left-color:var(--hz-rarity-rare)}
.hz-loot-toast[data-rarity="epic"]{border-left-color:var(--hz-rarity-epic)}
.hz-loot-toast[data-rarity="ultimate"]{border-left-color:var(--hz-rarity-ultimate)}

.hz-scene-marker{position:absolute;bottom:var(--hz-safe);left:50%;transform:translateX(-50%);padding:2px 10px;background:var(--hz-danger);color:var(--hz-cream);border:var(--hz-line-2) solid var(--hz-ink);border-radius:var(--hz-radius-sm);font:700 var(--hz-fs-13)/18px var(--hz-font-ui);pointer-events:none}
.hz-hud-top{display:contents}
.hz-hud-top-centre{position:absolute;top:var(--hz-safe);left:50%;transform:translateX(-50%);width:44%;display:flex;flex-direction:column;align-items:center;gap:var(--hz-space-2)}
.hz-boss{align-self:stretch;display:flex;flex-direction:column;gap:6px;padding:6px 10px 8px}
.hz-boss-head{display:flex;flex-wrap:wrap;align-items:center;gap:var(--hz-space-1) var(--hz-space-2)}
.hz-boss-name{font:900 var(--hz-fs-16)/20px var(--hz-font-ui)}
.hz-boss-head .hz-bar-text{font:700 var(--hz-fs-13)/18px var(--hz-font-ui);color:var(--hz-ink-soft)}
.hz-boss-plate{display:grid;place-items:center;width:22px;height:22px;color:var(--hz-cream);background:var(--hz-boss);border:var(--hz-line-2) solid var(--hz-ink);border-radius:var(--hz-radius-xs)}
.hz-hud .hz-boss-enraged{color:var(--hz-cream);background:var(--hz-danger)}
.hz-boss-pips{display:flex;gap:var(--hz-space-1);margin-left:auto}
.hz-pip{width:10px;height:10px;transform:rotate(45deg);background:var(--hz-navy-700);border:1px solid var(--hz-ink)}
.hz-pip[data-lit="true"]{background:var(--hz-boss);box-shadow:0 0 0 1px var(--hz-cream)}
.hz-bar{position:relative;height:20px;background:var(--hz-navy-900);border:var(--hz-line-2) solid var(--hz-ink);border-radius:var(--hz-radius-sm);box-shadow:var(--hz-bevel-dark);overflow:hidden}
.hz-bar-fill,.hz-bar-ghost{position:absolute;left:0;top:0;bottom:0;transition:width .2s ease-out}
.hz-bar-ghost{background:var(--hz-gold-light);opacity:.85;transition:width .6s ease-out .25s}
.hz-bar-boss .hz-bar-fill{background:linear-gradient(color-mix(in srgb,var(--hz-boss) 60%,var(--hz-cream)),var(--hz-boss) 55%,color-mix(in srgb,var(--hz-boss) 70%,var(--hz-ink)))}
.hz-boss-text{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font:900 var(--hz-fs-13)/1 var(--hz-font-ui);${OUTLINE}}
.hz-event-banner{max-width:100%;display:flex;flex-direction:column;align-items:center;gap:2px;padding:var(--hz-space-2) var(--hz-space-5);text-align:center;background:linear-gradient(var(--hz-gold-light),var(--hz-gold) 55%,var(--hz-gold-deep));border:var(--hz-line-2) solid var(--hz-ink);border-radius:var(--hz-radius-md);box-shadow:var(--hz-bevel-gold),var(--hz-shadow-panel);animation:hz-banner-in ${PRES_EVENT_BANNER_S}s steps(48) both}
.hz-event-name{font:900 var(--hz-fs-22)/28px var(--hz-font-ui)}
.hz-event-desc{font:500 var(--hz-fs-16)/22px var(--hz-font-ui)}
@keyframes hz-banner-in{0%{opacity:0;transform:translateY(-8px)}6%,100%{opacity:1;transform:none}}

.hz-dock{position:absolute;left:50%;bottom:var(--hz-safe);transform:translateX(-50%);width:max-content;max-width:calc(100% - 2 * var(--hz-safe));display:flex;flex-wrap:wrap;justify-content:center;align-items:flex-end;gap:var(--hz-space-3) var(--hz-space-4)}
.hz-dock-vitals{position:relative;display:flex;flex-direction:column;gap:6px}
.hz-dock-status{position:absolute;left:0;bottom:calc(100% + var(--hz-space-2))}
.hz-hp{position:relative;display:flex;align-items:center;width:300px;height:34px;padding-left:34px}
.hz-hp-heart{position:absolute;left:0;top:50%;z-index:2;width:38px;height:38px;transform:translateY(-50%);fill:var(--hz-hp)}
.hz-hp-heart path{stroke:var(--hz-ink);stroke-width:1.4px;paint-order:stroke}
.hz-hp-frame{position:relative;flex:1;height:30px;background:var(--hz-navy-900);border:var(--hz-line-2) solid var(--hz-ink);border-radius:var(--hz-radius-md);box-shadow:var(--hz-bevel-dark),var(--hz-shadow-panel);overflow:hidden}
.hz-hp-ghost,.hz-hp-fill,.hz-hp-shield{position:absolute;top:2px;bottom:2px;left:2px;max-width:calc(100% - 4px);border-radius:var(--hz-radius-sm)}
.hz-hp-ghost{background:var(--hz-gold-light);opacity:.85;transition:width .6s ease-out .25s}
.hz-hp-fill{background:linear-gradient(var(--hz-hp-light),var(--hz-hp) 50%,var(--hz-hp-deep));box-shadow:inset 0 1px 0 var(--hz-sheen);transition:width .2s ease-out}
.hz-hp-shield{background:linear-gradient(color-mix(in srgb,var(--hz-shield) 55%,var(--hz-cream)),var(--hz-shield));border-left:var(--hz-line-2) solid var(--hz-ink);border-radius:0 var(--hz-radius-sm) var(--hz-radius-sm) 0;transition:left .2s ease-out,width .2s ease-out}
.hz-hp-text{position:absolute;inset:0;display:flex;align-items:center;padding-left:18px;font:900 var(--hz-fs-20)/24px var(--hz-font-ui);font-variant-numeric:tabular-nums;${OUTLINE}}
.hz-hp-shield-text{position:absolute;right:6px;top:50%;transform:translateY(-50%);display:inline-flex;align-items:center;gap:2px;padding:0 5px;font:900 var(--hz-fs-12)/16px var(--hz-font-ui);font-variant-numeric:tabular-nums;color:var(--hz-ink);background:var(--hz-shield);border:1px solid var(--hz-ink);border-radius:var(--hz-radius-xs)}
.hz-hp[data-low="true"] .hz-hp-frame{box-shadow:var(--hz-glow-hp);animation:hz-hp-pulse ${HUD_LOW_HEALTH_PULSE_S / 2}s ease-in-out infinite alternate}
@keyframes hz-hp-pulse{from{box-shadow:var(--hz-bevel-dark)}to{box-shadow:var(--hz-glow-hp)}}
.hz-exp{position:relative;display:flex;align-items:center;gap:8px;width:300px;height:24px;padding:0 8px;background:var(--hz-hud-card);border:var(--hz-line-2) solid var(--hz-ink);border-radius:var(--hz-radius-sm);box-shadow:var(--hz-shadow-panel)}
.hz-exp-lv{font:700 var(--hz-fs-14)/18px var(--hz-font-ui);color:var(--hz-ink);font-variant-numeric:tabular-nums}
.hz-exp-track{position:relative;flex:1;height:8px;background:var(--hz-navy-900);border:1px solid var(--hz-navy-500);border-radius:var(--hz-radius-round);overflow:hidden}
.hz-exp-fill{position:absolute;top:0;bottom:0;left:0;background:linear-gradient(var(--hz-gold-light),var(--hz-gold-deep));transition:width .2s ease-out}
.hz-exp-pct{font:700 var(--hz-fs-12)/14px var(--hz-font-ui);color:var(--hz-ink-soft);font-variant-numeric:tabular-nums}
.hz-status{display:flex;flex-wrap:wrap;gap:var(--hz-space-1)}
.hz-status-icon{display:flex;align-items:center;justify-content:center;width:18px;height:18px;margin:-1px 4px -1px 0;border-right:var(--hz-line-2) solid var(--hz-ink);color:var(--hz-cream);background:var(--hz-navy-700)}
.hz-status-chip[data-status="Burn"] .hz-status-icon{background:var(--hz-el-fire)}
.hz-status-chip[data-status="Slow"] .hz-status-icon,.hz-status-chip[data-status="Freeze"] .hz-status-icon{background:var(--hz-el-water)}
.hz-status-chip[data-status="Shock"] .hz-status-icon{background:var(--hz-el-lightning);color:var(--hz-ink)}
.hz-status-chip[data-status="Poison"] .hz-status-icon{background:var(--hz-go)}
.hz-status-chip[data-status="Vulnerability"] .hz-status-icon{background:var(--hz-el-shadow)}
.hz-boon-chip .hz-status-icon{background:var(--hz-gold);color:var(--hz-ink)}
.hz-status+.hz-status{margin-top:var(--hz-space-1)}
.hz-boon-time{margin-left:6px;font-variant-numeric:tabular-nums;color:var(--hz-gold-deep)}

.hz-skillbar{display:inline-flex;align-items:center;gap:var(--hz-space-2);padding:6px;background:var(--hz-hud-card);border:var(--hz-line-2) solid var(--hz-ink);border-radius:var(--hz-radius-md);box-shadow:var(--hz-shadow-panel)}
.hz-dock-slots{display:flex;gap:var(--hz-space-2)}
.hz-root[data-ui-wrap="true"] .hz-dock-slots{flex-wrap:wrap;width:calc(var(--hz-slot) * 2 + var(--hz-space-2))}
.hz-slot{position:relative;flex:none;box-sizing:border-box;width:var(--hz-slot);height:var(--hz-slot);padding:3px;background:var(--hz-navy-900);border:var(--hz-line-2) solid var(--hz-ink);border-radius:var(--hz-radius-sm);box-shadow:var(--hz-bevel-dark)}
.hz-slot-art{position:relative;display:grid;place-items:center;width:100%;height:100%;border-radius:2px;color:var(--hz-ink);background:radial-gradient(circle at 35% 30%,var(--hz-sheen),transparent 60%),var(--hz-tile,var(--hz-sand));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--hz-ink) 60%,transparent);overflow:hidden}
.hz-slot-art svg{filter:none}
.hz-slot[data-icon="card"]{padding:2px}
.hz-slot-icon{display:block;width:100%;height:100%;object-fit:contain;border-radius:3px;pointer-events:none}
.hz-slot[data-icon="card"] .hz-slot-sweep{inset:2px}
.hz-slot[data-el="fire"]{--hz-tile:var(--hz-el-fire)}
.hz-slot[data-el="water"]{--hz-tile:var(--hz-el-water)}
.hz-slot[data-el="lightning"]{--hz-tile:var(--hz-el-lightning)}
.hz-slot[data-el="shadow"]{--hz-tile:var(--hz-el-shadow)}
.hz-slot[data-el="earth"]{--hz-tile:var(--hz-el-earth)}

.hz-slot[data-el="lightning"] .hz-slot-art svg{filter:none}
.hz-slot[data-state="empty"]{background:transparent;border-style:dashed;border-color:var(--hz-navy-500);box-shadow:none}
.hz-slot-sweep{position:absolute;inset:3px;border-radius:2px}
.hz-slot[data-cooling="true"] .hz-slot-sweep{background:${SWEEP}}
.hz-root[data-high-contrast="true"] .hz-slot-sweep{background:repeating-linear-gradient(45deg,var(--hz-ink) 0 2px,transparent 2px 6px),${SWEEP};-webkit-mask:conic-gradient(var(--hz-ink) calc(var(--hz-cooldown,0) * 1%),transparent 0);mask:conic-gradient(var(--hz-ink) calc(var(--hz-cooldown,0) * 1%),transparent 0)}
.hz-slot-badge{position:absolute;right:-5px;bottom:-5px;z-index:2;min-width:18px;height:16px;padding:0 3px;text-align:center;font:900 11px/14px var(--hz-font-ui);font-variant-numeric:tabular-nums;color:var(--hz-gold);background:var(--hz-ink);border:1px solid var(--hz-navy-500);border-radius:var(--hz-radius-xs)}
.hz-slot-seconds{position:absolute;inset:3px;display:grid;place-items:center;font:900 var(--hz-fs-16)/1 var(--hz-font-ui);font-variant-numeric:tabular-nums;${OUTLINE}}
.hz-slot-prompt{display:flex;justify-content:center;align-items:flex-end;height:${PROMPT_RISE_PX}px;margin:0 -${PROMPT_SPILL_PX}px}
.hz-hud .hz-slot-key{position:relative;z-index:2;flex:none;margin-bottom:-${PROMPT_OVERLAP_PX}px}
.hz-slot-attr{width:40px;height:40px;padding:2px;border-radius:var(--hz-radius-round)}
.hz-slot-attr .hz-slot-art{border-radius:var(--hz-radius-round)}
.hz-ult,.hz-flash{display:flex;flex-direction:column;align-items:center;margin-top:-${PROMPT_RISE_PX}px}
.hz-slot-ult{overflow:visible}
.hz-ult[data-ready="true"] .hz-slot-ult{background:var(--hz-gold);border-color:var(--hz-gold-deep);box-shadow:var(--hz-glow-gold)}
.hz-ult[data-ready="true"] .hz-slot-ult::after{content:"";position:absolute;inset:3px;border-radius:2px;background:linear-gradient(115deg,transparent 35%,var(--hz-sheen) 50%,transparent 65%);transform:translateX(-120%);animation:hz-ult-shine .4s steps(8) 1 forwards}
@keyframes hz-ult-shine{to{transform:translateX(120%);opacity:0}}
.hz-flash{position:relative}
.hz-slot-flash{border-color:var(--hz-gold-deep)}
.hz-slot-flash[data-spent="true"] .hz-slot-art{filter:grayscale(.7) brightness(.7)}
.hz-dash-icon{color:var(--hz-cream)}
.hz-flash-pips{position:absolute;left:50%;bottom:-6px;z-index:2;display:flex;gap:3px;transform:translateX(-50%)}
.hz-dash-pip{width:9px;height:9px;transform:rotate(45deg);background:var(--hz-navy-700);border:1px solid var(--hz-ink)}
.hz-dash-pip[data-state="lit"]{background:var(--hz-gold)}
.hz-dash-pip[data-state="recharging"]{background:conic-gradient(var(--hz-navy-700) calc(var(--hz-recharge,0) * 1%),var(--hz-gold) 0)}
.hz-stun-bar{position:absolute;left:0;right:0;top:-14px;box-sizing:border-box;height:8px;background:var(--hz-navy-900);border:1px solid var(--hz-ink);border-radius:var(--hz-radius-round);overflow:hidden}
.hz-stun-fill{height:100%;width:calc(var(--hz-stun,0) * 1%);background:var(--hz-el-water);transition:width .1s linear}

.hz-hud-portal{position:absolute;bottom:calc(100% + var(--hz-space-5));left:50%;transform:translateX(-50%)}
.hz-portal{display:flex;align-items:center;gap:var(--hz-space-2);padding:4px 12px 4px 4px;white-space:nowrap;font:700 var(--hz-fs-14)/18px var(--hz-font-ui)}
.hz-portal-ring{width:26px;height:26px;border:var(--hz-line-2) solid var(--hz-ink);border-radius:50%;background:conic-gradient(var(--hz-gold) calc(var(--hz-charge,0) * 1%),var(--hz-navy-700) 0)}
.hz-vignette-hurt,.hz-vignette-low{position:absolute;inset:0;pointer-events:none}
.hz-vignette-hurt{box-shadow:inset 0 0 140px 30px color-mix(in srgb,var(--hz-hp) calc(var(--hz-hurt,.5) * 85%),transparent);animation:hz-hurt ${HUD_HURT_FLASH_S}s ease-out both}
@keyframes hz-hurt{0%{opacity:1}100%{opacity:0}}
.hz-vignette-low{box-shadow:inset 0 0 120px 24px color-mix(in srgb,var(--hz-hp) 55%,transparent);animation:hz-low ${HUD_LOW_HEALTH_PULSE_S}s ease-in-out infinite}
@keyframes hz-low{0%,100%{opacity:.25}50%{opacity:1}}
.hz-xp-flash{position:absolute;inset:-4px -6px;pointer-events:none;border-radius:var(--hz-radius-sm);background:linear-gradient(100deg,transparent 30%,var(--hz-gold-pale) 50%,transparent 70%);border:var(--hz-line-2) solid var(--hz-gold);animation:hz-xp-flash ${HUD_LEVEL_FLASH_S}s ease-out both}
@keyframes hz-xp-flash{0%{opacity:1;transform:translateX(-30%)}60%{opacity:1}100%{opacity:0;transform:translateX(30%)}}
.hz-threats{position:absolute;inset:0;pointer-events:none}
.hz-threat{position:absolute;width:0;height:0;transform:translate(-50%,-50%) rotate(var(--hz-threat-angle,0deg));border-left:11px solid transparent;border-right:11px solid transparent;border-bottom:22px solid var(--hz-boss);filter:drop-shadow(0 0 0 var(--hz-ink)) drop-shadow(2px 2px 0 var(--hz-ink))}
.hz-threat[data-kind="elite"]{border-bottom-color:var(--hz-gold);border-left-width:8px;border-right-width:8px;border-bottom-width:16px}
@media (max-width:${HUD_NARROW_PX - 1}px){
.hz-dock-vitals{flex:1 1 100%;align-items:center}
.hz-dock-status{left:50%;transform:translateX(-50%)}
.hz-skillbar{flex-wrap:wrap;justify-content:center}
.hz-skillbar{row-gap:var(--hz-space-5)}
.hz-objective{width:160px}
}
@container hz-hud (width >= ${BOSS_ROW_MIN_PX}px){
.hz-hud-top:has(.hz-boss) .hz-hud-top-right{max-width:calc(28% - var(--hz-safe) - var(--hz-space-1))}
}
@container hz-hud (width < ${BOSS_ROW_MIN_PX}px){
.hz-hud-top{position:absolute;top:var(--hz-safe);left:var(--hz-safe);right:var(--hz-safe);display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start;gap:var(--hz-space-1) calc(2 * var(--hz-space-1))}
.hz-hud-top-left,.hz-hud-top-right{position:static;max-width:100%}
.hz-hud-top-left{justify-self:start}
.hz-hud-top-right{justify-self:end}
.hz-hud-top-centre{position:static;transform:none;grid-column:1/-1;justify-self:center;width:min(100%,max(620px,calc((100% + 2 * var(--hz-safe)) * .56)))}
}
@container hz-hud (${BANNER_BESIDE_MIN_PX}px <= width < ${BOSS_ROW_MIN_PX}px){
.hz-hud-top:not(:has(.hz-boss)) .hz-hud-top-centre{position:absolute;top:0;left:50%;transform:translateX(-50%);width:calc(100% - 2 * (320px + var(--hz-space-2)))}
}

/* D-682: Solenne's bar (top-centre) and the Altar of Devotion (right). The altar takes the pointer; the HUD takes none. */
.hz-def-top{position:absolute;top:var(--hz-safe);left:50%;transform:translateX(-50%);width:min(440px,46%);display:flex;flex-direction:column;gap:4px;padding:6px 10px 8px;${GLASS};border-radius:var(--hz-radius-md)}
.hz-def-name{display:flex;gap:8px;align-items:baseline;font:900 var(--hz-fs-16)/20px var(--hz-font-ui)}
.hz-def-name span{font:700 var(--hz-fs-12)/16px var(--hz-font-ui);color:var(--hz-ink-soft)}
.hz-def-hp{position:relative;display:flex;flex-direction:column;gap:2px}
.hz-def-bar{display:block;height:12px;background:var(--hz-sand);border:var(--hz-line-2) solid var(--hz-ink);border-radius:var(--hz-radius-xs);overflow:hidden}
.hz-def-bar[data-tone="ward"]{height:6px}
.hz-def-fill{display:block;height:100%;background:linear-gradient(var(--hz-gold-light),var(--hz-gold));transition:width .2s linear}
.hz-def-bar[data-tone="ward"] .hz-def-fill{background:var(--hz-navy-500)}
.hz-def-hptext{position:absolute;top:-1px;right:6px;font:700 11px/14px var(--hz-font-ui);color:var(--hz-ink);font-variant-numeric:tabular-nums}
.hz-def-meta{display:flex;justify-content:space-between;gap:8px;font:700 var(--hz-fs-13)/18px var(--hz-font-ui)}
.hz-def-devotion b{color:var(--hz-gold-deep);font-variant-numeric:tabular-nums}
.hz-def-tags{display:flex;flex-wrap:wrap;gap:4px}
.hz-def-down{font:900 var(--hz-fs-14)/18px var(--hz-font-ui);color:var(--hz-boss)}
.hz-def-obj{font:700 var(--hz-fs-12)/16px var(--hz-font-ui);color:var(--hz-ink-soft)}
.hz-def-obj-warn{color:var(--hz-navy-900);font-weight:900}
.hz-altar{position:absolute;top:calc(var(--hz-safe) + 160px);right:var(--hz-safe);width:min(340px,34%);max-height:calc(100% - 2 * var(--hz-safe) - 200px);overflow:auto;display:flex;flex-direction:column;gap:6px;padding:10px;pointer-events:auto;${GLASS};border-radius:var(--hz-radius-md)}
.hz-altar h3{margin:0;font:900 var(--hz-fs-16)/20px var(--hz-font-ui)}
.hz-altar h4{margin:0;font:900 var(--hz-fs-14)/18px var(--hz-font-ui)}
.hz-altar p{margin:0;font:600 var(--hz-fs-12)/16px var(--hz-font-ui);color:var(--hz-ink-soft)}
.hz-branch,.hz-vow,.hz-altar-go{display:grid;grid-template-columns:auto 1fr auto;column-gap:8px;align-items:center;text-align:left;padding:6px 8px;font:inherit;color:var(--hz-ink);background:var(--hz-cream);border:var(--hz-line-2) solid var(--hz-ink);border-radius:var(--hz-radius-sm);cursor:pointer}
.hz-branch .hz-branch-desc,.hz-vow span:last-child{grid-column:2/4;font:600 var(--hz-fs-12)/15px var(--hz-font-ui);color:var(--hz-ink-soft)}
.hz-branch .hz-pips{display:inline-flex;gap:3px}
.hz-branch .hz-pips i{display:block;width:9px;height:9px;transform:rotate(45deg);background:var(--hz-sand);border:1px solid var(--hz-ink)}
.hz-branch .hz-pips i[data-on="true"]{background:var(--hz-gold)}
.hz-branch .hz-branch-cost{grid-column:3;grid-row:1;justify-self:end;font:800 var(--hz-fs-12)/16px var(--hz-font-ui);font-variant-numeric:tabular-nums}
.hz-branch[data-buyable="true"]{box-shadow:0 0 0 2px var(--hz-gold)}
.hz-branch:disabled{opacity:.62;cursor:default}
.hz-altar-go{grid-template-columns:auto 1fr;font-weight:900;background:linear-gradient(var(--hz-gold-light),var(--hz-gold))}
.hz-vows{display:flex;flex-direction:column;gap:4px;padding:6px;background:var(--hz-sand);border:var(--hz-line-2) dashed var(--hz-ink);border-radius:var(--hz-radius-sm)}
.hz-vow{grid-template-columns:auto 1fr}
.hz-vow span:last-child{grid-column:2}
@media (prefers-reduced-motion:reduce){${NO_MOTION.join(",")}{animation:none;transition:none}}
${NO_MOTION.map((s) => `.hz-root[data-reduce-motion="true"] ${s}`).join(",")}{animation:none;transition:none}
@media (prefers-reduced-motion:reduce){.hz-vignette-hurt{animation:hz-hurt-calm ${HUD_HURT_FLASH_S}s linear both}.hz-vignette-low{animation:none}.hz-xp-flash{display:none}}
${CALM.map((s) => `.hz-root[data-reduce-motion="true"] ${s}`).join(",")}{animation:none}
.hz-root[data-reduce-motion="true"] .hz-vignette-hurt{animation:hz-hurt-calm ${HUD_HURT_FLASH_S}s linear both}
.hz-root[data-reduce-motion="true"] .hz-xp-flash{display:none}
@keyframes hz-hurt-calm{0%{opacity:.35}100%{opacity:0}}
.hz-root[data-threat-markers="false"] .hz-threats{display:none}
.hz-root[data-low-health-warning="false"] .hz-vignette-low{display:none}
`;
