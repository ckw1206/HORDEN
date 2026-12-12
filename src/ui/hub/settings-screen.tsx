/**
 * `ui/hub/settings-screen` — `SettingsHub` (N7, `08` §4.5): the shared settings panel as a hub
 * tab. It needs no Back control: the top bar reaches every tab and Esc returns to Camp
 * (`08` §2.2). Its Progress section resets progress (`R-15.14`); the in-run overlay's is disabled.
 */

import { SettingsPanel, type CloudPort, type SettingsPanelProps } from "../settings";

export interface SettingsScreenProps {
  readonly settings: Pick<
    SettingsPanelProps,
    "store" | "port" | "onResetProgress" | "resetUnwritable"
  >;
  /** Cloud save, when configured. */
  readonly cloud?: CloudPort | undefined;
}

export function SettingsScreen({ settings, cloud }: SettingsScreenProps) {
  return (
    <main className="hz-tab hz-screen" data-testid="settings-screen">
      <SettingsPanel
        store={settings.store}
        port={settings.port}
        inRun={false}
        cloud={cloud}
        {...(settings.onResetProgress === undefined
          ? {}
          : { onResetProgress: settings.onResetProgress })}
        resetUnwritable={settings.resetUnwritable === true}
      />
    </main>
  );
}
