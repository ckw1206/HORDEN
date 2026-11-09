/**
 * `ui/overlays/settings/settings-overlay` — `SettingsOverlay` (`08` §11): the shared settings
 * panel (`ui/settings`, which holds the read-only Controls list) opened as a window over
 * Pause (UI v2 §5.3), with a Back button. Inside a run the panel shows difficulty read-only
 * (`08` §11.4).
 */

import { useStore } from "zustand";
import { defineCatalog, resolveStrings } from "../../root/kit";
import { SettingsPanel, type SettingsPort } from "../../settings";
import type { SettingsStore } from "../../store/settings-store";

/** The overlay's own copy; the zh-Hant-TW string is a draft awaiting ratification. */
export const SETTINGS_OVERLAY_CATALOG = defineCatalog({ back: "Back" }, { back: "返回" });
export const SETTINGS_OVERLAY_STRINGS = SETTINGS_OVERLAY_CATALOG["en-US"];

export interface SettingsOverlayProps {
  readonly store: SettingsStore;
  readonly port: SettingsPort;
  readonly onBack: () => void;
  readonly registerBack?: (element: HTMLButtonElement | null) => void;
}

export function SettingsOverlay(props: SettingsOverlayProps) {
  const locale = useStore(props.store, (state) => state.settings.locale);
  const strings = resolveStrings(SETTINGS_OVERLAY_CATALOG, locale);
  return (
    <div className="hz-settings-overlay hz-v2" lang={locale} data-testid="settings-overlay">
      <SettingsPanel store={props.store} port={props.port} inRun />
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
          {strings.back}
        </button>
      </div>
    </div>
  );
}
