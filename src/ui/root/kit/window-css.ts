/**
 * `ui/root/kit/window-css` — the stylesheet of the component kit in the HORDEN design system:
 * window (C1), button (C2), icon button (C3), keycap (C4), tag (C7), segmented control (C8),
 * toggle and slider (C9), notice and toast (C13), confirm (C14), tooltip (C15) and language
 * menu (C17), plus the self-hosted `@font-face` rules.
 *
 * Every rule is scoped under `.hz-v2`. A screen adopts the kit by marking its container
 * `.hz-v2`, setting `lang` to the active locale, and adding {@link WINDOW_CSS} to its
 * stylesheet. The `--hz-*` properties come from `ui/root/ui-tokens`, so this file holds no
 * colour literal; the one exception is the flag paint, built from `./flag-colors`.
 *
 * The look: cream windows with a 2px ink outline, a 6px radius and an inner earth trim line;
 * raised controls with a light top edge and a dark bottom lip; gold for the primary action and
 * the active choice of a tab strip, green for a selected option. Motion: a window rises 8px and
 * fades; with reduced motion (the media query or `data-reduce-motion="true"` on an ancestor)
 * it only fades. A pressed control drops 1px; a hovered one turns sand, and a chosen one keeps
 * its colour and brightens. Focus is a 3px `--hz-focus` outline at a 2px offset: named per kit
 * control, with a lowest-specificity fallback for any other control under `.hz-v2`, so a
 * screen's own focus rule wins. Disabled controls take no hover. Hit targets are at least 44px.
 */

import { FLAG_US } from "./flag-colors";

/** The self-hosted faces (`public/fonts/`, each with its OFL licence beside it). */
export const FONT_FACE_CSS = `
@font-face{font-family:"Noto Sans TC";src:url("/fonts/NotoSansTC-subset.woff2") format("woff2");font-weight:500 900;font-style:normal;font-display:swap}
@font-face{font-family:"Cinzel";src:url("/fonts/Cinzel-Bold.woff2") format("woff2");font-weight:700;font-style:normal;font-display:swap}
@font-face{font-family:"Pixelify Sans";src:url("/fonts/PixelifySans-wght.ttf") format("truetype");font-weight:400 700;font-style:normal;font-display:swap}
@font-face{font-family:"Silkscreen";src:url("/fonts/Silkscreen-Bold.ttf") format("truetype");font-weight:700;font-style:normal;font-display:swap}
@font-face{font-family:"Cubic 11";src:url("/fonts/Cubic_11.woff2") format("woff2");font-weight:400;font-style:normal;font-display:swap}
`;

const LABEL = "font-family:var(--hz-font-ui);font-weight:700";
const FOCUS = "outline:3px solid var(--hz-focus);outline-offset:2px";
const RAISED =
  "border:var(--hz-line-2) solid var(--hz-ink);border-radius:var(--hz-radius-sm);box-shadow:var(--hz-bevel-raised)";

const FLAG_CSS = `
.hz-v2 .hz-flag{display:inline-block;flex:none;width:24px;height:16px;box-shadow:0 0 0 2px var(--hz-ink);overflow:hidden}
.hz-v2 .hz-flag[data-size="lg"]{width:30px;height:20px}
.hz-v2 .hz-flag svg{display:block;width:100%;height:100%}
.hz-v2 .hz-flag[data-flag="us"]{background:linear-gradient(${FLAG_US.blue},${FLAG_US.blue}) 0 0/40% 54% no-repeat,repeating-linear-gradient(to bottom,${FLAG_US.red} 0 7.69%,${FLAG_US.white} 7.69% 15.38%)}
`;

export const WINDOW_CSS = `${FONT_FACE_CSS}
.hz-v2{font:500 var(--hz-fs-16)/1.4 var(--hz-font-ui);color:var(--hz-ink);-webkit-font-smoothing:antialiased}
.hz-v2:lang(zh-Hant){--hz-fs-11:14px;--hz-fs-13:14px}
.hz-v2 *{box-sizing:border-box}
.hz-v2 .hz-window{display:flex;flex-direction:column;background:var(--hz-cream);border:var(--hz-line-2) solid var(--hz-ink);border-radius:var(--hz-radius-md);box-shadow:var(--hz-shadow-panel),inset 0 0 0 3px var(--hz-cream),inset 0 0 0 4px var(--hz-earth);animation:hz-rise 160ms ease-out both}
.hz-v2 .hz-window-bar{display:flex;align-items:center;gap:var(--hz-space-2);padding:6px var(--hz-space-4);background:linear-gradient(var(--hz-gold-light),var(--hz-gold));border-bottom:var(--hz-line-2) solid var(--hz-ink);border-radius:calc(var(--hz-radius-md) - 2px) calc(var(--hz-radius-md) - 2px) 0 0;font:900 var(--hz-fs-16)/20px var(--hz-font-ui)}
.hz-v2 .hz-window-title{margin:0;font:inherit;flex:1}
.hz-v2 .hz-window-body{padding:var(--hz-space-4);display:flex;flex-direction:column;gap:var(--hz-space-3)}
.hz-v2 .hz-well{padding:var(--hz-space-3);background:var(--hz-warm);border:var(--hz-line-2) solid var(--hz-ink);border-radius:var(--hz-radius-sm);box-shadow:var(--hz-bevel-sunken)}
/* The indeterminate loading bar of Boot and of a run's model load (D-704). */
.hz-v2 .hz-boot-progress{appearance:none;width:100%;height:16px;border:2px solid var(--hz-ink);background:var(--hz-sand);box-shadow:var(--hz-well-inset);accent-color:var(--hz-go)}
.hz-v2 .hz-boot-progress::-webkit-progress-bar{background:var(--hz-sand)}
.hz-v2 .hz-boot-progress::-webkit-progress-value{background:var(--hz-go)}
.hz-v2 .hz-boot-progress:indeterminate{background:repeating-linear-gradient(90deg,var(--hz-go) 0 24px,var(--hz-sand) 24px 48px) 0 0/96px 100%}
@media (prefers-reduced-motion:no-preference){.hz-v2 .hz-boot-progress:indeterminate{animation:hz-boot-slide 800ms steps(8) infinite}}
@keyframes hz-boot-slide{to{background-position:48px 0}}
@keyframes hz-rise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
@keyframes hz-fade{from{opacity:0}to{opacity:1}}
@media (prefers-reduced-motion:reduce){.hz-v2 .hz-window{animation-name:hz-fade}}
[data-reduce-motion="true"] .hz-v2 .hz-window,.hz-v2[data-reduce-motion="true"] .hz-window{animation-name:hz-fade}
.hz-v2 .hz-btn{display:inline-flex;align-items:center;justify-content:center;gap:var(--hz-space-2);min-height:44px;min-width:44px;padding:8px 18px;font-size:var(--hz-fs-14);line-height:20px;white-space:normal;text-align:center;color:var(--hz-ink);background:linear-gradient(var(--hz-cream),var(--hz-warm));${RAISED};cursor:pointer;${LABEL}}
.hz-v2 .hz-btn[data-variant="primary"]{background:linear-gradient(var(--hz-gold-light),var(--hz-gold) 55%,var(--hz-gold-deep));box-shadow:var(--hz-bevel-gold)}
.hz-v2 .hz-btn[data-variant="danger"]{color:var(--hz-ink);border-color:var(--hz-danger);box-shadow:var(--hz-bevel-raised),0 0 0 1px var(--hz-ink)}
.hz-v2 .hz-btn:hover:not(:disabled){background:linear-gradient(var(--hz-cream),var(--hz-sand))}
.hz-v2 .hz-btn[data-variant="primary"]:hover:not(:disabled){background:linear-gradient(var(--hz-gold-light),var(--hz-gold-light) 30%,var(--hz-gold))}
.hz-v2 .hz-btn:active:not(:disabled),.hz-v2 .hz-icon-btn:active:not(:disabled){box-shadow:var(--hz-bevel-sunken);transform:translateY(1px)}
.hz-v2 .hz-btn:disabled{color:var(--hz-ink-faint);background:var(--hz-sand);box-shadow:none;cursor:not-allowed}
.hz-v2 .hz-btn:focus-visible,.hz-v2 .hz-icon-btn:focus-visible,.hz-v2 .hz-seg button:focus-visible,.hz-v2 .hz-toggle:focus-visible,.hz-v2 .hz-slider:focus-visible,.hz-v2 .hz-locale-option:focus-visible{${FOCUS}}
.hz-v2 .hz-icon-btn:hover:not(:disabled),.hz-v2 .hz-toggle:hover:not(:disabled):not([aria-pressed="true"]),.hz-v2 .hz-seg button:hover:not(:disabled):not([aria-checked="true"]){background:linear-gradient(var(--hz-cream),var(--hz-sand))}
.hz-v2 .hz-toggle[aria-pressed="true"]:hover:not(:disabled),.hz-v2 .hz-seg button[aria-checked="true"]:hover:not(:disabled){filter:brightness(1.06)}
.hz-v2 .hz-slider:hover:not(:disabled){cursor:pointer;filter:brightness(1.1)}
.hz-v2 .hz-locale-option:hover:not(:disabled){background:var(--hz-sand)}
:where(.hz-v2) :where(button,input,select,textarea,summary,a[href],[tabindex]):focus-visible{${FOCUS}}
.hz-v2 .hz-icon-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-width:44px;min-height:44px;padding:0 8px;color:var(--hz-ink);background:linear-gradient(var(--hz-cream),var(--hz-warm));${RAISED};cursor:pointer;font-size:var(--hz-fs-14);${LABEL}}
.hz-v2 .hz-key{display:inline-flex;align-items:center;justify-content:center;min-width:18px;height:18px;padding:0 4px;font:700 var(--hz-fs-12)/12px var(--hz-font-key);color:var(--hz-cream);background:var(--hz-ink);border:1px solid var(--hz-navy-500);border-bottom-width:2px;border-radius:var(--hz-radius-xs)}
.hz-glyph{display:inline-flex;align-items:center;justify-content:center;box-sizing:border-box;flex:none;width:calc(var(--hz-fs-11) * 2.9);height:calc(var(--hz-fs-11) * 2.1);padding:2px 0;vertical-align:middle;color:var(--hz-cream);background:var(--hz-ink);border:1px solid var(--hz-navy-500);border-bottom-width:2px;border-radius:var(--hz-radius-xs)}
.hz-glyph svg{width:auto;height:100%;aspect-ratio:1}
.hz-glyph>.hz-visually-hidden{position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
[data-high-contrast="true"] .hz-glyph{color:white;background:black;border-color:white}
.hz-v2 .hz-tag{display:inline-flex;align-items:center;gap:4px;padding:1px 8px;font-size:var(--hz-fs-12);line-height:16px;color:var(--hz-ink);background:var(--hz-cream);border:var(--hz-line-2) solid var(--hz-ink);border-radius:var(--hz-radius-xs);${LABEL}}
.hz-v2 .hz-tag[data-rarity="Rare"]{box-shadow:inset 0 0 0 2px var(--hz-rarity-rare)}
.hz-v2 .hz-tag[data-rarity="Epic"]{box-shadow:inset 0 0 0 2px var(--hz-rarity-epic)}
.hz-v2 .hz-tag[data-rarity="Legendary"]{background:var(--hz-gold);box-shadow:inset 0 0 0 2px var(--hz-rarity-ultimate)}
.hz-v2 .hz-tag[data-kind="category"]{color:var(--hz-cream);background:var(--hz-ink)}
.hz-v2 .hz-tag[data-kind="status"]{background:var(--hz-sand)}
.hz-v2 .hz-tag[data-kind="kept"]{border-color:var(--hz-meadow-edge);background:var(--hz-meadow)}
.hz-v2 .hz-seg{display:inline-flex;flex-wrap:wrap;gap:6px;padding:4px;background:var(--hz-warm);border:var(--hz-line-1) solid var(--hz-earth);border-radius:var(--hz-radius-sm)}
.hz-v2 .hz-seg button{min-height:44px;min-width:56px;padding:6px 12px;font-size:var(--hz-fs-16);line-height:20px;white-space:nowrap;color:var(--hz-ink);background:var(--hz-cream);${RAISED};cursor:pointer;${LABEL}}
.hz-v2 .hz-seg button[aria-checked="true"]{background:linear-gradient(var(--hz-meadow),var(--hz-go));border-color:var(--hz-meadow-edge);box-shadow:inset 0 2px 0 var(--hz-sheen),0 0 0 1px var(--hz-ink)}
.hz-v2 .hz-seg button:disabled{color:var(--hz-ink-faint);background:var(--hz-sand);box-shadow:none;cursor:not-allowed}
.hz-v2 .hz-toggle{min-height:44px;min-width:72px;padding:8px 12px;font-size:var(--hz-fs-14);color:var(--hz-ink);background:var(--hz-sand);${RAISED};cursor:pointer;${LABEL}}
.hz-v2 .hz-toggle[aria-pressed="true"]{background:linear-gradient(var(--hz-meadow),var(--hz-go));border-color:var(--hz-meadow-edge)}
.hz-v2 .hz-slider{min-height:44px;accent-color:var(--hz-go)}
.hz-v2 .hz-slider-value{font-size:var(--hz-fs-14);font-weight:700;font-variant-numeric:tabular-nums}
.hz-v2 .hz-notice{margin:0;padding:6px 12px;font:500 var(--hz-fs-14)/1.45 var(--hz-font-ui);background:var(--hz-cream);border:var(--hz-line-2) solid var(--hz-ink);border-left:6px solid var(--hz-earth);border-radius:var(--hz-radius-sm)}
.hz-v2 .hz-notice[data-tone="kept"]{border-left-color:var(--hz-go)}
.hz-v2 .hz-notice[data-tone="warning"]{border-left-color:var(--hz-danger)}
.hz-v2 .hz-toast{display:flex;align-items:center;gap:var(--hz-space-3);padding:var(--hz-space-2) var(--hz-space-3);font-size:var(--hz-fs-14);font-weight:700;line-height:1.3;color:var(--hz-ink);background:var(--hz-cream);border:var(--hz-line-2) solid var(--hz-ink);border-radius:var(--hz-radius-md);box-shadow:var(--hz-shadow-panel)}
.hz-v2 .hz-toast::before{content:"";flex:none;width:10px;height:10px;background:var(--hz-go);border:1px solid var(--hz-ink);transform:rotate(45deg)}
.hz-v2 .hz-toast[data-tone="danger"]::before{background:var(--hz-danger)}
.hz-v2 .hz-confirm{max-width:min(440px,96vw)}
.hz-v2 .hz-confirm .hz-window-bar{background:linear-gradient(var(--hz-ember),var(--hz-danger))}
.hz-v2 .hz-confirm-message{margin:0;font-size:var(--hz-fs-16);line-height:1.45}
.hz-v2 .hz-confirm-actions{display:flex;flex-wrap:wrap;gap:var(--hz-space-3)}
.hz-v2 .hz-confirm-actions .hz-btn{flex:1 1 140px}
.hz-v2 .hz-tooltip-anchor{position:relative;display:inline-block}
.hz-v2 .hz-tooltip{position:absolute;z-index:30;width:max-content;max-width:280px;padding:8px 10px;font-size:var(--hz-fs-14);background:var(--hz-cream);border:var(--hz-line-2) solid var(--hz-ink);border-radius:var(--hz-radius-sm);box-shadow:var(--hz-shadow-panel);pointer-events:none}
.hz-v2 .hz-tooltip[hidden]{display:none}
.hz-v2 .hz-tooltip[data-side="top"]{bottom:calc(100% + 8px)}
.hz-v2 .hz-tooltip[data-side="bottom"]{top:calc(100% + 8px)}
.hz-v2 .hz-tooltip[data-align="start"]{left:0}
.hz-v2 .hz-tooltip[data-align="end"]{right:0}
.hz-v2 .hz-locale{position:relative;display:inline-block}
.hz-v2 .hz-locale-menu{position:absolute;top:calc(100% + 8px);right:0;z-index:30;min-width:220px}
.hz-v2 .hz-locale-list{display:flex;flex-direction:column;margin:0;padding:var(--hz-space-1);list-style:none}
.hz-v2 .hz-locale-option{display:flex;align-items:center;gap:var(--hz-space-3);width:100%;min-height:44px;padding:6px 10px;font:700 var(--hz-fs-16)/1.2 var(--hz-font-ui);color:var(--hz-ink);background:transparent;border:0;border-radius:var(--hz-radius-sm);cursor:pointer;text-align:left}
.hz-v2 .hz-locale-option[aria-selected="true"]{background:var(--hz-warm)}
.hz-v2 .hz-locale-check{margin-left:auto;font-weight:900}
${FLAG_CSS}`;
