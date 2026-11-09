/**
 * `ui/overlays/settings/settings-overlay` — `SettingsOverlay` (`08` §11): the shared
 * settings panel (`ui/settings`) plus the read-only Controls list, with a Back button.
 * Inside a run the panel shows difficulty read-only (`08` §11.4).
 */

import { SETTINGS_CSS, SettingsPanel, type SettingsPort } from "../../settings";
import type { SettingsStore } from "../../store/settings-store";
import { ControlsList } from "./controls-list";

export const SETTINGS_OVERLAY_STRINGS = { back: "Back" } as const;

export interface SettingsOverlayProps {
  readonly store: SettingsStore;
  readonly port: SettingsPort;
  readonly onBack: () => void;
  readonly registerBack?: (element: HTMLButtonElement | null) => void;
}

export function SettingsOverlay(props: SettingsOverlayProps) {
  return (
    <div className="hz-settings-overlay" data-testid="settings-overlay">
      <style>{SETTINGS_CSS}</style>
      <SettingsPanel store={props.store} port={props.port} inRun />
      <ControlsList />
      <div className="hz-actions">
        <button
          type="button"
          className="hz-btn"
          data-variant="primary"
          data-testid="settings-back"
          ref={(element) => {
            props.registerBack?.(element);
          }}
          onClick={() => props.onBack()}
        >
          {SETTINGS_OVERLAY_STRINGS.back}
        </button>
      </div>
    </div>
  );
}
