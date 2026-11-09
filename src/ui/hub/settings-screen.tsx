/**
 * `ui/hub/settings-screen` — `SettingsHub` (N7, `08` §4.5): the shared settings panel as a hub
 * tab. It needs no Back control: the top bar reaches every tab and Esc returns to Camp
 * (`08` §2.2).
 */

import { SettingsPanel, type SettingsPanelProps } from "../settings";

export interface SettingsScreenProps {
  readonly settings: Pick<SettingsPanelProps, "store" | "port">;
}

export function SettingsScreen({ settings }: SettingsScreenProps) {
  return (
    <main className="hz-tab hz-screen" data-testid="settings-screen">
      <SettingsPanel store={settings.store} port={settings.port} inRun={false} />
    </main>
  );
}
