/**
 * `ui/hub/main-menu` — `MainMenu` (N1, `08` §4.1) and `SettingsHub` (N7, `08` §4.5). The menu
 * ships Play and Settings. Collection, Laboratory and Statistics are later-phase screens and
 * `08` §2.4 lists no disabled row for them, so they are absent rather than dead buttons. Esc
 * is inert here; Settings returns to the menu through Back.
 */

import { CONTENT_VERSION } from "@/content/registry";
import { SettingsPanel, type SettingsPanelProps } from "../settings";
import { HUB_STRINGS } from "./hub-strings";

export interface MainMenuViewProps {
  /** `R-15.4`. */
  readonly essenceBalance: number;
  /** `R-16.8`. */
  readonly contentVersion: string;
  readonly onPlay: () => void;
  readonly onSettings: () => void;
}

export function MainMenuView({
  essenceBalance,
  contentVersion,
  onPlay,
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
          className="hz-btn hz-btn-primary"
          data-autofocus="true"
          data-testid="menu-play"
          onClick={onPlay}
        >
          {HUB_STRINGS.play}
        </button>
        <button type="button" className="hz-btn" data-testid="menu-settings" onClick={onSettings}>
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
