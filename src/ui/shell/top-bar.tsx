/**
 * `ui/shell/top-bar` — the hub's top bar (`08` §4.1, §16.1; UI v3 §5.2): the wordmark, the Q and E
 * keycaps flanking one button per tab with the active one marked, the language menu (C17) and the
 * Essence and gold chips (`08` §16.4), each led by a glyph tile and showing the figure alone (the word is read by a screen reader only); hovering or focusing a chip shows a tooltip saying what the currency is for. The language button closes the bar. It is drawn on every hub tab;
 * `Q`/`E` cycle the same tabs from the keyboard. The tab strip scrolls sideways when the labels
 * do not fit (a larger UI scale) and keeps the active tab in view; a label never wraps or clips.
 */

import { hubStrings, tabLabel } from "../hub";
import {
  DEFAULT_LOCALE,
  formatNumber,
  Glyph,
  InputPrompt,
  LocaleMenu,
  type Locale,
} from "../root/kit";
import { HUB_TABS, type HubTab } from "../store";

export interface TopBarProps {
  readonly active: HubTab;
  /** `R-15.4`. */
  readonly essenceBalance: number;
  /** `R-23.17` — the durable gold balance. */
  readonly goldBalance: number;
  readonly onTab: (tab: HubTab) => void;
  /** Tabs that carry a red "new" dot, with how many new things each holds. Never the active tab. */
  readonly alerts?: Readonly<Partial<Record<HubTab, number>>>;
  /** The settings store's locale; English when absent. */
  readonly locale?: Locale;
  /** The language menu's pick; the menu is not drawn without it. */
  readonly onLocale?: (locale: Locale) => void;
}

export function TopBar({
  active,
  essenceBalance,
  goldBalance,
  onTab,
  alerts,
  locale = DEFAULT_LOCALE,
  onLocale,
}: TopBarProps) {
  const strings = hubStrings(locale);
  // A callback ref, not an effect: the screens are hook-free trees. It runs on every commit, so
  // the active tab is brought into view after each tab change. The strip scrolls, never the page.
  const keepActiveInView = (el: HTMLElement | null): void => {
    const current = el?.querySelector<HTMLElement>('[aria-current="page"]');
    if (el === null || el === undefined || current === null || current === undefined) return;
    if (current.offsetLeft < el.scrollLeft) el.scrollLeft = current.offsetLeft;
    else if (current.offsetLeft + current.offsetWidth > el.scrollLeft + el.clientWidth) {
      el.scrollLeft = current.offsetLeft + current.offsetWidth - el.clientWidth;
    }
  };
  return (
    <header className="hz-topbar" data-testid="hub-top-bar">
      <span className="hz-topbar-mark">
        {strings.title}
        <i aria-hidden="true" />
      </span>
      <InputPrompt action="tabPrev" testId="tab-key-prev" hidden />
      <nav className="hz-tabs" aria-label={strings.tabs} ref={keepActiveInView}>
        {HUB_TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            className="hz-tab-btn"
            aria-current={tab === active ? "page" : undefined}
            data-testid={`tab-${tab}`}
            onClick={() => onTab(tab)}
          >
            {tabLabel(strings, tab)}
            {tab !== active && (alerts?.[tab] ?? 0) > 0 ? (
              <>
                <i className="hz-tab-dot" aria-hidden="true" data-testid={`tab-dot-${tab}`} />
                <span className="hz-visually-hidden"> {strings.newItems}</span>
              </>
            ) : null}
          </button>
        ))}
      </nav>
      <InputPrompt action="tabNext" testId="tab-key-next" hidden />
      <span className="hz-topbar-spacer" />
      <p
        className="hz-chip hz-essence hz-chip-hint"
        data-testid="hub-essence"
        tabIndex={0}
        aria-describedby="hub-essence-tip"
      >
        <span className="hz-chip-tile" data-kind="essence">
          <Glyph name="essence" size={14} />
        </span>
        {formatNumber(essenceBalance, locale)}
        <span className="hz-visually-hidden"> {strings.essence}</span>
        <span
          id="hub-essence-tip"
          role="tooltip"
          className="hz-tooltip"
          data-side="bottom"
          data-align="end"
        >
          {strings.essenceHint}
        </span>
      </p>
      <p
        className="hz-chip hz-gold hz-chip-hint"
        data-testid="hub-gold"
        tabIndex={0}
        aria-describedby="hub-gold-tip"
      >
        <span className="hz-chip-tile" data-kind="gold">
          <Glyph name="coins" size={14} />
        </span>
        {formatNumber(goldBalance, locale)}
        <span className="hz-visually-hidden"> {strings.gold}</span>
        <span
          id="hub-gold-tip"
          role="tooltip"
          className="hz-tooltip"
          data-side="bottom"
          data-align="end"
        >
          {strings.goldHint}
        </span>
      </p>
      {onLocale === undefined ? null : (
        <LocaleMenu locale={locale} onChange={onLocale} testId="hub-locale" />
      )}
    </header>
  );
}
