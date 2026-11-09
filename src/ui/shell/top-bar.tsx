/**
 * `ui/shell/top-bar` — the hub's top bar (`08` §4.1; UI v2 §5.2): the wordmark, one button per
 * tab with the active one marked, and the Essence chip at the right end. It is drawn on every
 * hub tab; `Q`/`E` cycle the same tabs from the keyboard.
 */

import { HUB_STRINGS, TAB_LABELS } from "../hub";
import { HUB_TABS, type HubTab } from "../store";

export interface TopBarProps {
  readonly active: HubTab;
  /** `R-15.4`. */
  readonly essenceBalance: number;
  readonly onTab: (tab: HubTab) => void;
}

export function TopBar({ active, essenceBalance, onTab }: TopBarProps) {
  return (
    <header className="hz-topbar" data-testid="hub-top-bar">
      <span className="hz-topbar-mark">{HUB_STRINGS.title}</span>
      <nav className="hz-tabs" aria-label={HUB_STRINGS.tabs}>
        {HUB_TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            className="hz-tab-btn"
            aria-current={tab === active ? "page" : undefined}
            data-testid={`tab-${tab}`}
            onClick={() => onTab(tab)}
          >
            {TAB_LABELS[tab]}
          </button>
        ))}
      </nav>
      <p className="hz-chip hz-essence" data-testid="hub-essence">
        ◆ {essenceBalance} {HUB_STRINGS.essence}
      </p>
    </header>
  );
}
