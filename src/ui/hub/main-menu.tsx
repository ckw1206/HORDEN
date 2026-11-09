/**
 * `ui/hub/main-menu` — `MainMenu` (N1, `08` §4.1) and `SettingsHub` (N7, `08` §4.5). The menu
 * ships Play, the meta row (Creature Collection, Upgrade Laboratory, Statistics, Settings) and
 * the Essence chip. Esc is inert here; every other hub screen returns to the menu through Back.
 */

import { CONTENT_VERSION } from "@/content/registry";
import { SettingsPanel, type SettingsPanelProps } from "../settings";
import { HUB_STRINGS } from "./hub-strings";

/** The meta row's button text (`08` §4.1). */
const MENU_STRINGS = {
  collection: "Creature Collection",
  laboratory: "Upgrade Laboratory",
  statistics: "Statistics",
} as const;

export interface MainMenuViewProps {
  /** `R-15.4`. */
  readonly essenceBalance: number;
  /** `R-16.8`. */
  readonly contentVersion: string;
  readonly onPlay: () => void;
  readonly onCollection: () => void;
  readonly onLaboratory: () => void;
  readonly onStatistics: () => void;
  readonly onSettings: () => void;
}

export function MainMenuView({
  essenceBalance,
  contentVersion,
  onPlay,
  onCollection,
  onLaboratory,
  onStatistics,
  onSettings,
}: MainMenuViewProps) {
  return (
    <main className="hz-screen hz-menu" data-testid="main-menu" aria-labelledby="hz-menu-title">
      <h1 id="hz-menu-title" className="hz-wordmark" tabIndex={-1}>
        {HUB_STRINGS.title}
      </h1>
      <p className="hz-chip" data-testid="menu-essence">
        {HUB_STRINGS.essence}: {essenceBalance}
      </p>
      <div className="hz-stack">
        <button
          type="button"
          className="hz-btn"
          data-variant="primary"
          data-autofocus="true"
          data-testid="menu-play"
          onClick={onPlay}
        >
          {HUB_STRINGS.play}
        </button>
        <button
          type="button"
          className="hz-btn"
          data-variant="secondary"
          data-testid="menu-collection"
          onClick={onCollection}
        >
          {MENU_STRINGS.collection}
        </button>
        <button
          type="button"
          className="hz-btn"
          data-variant="secondary"
          data-testid="menu-laboratory"
          onClick={onLaboratory}
        >
          {MENU_STRINGS.laboratory}
        </button>
        <button
          type="button"
          className="hz-btn"
          data-variant="secondary"
          data-testid="menu-statistics"
          onClick={onStatistics}
        >
          {MENU_STRINGS.statistics}
        </button>
        <button
          type="button"
          className="hz-btn"
          data-variant="secondary"
          data-testid="menu-settings"
          onClick={onSettings}
        >
          {HUB_STRINGS.settings}
        </button>
      </div>
      <p className="hz-help" data-testid="menu-build">
        {HUB_STRINGS.build}: {contentVersion}
      </p>
    </main>
  );
}

/** The menu with the shipped content version. */
export function MainMenu(props: Omit<MainMenuViewProps, "contentVersion">) {
  return <MainMenuView {...props} contentVersion={CONTENT_VERSION} />;
}

export interface SettingsScreenProps {
  readonly settings: Pick<SettingsPanelProps, "store" | "port">;
  readonly onBack: () => void;
}

/** `SettingsHub`: the shared panel and a Back control (`08` §2.2). */
export function SettingsScreen({ settings, onBack }: SettingsScreenProps) {
  return (
    <main className="hz-screen" data-testid="settings-screen">
      <SettingsPanel store={settings.store} port={settings.port} inRun={false} />
      <div className="hz-row">
        <button
          type="button"
          className="hz-btn"
          data-variant="secondary"
          data-autofocus="true"
          data-testid="settings-back"
          onClick={onBack}
        >
          {HUB_STRINGS.back}
        </button>
      </div>
    </main>
  );
}
