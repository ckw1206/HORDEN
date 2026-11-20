/**
 * `ui/root/kit/window-css` — the stylesheet of the UI v2 component kit: window (C1), button
 * (C2), icon button (C3), keycap (C4), tag (C7), segmented control (C8), toggle and slider
 * (C9), notice and toast (C13), confirm (C14), tooltip (C15), Later shelf (C16) and language
 * menu (C17), plus the self-hosted `@font-face` rules.
 *
 * Every rule is scoped under `.hz-v2`. A screen adopts the v2 look by marking its container
 * `.hz-v2`, setting `lang` to the active locale, and adding {@link WINDOW_CSS} to its
 * stylesheet; screens not yet converted keep their own rules, which skip `.hz-v2` subtrees.
 * The `--hz-*` properties come from `ui/root/ui-tokens`, so this file holds no colour
 * literal; the one exception is the flag paint, built from `./flag-colors`.
 *
 * Motion: a window rises 8px and fades in four steps; with reduced motion (the media query or
 * `data-reduce-motion="true"` on an ancestor) it only fades. A pressed button drops 2px in
 * both modes. Focus is a 3px `--hz-go` outline at a 2px offset. Hit targets are at least 44px.
 */

import { FLAG_US } from "./flag-colors";

/** The self-hosted faces (`public/fonts/`, each with its OFL licence beside it). */
export const FONT_FACE_CSS = `
@font-face{font-family:"Silkscreen";src:url("/fonts/Silkscreen-Regular.ttf") format("truetype");font-weight:400;font-style:normal;font-display:swap}
@font-face{font-family:"Silkscreen";src:url("/fonts/Silkscreen-Bold.ttf") format("truetype");font-weight:700;font-style:normal;font-display:swap}
@font-face{font-family:"Pixelify Sans";src:url("/fonts/PixelifySans-wght.ttf") format("truetype");font-weight:400 700;font-style:normal;font-display:swap}
@font-face{font-family:"Lora";src:url("/fonts/Lora-Italic-wght.ttf") format("truetype");font-weight:400 700;font-style:italic;font-display:swap}
@font-face{font-family:"Cubic 11";src:url("/fonts/Cubic_11.woff2") format("woff2");font-weight:400;font-style:normal;font-display:swap}
`;

const LABEL =
  "font-family:var(--hz-font-label);text-transform:var(--hz-label-case);letter-spacing:var(--hz-label-tracking)";
const FOCUS = "outline:3px solid var(--hz-go);outline-offset:2px";

const FLAG_CSS = `
.hz-v2 .hz-flag{display:inline-block;flex:none;width:24px;height:16px;box-shadow:0 0 0 2px var(--hz-ink);overflow:hidden}
.hz-v2 .hz-flag[data-size="lg"]{width:30px;height:20px}
.hz-v2 .hz-flag svg{display:block;width:100%;height:100%}
.hz-v2 .hz-flag[data-flag="us"]{background:linear-gradient(${FLAG_US.blue},${FLAG_US.blue}) 0 0/40% 54% no-repeat,repeating-linear-gradient(to bottom,${FLAG_US.red} 0 7.69%,${FLAG_US.white} 7.69% 15.38%)}
`;

export const WINDOW_CSS = `${FONT_FACE_CSS}
.hz-v2{font:500 var(--hz-fs-16)/1.35 var(--hz-font-body);color:var(--hz-ink)}
.hz-v2:lang(zh-Hant){--hz-font-body:var(--hz-font-cjk-body);--hz-font-flavour:var(--hz-font-cjk-body);--hz-label-case:none;--hz-label-tracking:0;--hz-fs-11:14px;--hz-fs-13:14px}
.hz-v2 *{box-sizing:border-box}
.hz-v2 .hz-window{display:flex;flex-direction:column;background:var(--hz-cream);border:3px solid var(--hz-ink);border-radius:0;box-shadow:var(--hz-shadow);animation:hz-rise 160ms steps(4) both}
.hz-overlay .hz-v2 .hz-window,.hz-v2 .hz-overlay .hz-window{box-shadow:var(--hz-shadow-scrim)}
.hz-v2 .hz-window-bar{display:flex;align-items:center;gap:var(--hz-space-2);padding:6px 12px;background:var(--hz-bar);border-bottom:3px solid var(--hz-ink);font-size:var(--hz-fs-13);${LABEL}}
.hz-v2 .hz-window-title{margin:0;font:inherit;flex:1}
.hz-v2 .hz-window-body{padding:var(--hz-space-3);display:flex;flex-direction:column;gap:var(--hz-space-3)}
.hz-v2 .hz-well{padding:var(--hz-space-3);background:var(--hz-sand);border:2px solid var(--hz-ink);box-shadow:var(--hz-well-inset)}
@keyframes hz-rise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@keyframes hz-fade{from{opacity:0}to{opacity:1}}
@media (prefers-reduced-motion:reduce){.hz-v2 .hz-window{animation-name:hz-fade}}
[data-reduce-motion="true"] .hz-v2 .hz-window,.hz-v2[data-reduce-motion="true"] .hz-window{animation-name:hz-fade}
.hz-v2 .hz-btn{display:inline-flex;align-items:center;justify-content:center;gap:var(--hz-space-2);min-height:44px;min-width:44px;padding:12px 18px;font-size:14px;line-height:1.2;white-space:normal;text-align:center;color:var(--hz-ink);background:var(--hz-cream);border:3px solid var(--hz-ink);border-radius:0;box-shadow:var(--hz-lip-soft);cursor:pointer;transition:transform 60ms steps(1),box-shadow 60ms steps(1);${LABEL}}
.hz-v2 .hz-btn[data-variant="primary"]{background:var(--hz-gold);box-shadow:var(--hz-lip)}
.hz-v2 .hz-btn[data-variant="danger"]{border-color:var(--hz-danger);outline:2px solid var(--hz-ink);outline-offset:-5px}
.hz-v2 .hz-btn:hover:not(:disabled){background:color-mix(in srgb,var(--hz-cream) 92%,var(--hz-sand))}
.hz-v2 .hz-btn[data-variant="primary"]:hover:not(:disabled){background:color-mix(in srgb,var(--hz-gold) 92%,var(--hz-sand))}
.hz-v2 .hz-btn:active:not(:disabled){box-shadow:none;transform:translateY(2px)}
.hz-v2 .hz-btn:disabled{opacity:.5;background:var(--hz-sand);box-shadow:none;cursor:not-allowed}
.hz-v2 .hz-btn:focus-visible,.hz-v2 .hz-icon-btn:focus-visible,.hz-v2 .hz-seg button:focus-visible,.hz-v2 .hz-toggle:focus-visible,.hz-v2 .hz-slider:focus-visible,.hz-v2 .hz-locale-option:focus-visible,.hz-v2 .hz-later-item:focus-visible{${FOCUS}}
.hz-v2 .hz-icon-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-width:44px;min-height:44px;padding:0 8px;color:var(--hz-ink);background:var(--hz-cream);border:3px solid var(--hz-ink);border-radius:0;box-shadow:var(--hz-lip-soft);cursor:pointer;font-size:var(--hz-fs-13);${LABEL}}
.hz-v2 .hz-icon-btn:active{box-shadow:none;transform:translateY(2px)}
.hz-v2 .hz-key{display:inline-block;min-width:22px;padding:2px 6px;text-align:center;font-size:var(--hz-fs-11);font-family:var(--hz-font-label);letter-spacing:.08em;text-transform:uppercase;color:var(--hz-cream);background:var(--hz-ink);border-bottom:2px solid var(--hz-bark)}
.hz-glyph{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;flex:none;width:calc(var(--hz-fs-11) * 2.9);height:calc(var(--hz-fs-11) * 2.1);padding:2px 0;vertical-align:middle;color:var(--hz-cream);background:var(--hz-ink);border-bottom:2px solid var(--hz-bark)}
.hz-glyph svg{width:auto;height:100%;aspect-ratio:1}
.hz-glyph>.hz-visually-hidden{position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
[data-high-contrast="true"] .hz-glyph{color:white;background:black;border-bottom-color:white}
.hz-v2 .hz-tag{display:inline-flex;align-items:center;gap:4px;padding:2px 8px;font-size:var(--hz-fs-11);line-height:1.3;color:var(--hz-ink);background:var(--hz-cream);border:2px solid var(--hz-ink);${LABEL}}
.hz-v2 .hz-tag[data-rarity="Rare"]{border:3px double var(--hz-ink)}
.hz-v2 .hz-tag[data-rarity="Epic"]{background:var(--hz-sand);box-shadow:inset 0 0 0 2px var(--hz-cream)}
.hz-v2 .hz-tag[data-rarity="Legendary"]{background:var(--hz-gold)}
.hz-v2 .hz-tag[data-kind="category"]{color:var(--hz-cream);background:var(--hz-ink)}
.hz-v2 .hz-tag[data-kind="status"]{background:var(--hz-sand)}
.hz-v2 .hz-tag[data-kind="kept"]{border-color:var(--hz-go);box-shadow:inset 0 0 0 1px var(--hz-go)}
.hz-v2 .hz-seg{display:inline-flex;border:3px solid var(--hz-ink);background:var(--hz-cream)}
.hz-v2 .hz-seg button{min-height:44px;min-width:44px;padding:8px 14px;font-size:var(--hz-fs-13);color:var(--hz-ink);background:transparent;border:0;border-right:2px solid var(--hz-ink);border-radius:0;cursor:pointer;${LABEL}}
.hz-v2 .hz-seg button:last-child{border-right:0}
.hz-v2 .hz-seg button[aria-checked="true"]{color:var(--hz-cream);background:var(--hz-ink)}
.hz-v2 .hz-toggle{min-height:44px;min-width:72px;padding:8px 12px;font-size:var(--hz-fs-13);color:var(--hz-ink);background:var(--hz-sand);border:3px solid var(--hz-ink);border-radius:0;cursor:pointer;${LABEL}}
.hz-v2 .hz-toggle[aria-pressed="true"]{background:var(--hz-go)}
.hz-v2 .hz-slider{min-height:44px;accent-color:var(--hz-go)}
.hz-v2 .hz-slider-value{font-size:var(--hz-fs-13);font-family:var(--hz-font-label);font-variant-numeric:tabular-nums}
.hz-v2 .hz-notice{margin:0;padding:6px 12px;font:italic 400 var(--hz-fs-16)/1.35 var(--hz-font-flavour);background:var(--hz-cream);border:2px solid var(--hz-ink);border-left:6px solid var(--hz-bar)}
.hz-v2 .hz-notice[data-tone="kept"]{border-left-color:var(--hz-go)}
.hz-v2 .hz-notice[data-tone="warning"]{border-left-color:var(--hz-danger)}
.hz-v2 .hz-toast{display:flex;align-items:center;gap:var(--hz-space-3);padding:var(--hz-space-2) var(--hz-space-3);font-size:var(--hz-fs-14);line-height:1.3;color:var(--hz-ink);background:var(--hz-cream);border:3px solid var(--hz-ink);box-shadow:var(--hz-shadow)}
.hz-v2 .hz-toast::before{content:"";flex:none;width:10px;height:26px;background:var(--hz-go);border:2px solid var(--hz-ink)}
.hz-v2 .hz-toast[data-tone="danger"]::before{background:var(--hz-danger)}
.hz-v2 .hz-confirm{max-width:min(440px,96vw)}
.hz-v2 .hz-confirm .hz-window-bar{background:var(--hz-ember)}
.hz-v2 .hz-confirm-message{margin:0;font-size:var(--hz-fs-16);line-height:1.4}
.hz-v2 .hz-confirm-actions{display:flex;flex-wrap:wrap;gap:var(--hz-space-3)}
.hz-v2 .hz-confirm-actions .hz-btn{flex:1 1 140px}
.hz-v2 .hz-tooltip-anchor{position:relative;display:inline-block}
.hz-v2 .hz-tooltip{position:absolute;z-index:30;width:max-content;max-width:280px;padding:8px 10px;font-size:var(--hz-fs-14);background:var(--hz-cream);border:3px solid var(--hz-ink);box-shadow:var(--hz-shadow);pointer-events:none}
.hz-v2 .hz-tooltip[hidden]{display:none}
.hz-v2 .hz-tooltip[data-side="top"]{bottom:calc(100% + 8px)}
.hz-v2 .hz-tooltip[data-side="bottom"]{top:calc(100% + 8px)}
.hz-v2 .hz-tooltip[data-align="start"]{left:0}
.hz-v2 .hz-tooltip[data-align="end"]{right:0}
.hz-v2 .hz-later{margin:0;padding:var(--hz-space-3);background:var(--hz-sand);border:2px dashed var(--hz-ink)}
.hz-v2 .hz-later-title{margin:0 0 var(--hz-space-2);font-size:var(--hz-fs-11);${LABEL}}
.hz-v2 .hz-later-list{display:flex;flex-direction:column;gap:var(--hz-space-1);margin:0;padding:0;list-style:none}
.hz-v2 .hz-later-item{min-height:44px;padding:4px 8px;font:500 13px/1.3 var(--hz-font-body);text-align:left;color:var(--hz-ink);background:transparent;border:0;opacity:.6;cursor:not-allowed}
.hz-v2 .hz-locale{position:relative;display:inline-block}
.hz-v2 .hz-locale-menu{position:absolute;top:calc(100% + 8px);right:0;z-index:20;min-width:220px}
.hz-v2 .hz-locale-list{display:flex;flex-direction:column;margin:0;padding:var(--hz-space-1);list-style:none}
.hz-v2 .hz-locale-option{display:flex;align-items:center;gap:var(--hz-space-3);width:100%;min-height:44px;padding:6px 10px;font:500 var(--hz-fs-16)/1.2 var(--hz-font-body);color:var(--hz-ink);background:transparent;border:0;cursor:pointer;text-align:left}
.hz-v2 .hz-locale-option[aria-selected="true"]{background:var(--hz-sand)}
.hz-v2 .hz-locale-option[lang="zh-Hant-TW"]{font-family:var(--hz-font-cjk-body)}
.hz-v2 .hz-locale-check{margin-left:auto;font-family:var(--hz-font-label)}
${FLAG_CSS}`;
