/**
 * `ui/shell/top-bar` — the hub's top bar (`08` §4.1; UI v2 §5.2): the wordmark, one button per
 * tab with the active one marked, the language menu (C17) and the Essence and gold chips at the right end (`08` §16.4).
 * It is drawn on every hub tab; `Q`/`E` cycle the same tabs from the keyboard.
 */

import { hubStrings, tabLabel } from "../hub";
import { DEFAULT_LOCALE, formatNumber, LocaleMenu, type Locale } from "../root/kit";
import { HUB_TABS, type HubTab } from "../store";

export interface TopBarProps {
  readonly active: HubTab;
  /** `R-15.4`. */
  readonly essenceBalance: number;
  /** `R-23.17` — the durable gold balance. */
  readonly goldBalance: number;
  readonly onTab: (tab: HubTab) => void;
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
  locale = DEFAULT_LOCALE,
  onLocale,
}: TopBarProps) {
  const strings = hubStrings(locale);
  return (
    <header className="hz-topbar" data-testid="hub-top-bar">
      <span className="hz-topbar-mark">{strings.title}</span>
      <nav className="hz-tabs" aria-label={strings.tabs}>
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
          </button>
        ))}
      </nav>
      {onLocale === undefined ? null : (
        <LocaleMenu locale={locale} onChange={onLocale} testId="hub-locale" />
      )}
      <p className="hz-chip hz-essence" data-testid="hub-essence">
        ◆ {formatNumber(essenceBalance, locale)} {strings.essence}
      </p>
      <p className="hz-chip hz-gold" data-testid="hub-gold">
        <span className="hz-coin" aria-hidden="true" />
        {formatNumber(goldBalance, locale)} {strings.gold}
      </p>
    </header>
  );
}
